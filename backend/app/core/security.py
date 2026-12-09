"""Seguridad criptográfica, verificación SSO RS256 (`ans-core`) y dependencias RBAC."""

import base64
from dataclasses import dataclass
import hashlib
import hmac
import json
import secrets
import time
from typing import Any, Callable, Dict, Optional, Tuple

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlmodel import Session

from app.core.config import settings
from app.core.database import engine
from app.infrastructure.database.models.user import User
from app.infrastructure.security.core_jwt_verifier import (
    SSO_COOKIE_NAME,
    CoreJwtVerificationError,
    CoreJwtVerifier,
    extract_sso_token,
)
from app.infrastructure.security.core_permission_resolver import (
    CoreAuthSessionError,
    CorePermissionResolver,
)
from app.infrastructure.security.shadow_user_sync import ShadowUserSyncService

bearer_scheme = HTTPBearer(auto_error=False)

_SCRYPT_N, _SCRYPT_R, _SCRYPT_P, _SCRYPT_DKLEN = 16384, 8, 1, 32

_sso_jwt_verifier = CoreJwtVerifier()
_sso_permission_resolver = CorePermissionResolver()
_shadow_user_sync = ShadowUserSyncService()


@dataclass(frozen=True)
class AuthenticatedSsoContext:
    """Contexto autenticado y autorizado resuelto vía `ans-core` + JIT Shadow Sync."""

    local_user: User
    local_user_id: int
    core_user_id: str
    email: str
    role_id: int
    auth_method: str
    permissions: Tuple[str, ...]


def get_sso_jwt_verifier() -> CoreJwtVerifier:
    """Retorna la instancia compartida del verificador JWT RS256."""
    return _sso_jwt_verifier


def get_sso_permission_resolver() -> CorePermissionResolver:
    """Retorna la instancia compartida del resolutor RBAC (Redis / `/auth/me`)."""
    return _sso_permission_resolver


def get_shadow_user_sync() -> ShadowUserSyncService:
    """Retorna el servicio compartido de sincronización espejo JIT."""
    return _shadow_user_sync


def reset_sso_security_caches() -> None:
    """Limpia cachés y overrides de seguridad SSO (llave pública, permisos, shadow sync)."""
    _sso_jwt_verifier.clear_cache()
    _sso_permission_resolver.clear_cache()
    _sso_permission_resolver.set_test_resolver(None)
    _shadow_user_sync.clear_cache()


def close_sso_security_resources() -> None:
    """Libera conexiones abiertas (Redis Pub/Sub) al detener FastAPI."""
    _sso_permission_resolver.close()


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(segment: str) -> bytes:
    rem = len(segment) % 4
    if rem > 0:
        segment += "=" * (4 - rem)
    return base64.urlsafe_b64decode(segment.encode("ascii"))


def hash_password(password: str) -> str:
    """Genera un hash seguro usando scrypt con sal criptográfica de 16 bytes."""
    salt = secrets.token_bytes(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=_SCRYPT_N,
        r=_SCRYPT_R,
        p=_SCRYPT_P,
        dklen=_SCRYPT_DKLEN,
    )
    return (
        f"scrypt${_SCRYPT_N}${_SCRYPT_R}${_SCRYPT_P}$"
        f"{_b64url_encode(salt)}${_b64url_encode(derived)}"
    )


def verify_password(plain_password: str, stored_hash: Optional[str]) -> bool:
    """Verifica en tiempo constante una contraseña contra su hash almacenado."""
    if not stored_hash or not plain_password:
        return False
    try:
        parts = stored_hash.split("$")
        if len(parts) != 6 or parts[0] != "scrypt":
            return False
        n, r, p = int(parts[1]), int(parts[2]), int(parts[3])
        salt = _b64url_decode(parts[4])
        expected = _b64url_decode(parts[5])
        computed = hashlib.scrypt(
            plain_password.encode("utf-8"),
            salt=salt,
            n=n,
            r=r,
            p=p,
            dklen=len(expected),
        )
        return hmac.compare_digest(computed, expected)
    except Exception:
        return False


def _sign_jwt(payload: Dict[str, Any], secret: str) -> str:
    header = {"alg": "HS256", "typ": "JWT"}
    header_b64 = _b64url_encode(
        json.dumps(header, separators=(",", ":"), sort_keys=True).encode("utf-8")
    )
    payload_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    signature = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{header_b64}.{payload_b64}.{_b64url_encode(signature)}"


def _verify_jwt(token: str, secret: str) -> Dict[str, Any]:
    if not token or token.count(".") != 2:
        raise ValueError("Formato de token JWT inválido.")
    header_b64, payload_b64, sig_b64 = token.split(".")
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    expected_sig = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    try:
        received_sig = _b64url_decode(sig_b64)
    except Exception as exc:
        raise ValueError("Firma de token malformada.") from exc
    if not hmac.compare_digest(received_sig, expected_sig):
        raise ValueError("Firma de token JWT inválida.")
    try:
        header = json.loads(_b64url_decode(header_b64).decode("utf-8"))
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
    except Exception as exc:
        raise ValueError("Carga útil de token JWT corrupta.") from exc
    if header.get("alg") != "HS256":
        raise ValueError("Algoritmo JWT no soportado.")
    exp = payload.get("exp")
    if exp is None or int(exp) <= int(time.time()):
        raise ValueError("La sesión ha expirado. Inicia sesión nuevamente.")
    return payload


