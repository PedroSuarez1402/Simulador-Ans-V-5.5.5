"""Endpoints REST de Autenticación Híbrida (Google Workspace OAuth 2.0 + Contraseña Local)."""

from typing import Any, Dict, Optional, Tuple
from urllib.parse import quote, urlparse

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import RedirectResponse
from sqlmodel import Session

from app.core.config import settings
from app.core.database import get_session
from app.core.security import (
    create_access_token,
    create_oauth_state_token,
    get_current_user_and_claims,
    get_shadow_user_sync,
    verify_oauth_state_token,
)
from app.infrastructure.database.models.user import User
from app.api.v1.schemas.auth import (
    AuthConfigResponse,
    LoginRequest,
    SetPasswordRequest,
    TokenResponse,
    UserPublic,
)
from app.use_cases.auth.auth_use_case import (
    authenticate_with_password,
    build_google_authorization_url,
    exchange_google_code_for_profile,
    is_google_oauth_configured,
    set_or_update_user_password,
    to_user_public,
    upsert_google_user,
)

router = APIRouter()


def _sanitize_frontend_origin(candidate: Optional[str]) -> str:
    """Normaliza y valida el origen del Frontend para redirecciones seguras."""
    default_origin = settings.FRONTEND_URL.rstrip("/")
    if not candidate:
        return default_origin
    try:
        parsed = urlparse(candidate.strip())
        if parsed.scheme in ("http", "https") and parsed.netloc:
            clean_origin = f"{parsed.scheme}://{parsed.netloc}"
            allowed = settings.CORS_ORIGINS
            if (
                "*" in allowed
                or clean_origin in allowed
                or clean_origin == default_origin
                or parsed.netloc.endswith(".grupoans.com.co")
                or parsed.netloc == "grupoans.com.co"
                or parsed.netloc.startswith("localhost")
                or parsed.netloc.startswith("127.0.0.1")
            ):
                return clean_origin
    except Exception:
        pass
    return default_origin


def _resolve_oauth_redirect_uri(request: Request, frontend_origin: Optional[str] = None) -> str:
    """Resuelve dinámicamente si el callback de Google debe dirigirse a localhost o al servidor de demo/producción."""
    _local_markers = ("localhost", "127.0.0.1", "testserver")

    # 1. Si el frontend_origin reportado es explícitamente local
    if frontend_origin:
        parsed = urlparse(frontend_origin.strip())
        netloc = parsed.netloc.lower()
        if any(marker in netloc for marker in _local_markers):
            return (settings.GOOGLE_REDIRECT_URI or "http://localhost:8000/api/v1/auth/google/callback").strip()
        if netloc:
            scheme = parsed.scheme or "https"
            return f"{scheme}://{parsed.netloc}/api/v1/auth/google/callback"

    # 2. Cabeceras enviadas por proxy inverso (Nginx) o navegador
    forwarded_host = request.headers.get("x-forwarded-host")
    forwarded_proto = request.headers.get("x-forwarded-proto") or "https"
    host_header = request.headers.get("host") or ""
    effective_host = (forwarded_host or host_header).strip().lower()

    if effective_host and not any(marker in effective_host for marker in _local_markers):
        proto = forwarded_proto if forwarded_proto in ("http", "https") else "https"
        return f"{proto}://{effective_host}/api/v1/auth/google/callback"

    # 3. Fallback a settings (localhost por defecto)
    return (settings.GOOGLE_REDIRECT_URI or "http://localhost:8000/api/v1/auth/google/callback").strip()


def _redirect_with_error(frontend_origin: str, message: str) -> RedirectResponse:
    """Redirige al Frontend adjuntando un mensaje de error legible en la URL."""
    base = frontend_origin.rstrip("/")
    return RedirectResponse(
        url=f"{base}/?auth_error={quote(message)}",
        status_code=status.HTTP_302_FOUND,
    )


@router.get(
    "/config",
    response_model=AuthConfigResponse,
    summary="Configuración pública de inicio de sesión",
)
def get_auth_config() -> AuthConfigResponse:
    """Retorna los dominios corporativos autorizados y si Google OAuth 2.0 está activo."""
    return AuthConfigResponse(
        google_enabled=is_google_oauth_configured(),
        allowed_domains=settings.get_allowed_domains(),
    )


@router.get(
    "/google/login",
    summary="Redirigir a Google Identity Services (OAuth 2.0 / OIDC)",
)
def google_oauth_login(
    request: Request,
    origin: Optional[str] = Query(
        default=None,
        description="Origen opcional del Frontend para retorno tras autenticar",
    ),
) -> RedirectResponse:
    """Inicia el flujo OAuth 2.0 redirigiendo al empleado al selector de cuentas de Google."""
    target_origin = _sanitize_frontend_origin(origin)

    if not is_google_oauth_configured():
        return _redirect_with_error(
            target_origin,
            "Falta configurar GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en el archivo backend/.env del servidor.",
        )

    resolved_redirect_uri = _resolve_oauth_redirect_uri(request, target_origin)
    state = create_oauth_state_token(
        frontend_origin=target_origin,
        redirect_uri=resolved_redirect_uri,
    )
    auth_url = build_google_authorization_url(state=state, redirect_uri=resolved_redirect_uri)
    return RedirectResponse(url=auth_url, status_code=status.HTTP_302_FOUND)


