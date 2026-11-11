"""Seguridad criptográfica, hashing de contraseñas y tokens JWT (RFC 7519 HS256).

Implementa:
- Hashing resistente a fuerza bruta mediante hashlib.scrypt (RFC 7914) con sal aleatoria de 128 bits.
- Generación y validación de JSON Web Tokens (JWT HS256) en tiempo constante.
- Tokens anti-CSRF 'state' para el flujo OAuth 2.0 / OIDC de Google Workspace.
- Dependencia de autenticación Bearer para proteger los endpoints de FastAPI.
"""

import base64
import hashlib
import hmac
import json
import secrets
import time
from typing import Any, Dict, Optional, Tuple

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlmodel import Session

from app.core.config import settings
from app.core.database import get_session
from app.infrastructure.database.models.user import User

bearer_scheme = HTTPBearer(auto_error=False)

# Parámetros criptográficos de scrypt (RFC 7914)
_SCRYPT_N = 16384  # 2^14
_SCRYPT_R = 8
_SCRYPT_P = 1
_SCRYPT_DKLEN = 32


def _b64url_encode(data: bytes) -> str:
    """Codifica bytes en Base64 URL-safe sin relleno '=' (estándar RFC 7515)."""
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(segment: str) -> bytes:
    """Decodifica una cadena Base64 URL-safe restaurando el relleno necesario."""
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
        n = int(parts[1])
        r = int(parts[2])
        p = int(parts[3])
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
    """Firma un diccionario payload como un JWT estándar HS256."""
    header = {"alg": "HS256", "typ": "JWT"}
    header_b64 = _b64url_encode(
        json.dumps(header, separators=(",", ":"), sort_keys=True).encode("utf-8")
    )
    payload_b64 = _b64url_encode(
        json.dumps(payload, separators=(",", ":")).encode("utf-8")
    )
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    signature = hmac.new(
        secret.encode("utf-8"), signing_input, hashlib.sha256
    ).digest()
    return f"{header_b64}.{payload_b64}.{_b64url_encode(signature)}"


def _verify_jwt(token: str, secret: str) -> Dict[str, Any]:
    """Verifica firma HS256 y expiración 'exp' de un JWT; lanza ValueError si es inválido."""
    if not token or token.count(".") != 2:
        raise ValueError("Formato de token JWT inválido.")

    header_b64, payload_b64, sig_b64 = token.split(".")
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    expected_sig = hmac.new(
        secret.encode("utf-8"), signing_input, hashlib.sha256
    ).digest()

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
    """Crea un token de acceso JWT firmado por ANSLINKS para autorizar consultas."""
    now = int(time.time())
    ttl_minutes = (
        expires_minutes
        if expires_minutes is not None
        else max(5, settings.JWT_EXPIRE_MINUTES)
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
    """Decodifica y valida un token de acceso de usuario."""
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


def get_current_user_and_claims(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    session: Session = Depends(get_session),
) -> Tuple[User, Dict[str, Any]]:
    """Dependencia que valida el Bearer JWT y retorna la entidad User activa junto con sus claims."""
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="No autenticado. Inicia sesión para acceder a ANSLINKS.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        claims = decode_access_token(credentials.credentials)
        user_id = int(claims["sub"])
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(exc) or "Token de acceso inválido o expirado.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    user = session.get(User, user_id)
    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Usuario inactivo o no encontrado.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return user, claims


def get_current_user(
    user_and_claims: Tuple[User, Dict[str, Any]] = Depends(get_current_user_and_claims),
) -> User:
    """Dependencia estándar de FastAPI para proteger rutas de la calculadora."""
    return user_and_claims[0]