def create_access_token(
    user_id: int,
    email: str,
    auth_method: str = "password",
    expires_minutes: Optional[int] = None,
) -> str:
    """Crea un token legado HS256 (mantenido para compatibilidad de flujo interno)."""
    now = int(time.time())
    ttl_minutes = (
        expires_minutes if expires_minutes is not None else max(5, settings.JWT_EXPIRE_MINUTES)
    )
    payload: Dict[str, Any] = {
        "sub": str(user_id),
        "email": email.lower(),
        "auth_method": auth_method,
        "iat": now,
        "exp": now + ttl_minutes * 60,
        "iss": "anslinks-v2",
    }
    return _sign_jwt(payload, settings.JWT_SECRET_KEY)


def decode_access_token(token: str) -> Dict[str, Any]:
    """Decodifica un token legado HS256."""
    payload = _verify_jwt(token, settings.JWT_SECRET_KEY)
    if payload.get("iss") != "anslinks-v2" or not payload.get("sub"):
        raise ValueError("Emisor o sujeto del token inválido.")
    return payload


def create_oauth_state_token(
    frontend_origin: Optional[str] = None,
    redirect_uri: Optional[str] = None,
) -> str:
    """Genera un token temporal firmado (10 min) para proteger el callback OAuth 2.0 contra CSRF."""
    now = int(time.time())
    payload: Dict[str, Any] = {
        "purpose": "google_oauth_state",
        "nonce": secrets.token_urlsafe(16),
        "origin": frontend_origin or settings.FRONTEND_URL,
        "redirect_uri": redirect_uri or settings.GOOGLE_REDIRECT_URI,
        "iat": now,
        "exp": now + 600,
    }
    return _sign_jwt(payload, settings.JWT_SECRET_KEY)


def verify_oauth_state_token(state: str) -> Dict[str, Any]:
    """Verifica el token 'state' devuelto por Google OAuth 2.0."""
    payload = _verify_jwt(state, settings.JWT_SECRET_KEY)
    if payload.get("purpose") != "google_oauth_state":
        raise ValueError("Token state OAuth inválido.")
    return payload


def get_current_sso_context(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
) -> AuthenticatedSsoContext:
    """Valida cookie/Bearer RS256 contra `ans-core`, resuelve RBAC y sincroniza usuario local sin retener sesión MySQL."""
    auth_header = (
        f"Bearer {credentials.credentials}"
        if credentials and credentials.credentials
        else request.headers.get("authorization")
    )
    raw_token = extract_sso_token(request.cookies.get(SSO_COOKIE_NAME), auth_header)
    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="No autenticado. Inicia sesión en Suite ANS para acceder.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        claims = _sso_jwt_verifier.verify_access_token(raw_token)
        access = _sso_permission_resolver.resolve_access(claims, raw_token)
    except (CoreJwtVerificationError, CoreAuthSessionError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(exc),
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    if not access.user_status:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Usuario inactivo en Suite ANS.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    db_key = str(getattr(engine, "url", "default"))
    local_user = _shadow_user_sync.get_cached_user(
        db_key=db_key,
        email=claims.email,
        full_name=access.full_name,
        avatar_url=access.avatar_url,
        core_user_id=claims.sub,
    )
    if local_user is None:
        try:
            with Session(engine) as session:
                local_user = _shadow_user_sync.resolve_local_user(
                    session=session,
                    email=claims.email,
                    full_name=access.full_name,
                    avatar_url=access.avatar_url,
                    core_user_id=claims.sub,
                )
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=str(exc),
                headers={"WWW-Authenticate": "Bearer"},
            ) from exc
    if local_user.id is None or not local_user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Usuario inactivo o no sincronizado en Radio Enlaces.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if (
        local_user.core_user_id
        and claims.sub
        and local_user.core_user_id.strip() != claims.sub.strip()
    ):
        _shadow_user_sync.invalidate_email(claims.email)
        _shadow_user_sync.invalidate_core_user_id(claims.sub)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Desajuste de identidad SSO; vuelve a iniciar sesión.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if local_user.email.strip().lower() != claims.email.strip().lower():
        _shadow_user_sync.invalidate_email(claims.email)
        _shadow_user_sync.invalidate_core_user_id(claims.sub)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Desajuste de identidad SSO; vuelve a iniciar sesión.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    ctx = AuthenticatedSsoContext(
        local_user=local_user,
        local_user_id=int(local_user.id),
        core_user_id=claims.sub,
        email=claims.email,
        role_id=claims.role_id,
        auth_method=claims.auth_method,
        permissions=tuple(access.permissions),
    )
    request.state.user_id = ctx.local_user_id
    request.state.sso_context = ctx
    return ctx


def get_current_user_and_claims(
    ctx: AuthenticatedSsoContext = Depends(get_current_sso_context),
) -> Tuple[User, Dict[str, Any]]:
    """Retorna la entidad local `User` y los claims SSO resueltos."""
    return ctx.local_user, {
        "sub": ctx.core_user_id,
        "local_user_id": ctx.local_user_id,
        "email": ctx.email,
        "roleId": ctx.role_id,
        "auth_method": ctx.auth_method,
        "permissions": list(ctx.permissions),
    }


def get_current_user(
    ctx: AuthenticatedSsoContext = Depends(get_current_sso_context),
) -> User:
    """Dependencia estándar para obtener el `User` local autenticado."""
    return ctx.local_user


def require_permission(permission: str) -> Callable[..., AuthenticatedSsoContext]:
    """Dependencia FastAPI que exige un permiso específico de `ans-core` (Regla de Oro RBAC)."""

    def _permission_guard(
        ctx: AuthenticatedSsoContext = Depends(get_current_sso_context),
    ) -> AuthenticatedSsoContext:
        if permission not in ctx.permissions:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Acceso denegado. Se requiere el permiso '{permission}'.",
            )
        return ctx

    return _permission_guard