@router.get(
    "/google/callback",
    summary="Callback OAuth 2.0 de Google Workspace",
)
def google_oauth_callback(
    request: Request,
    code: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    error: Optional[str] = Query(default=None),
    session: Session = Depends(get_session),
) -> RedirectResponse:
    """Recibe el código temporal de Google, valida el dominio corporativo, crea/actualiza el usuario y emite JWT."""
    target_origin = settings.FRONTEND_URL.rstrip("/")
    resolved_redirect_uri = _resolve_oauth_redirect_uri(request, target_origin)

    if state:
        try:
            state_payload = verify_oauth_state_token(state)
            target_origin = _sanitize_frontend_origin(state_payload.get("origin"))
            if state_payload.get("redirect_uri"):
                resolved_redirect_uri = str(state_payload["redirect_uri"]).strip()
        except ValueError as exc:
            return _redirect_with_error(target_origin, str(exc))
    else:
        return _redirect_with_error(
            target_origin,
            "Parámetro de seguridad 'state' ausente en la respuesta de Google.",
        )

    if error:
        msg = (
            "Inicio de sesión con Google cancelado por el usuario."
            if error == "access_denied"
            else f"Google reportó un error de autenticación: {error}"
        )
        return _redirect_with_error(target_origin, msg)

    if not code:
        return _redirect_with_error(
            target_origin,
            "No se recibió el código de autorización temporal de Google.",
        )

    try:
        google_profile = exchange_google_code_for_profile(
            code, redirect_uri=resolved_redirect_uri
        )
        user = upsert_google_user(session, google_profile)
        if user.id is None:
            raise RuntimeError("No fue posible registrar el identificador del usuario.")

        jwt_token = create_access_token(
            user_id=user.id,
            email=user.email,
            auth_method="google",
        )
        # Se entrega en el fragmento hash (#auth_token=...) para no exponer el JWT en logs HTTP
        return RedirectResponse(
            url=f"{target_origin}/#auth_token={jwt_token}",
            status_code=status.HTTP_302_FOUND,
        )
    except PermissionError as exc:
        return _redirect_with_error(target_origin, str(exc))
    except Exception as exc:
        return _redirect_with_error(
            target_origin,
            str(exc) or "Error inesperado al procesar el inicio de sesión con Google.",
        )


@router.post(
    "/login",
    response_model=TokenResponse,
    summary="Iniciar sesión con correo corporativo y contraseña",
)
def login_with_email_and_password(
    payload: LoginRequest,
    session: Session = Depends(get_session),
) -> TokenResponse:
    """Autenticación tradicional para usuarios corporativos que ya activaron su contraseña."""
    try:
        user = authenticate_with_password(session, payload.email, payload.password)
    except PermissionError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(exc),
        ) from exc
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(exc),
        ) from exc

    if user.id is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Usuario inválido en base de datos.",
        )

    token = create_access_token(
        user_id=user.id,
        email=user.email,
        auth_method="password",
    )
    return TokenResponse(
        access_token=token,
        token_type="bearer",
        auth_method="password",
        requires_password_setup=not bool(user.password_hash),
        user=to_user_public(user, auth_method="password"),
    )


@router.get(
    "/me",
    response_model=UserPublic,
    summary="Obtener perfil del usuario autenticado",
)
def get_me(
    user_and_claims: Tuple[User, Dict[str, Any]] = Depends(get_current_user_and_claims),
) -> UserPublic:
    """Valida el JWT SSO actual y devuelve el usuario local sincronizado junto con sus permisos."""
    user, claims = user_and_claims
    public_user = to_user_public(user, auth_method=str(claims.get("auth_method", "password")))
    raw_perms = claims.get("permissions")
    if isinstance(raw_perms, list):
        public_user.permissions = [str(p) for p in raw_perms]
    return public_user


@router.post(
    "/set-password",
    response_model=TokenResponse,
    summary="Crear o cambiar la contraseña de acceso directo",
)
def set_password(
    payload: SetPasswordRequest,
    user_and_claims: Tuple[User, Dict[str, Any]] = Depends(get_current_user_and_claims),
    session: Session = Depends(get_session),
) -> TokenResponse:
    """Permite crear la contraseña tras el primer ingreso con Google o cambiar la existente."""
    user, claims = user_and_claims
    auth_method = str(claims.get("auth_method", "password"))
    db_user = session.get(User, user.id) if user.id is not None else None
    target_user = db_user or user

    try:
        updated_user = set_or_update_user_password(
            session=session,
            user=target_user,
            new_password=payload.password,
            confirm_password=payload.confirm_password,
            current_password=payload.current_password,
            auth_method=auth_method,
        )
        get_shadow_user_sync().invalidate_email(updated_user.email)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    fresh_token = create_access_token(
        user_id=int(updated_user.id or 0),
        email=updated_user.email,
        auth_method=auth_method,
    )
    return TokenResponse(
        access_token=fresh_token,
        token_type="bearer",
        auth_method=auth_method,
        requires_password_setup=False,
        user=to_user_public(updated_user, auth_method=auth_method),
    )
