"""Servicio de Autenticación Híbrida Corporativa (Google Workspace OIDC + Contraseña Local).

Implementa:
- Construcción de URL de autorización OAuth 2.0 / OpenID Connect de Google.
- Intercambio seguro de código de autorización por tokens e identidad verificada.
- Validación estricta de dominios corporativos autorizados (@anscomunicaciones.com.co, @ansenergia.com.co).
- Enriquecimiento opcional contra el directorio interno de Grupo ANS con caché y respaldo ante fallos.
- Auto-aprovisionamiento (JIT Provisioning) en MySQL, creación de contraseña en primer ingreso y login tradicional.
"""

import logging
import threading
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from urllib.parse import urlencode

import requests
from sqlmodel import Session, select

from app.core.config import settings
from app.core.security import hash_password, verify_password
from app.infrastructure.database.models.user import User
from app.api.v1.schemas.auth import UserPublic

logger = logging.getLogger(__name__)

GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token"
GOOGLE_USERINFO_ENDPOINT = "https://openidconnect.googleapis.com/v1/userinfo"

# Caché ligero en memoria (TTL 10 min) para el directorio corporativo interno
_DIRECTORY_LOCK = threading.Lock()
_DIRECTORY_CACHE: Dict[str, Any] = {"expires_at": 0.0, "by_email": {}}
_DIRECTORY_TTL_SECONDS = 600


def get_utc_now() -> datetime:
    """Retorna fecha y hora actual en UTC."""
    return datetime.now(timezone.utc)


def normalize_email(email: str) -> str:
    """Normaliza un correo electrónico eliminando espacios y convirtiendo a minúsculas."""
    return (email or "").strip().lower()


def is_google_oauth_configured() -> bool:
    """Indica si las credenciales de Google Cloud OAuth 2.0 están presentes en configuración."""
    return bool(
        (settings.GOOGLE_CLIENT_ID or "").strip()
        and (settings.GOOGLE_CLIENT_SECRET or "").strip()
    )


def validate_corporate_domain(email: str) -> str:
    """Valida que el correo pertenezca a uno de los dominios corporativos permitidos.

    Raises:
        PermissionError: Si el correo es personal (@gmail.com, etc.) o no pertenece a los dominios autorizados.
    """
    clean_email = normalize_email(email)
    if "@" not in clean_email:
        raise PermissionError("Formato de correo electrónico inválido.")

    domain = clean_email.rsplit("@", 1)[-1]
    allowed_domains = settings.get_allowed_domains()

    if domain not in allowed_domains:
        formatted = ", ".join(f"@{d}" for d in allowed_domains)
        raise PermissionError(
            f"Acceso restringido: la cuenta '{clean_email}' no pertenece a un dominio corporativo autorizado ({formatted})."
        )
    return clean_email


def build_google_authorization_url(state: str, redirect_uri: Optional[str] = None) -> str:
    """Construye la URL segura de Google Identity / OAuth 2.0 para iniciar el flujo OIDC."""
    if not is_google_oauth_configured():
        raise RuntimeError(
            "Google OAuth 2.0 no está configurado en el servidor. "
            "Agrega GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en backend/.env."
        )

    effective_redirect_uri = (
        redirect_uri or settings.GOOGLE_REDIRECT_URI or ""
    ).strip()
    allowed_domains = settings.get_allowed_domains()
    params: Dict[str, str] = {
        "client_id": (settings.GOOGLE_CLIENT_ID or "").strip(),
        "redirect_uri": effective_redirect_uri,
        "response_type": "code",
        "scope": "openid email profile",
        "access_type": "offline",
        "prompt": "select_account",
        "state": state,
    }
    # Si solo hay un dominio corporativo configurado, sugerimos 'hd' a Google
    if len(allowed_domains) == 1:
        params["hd"] = allowed_domains[0]

    return f"{GOOGLE_AUTH_ENDPOINT}?{urlencode(params)}"


def exchange_google_code_for_profile(
    code: str, redirect_uri: Optional[str] = None
) -> Dict[str, Any]:
    """Intercambia el código temporal OAuth 2.0 con Google y obtiene el perfil verificado del empleado."""
    if not is_google_oauth_configured():
        raise RuntimeError("Faltan credenciales GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET en backend/.env.")

    effective_redirect_uri = (
        redirect_uri or settings.GOOGLE_REDIRECT_URI or ""
    ).strip()
    token_resp = requests.post(
        GOOGLE_TOKEN_ENDPOINT,
        data={
            "code": code,
            "client_id": (settings.GOOGLE_CLIENT_ID or "").strip(),
            "client_secret": (settings.GOOGLE_CLIENT_SECRET or "").strip(),
            "redirect_uri": effective_redirect_uri,
            "grant_type": "authorization_code",
        },
        timeout=12,
    )

    if token_resp.status_code != 200:
        logger.error("Error intercambiando código con Google OAuth: %s", token_resp.text)
        raise RuntimeError("No fue posible validar el código de autorización con Google.")

    token_data = token_resp.json()
    access_token = token_data.get("access_token")
    if not access_token:
        raise RuntimeError("Google no devolvió un access_token válido.")

    userinfo_resp = requests.get(
        GOOGLE_USERINFO_ENDPOINT,
        headers={"Authorization": f"Bearer {access_token}"},
        timeout=10,
    )
    if userinfo_resp.status_code != 200:
        logger.error("Error consultando userinfo de Google: %s", userinfo_resp.text)
        raise RuntimeError("No fue posible obtener los datos del perfil desde Google.")

    profile = userinfo_resp.json()
    if not profile.get("email") or not profile.get("email_verified", False):
        raise PermissionError("La cuenta de Google no posee un correo electrónico verificado.")

    return {
        "email": normalize_email(profile["email"]),
        "name": (profile.get("name") or "").strip(),
        "picture": (profile.get("picture") or "").strip() or None,
        "sub": str(profile.get("sub") or "").strip() or None,
    }


def _extract_users_list_from_directory_payload(payload: Any) -> List[Dict[str, Any]]:
    """Extrae la lista de usuarios desde distintos formatos posibles del endpoint de directorio."""
    if isinstance(payload, list):
        return [item for item in payload if isinstance(item, dict)]
    if isinstance(payload, dict):
        for key in ("users", "data", "items", "results", "empleados"):
            val = payload.get(key)
            if isinstance(val, list):
                return [item for item in val if isinstance(item, dict)]
    return []


def _parse_directory_entry(entry: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Normaliza un registro del directorio Google Workspace de Grupo ANS."""
    raw_email = (
        entry.get("primaryEmail")
        or entry.get("email")
        or entry.get("correo")
        or entry.get("mail")
    )
    if not raw_email or not isinstance(raw_email, str):
        return None

    email = normalize_email(raw_email)

    # Extraer nombre completo
    full_name: Optional[str] = None
    name_field = entry.get("name")
    if isinstance(name_field, dict):
        full_name = name_field.get("fullName") or (
            f"{name_field.get('givenName', '')} {name_field.get('familyName', '')}".strip()
        )
    elif isinstance(name_field, str):
        full_name = name_field.strip()
    if not full_name:
        full_name = (
            entry.get("fullName")
            or entry.get("nombre_completo")
            or entry.get("nombre")
        )

    # Extraer foto
    photo_url = (
        entry.get("thumbnailPhotoUrl")
        or entry.get("photoUrl")
        or entry.get("picture")
        or entry.get("foto_url")
    )

    # Extraer cargo o departamento
    cargo: Optional[str] = None
    orgs = entry.get("organizations")
    if isinstance(orgs, list) and orgs:
        first_org = orgs[0] if isinstance(orgs[0], dict) else {}
        title = (first_org.get("title") or "").strip()
        dept = (first_org.get("department") or "").strip()
        cargo = " — ".join(p for p in (title, dept) if p) or None
    if not cargo:
        cargo = (
            entry.get("title")
            or entry.get("cargo")
            or entry.get("department")
            or entry.get("orgUnitPath")
        )
        if isinstance(cargo, str):
            cargo = cargo.strip().lstrip("/") or None

    # Extraer teléfono o celular de contacto corporativo
    phone_val: Optional[str] = None
    phones_field = entry.get("phones")
    if isinstance(phones_field, list) and phones_field:
        first_phone = phones_field[0] if isinstance(phones_field[0], dict) else {}
        phone_val = first_phone.get("value")
    if not phone_val:
        for k in ("phone", "telefono", "celular", "phoneNumber", "mobile"):
            raw_val = entry.get(k)
            if raw_val is not None and str(raw_val).strip():
                phone_val = str(raw_val).strip()
                break

    suspended = bool(entry.get("suspended") is True or entry.get("archived") is True)

    return {
        "email": email,
        "nombre": str(full_name).strip() if full_name else None,
        "foto_url": str(photo_url).strip() if photo_url else None,
        "cargo": str(cargo)[:150] if cargo else None,
        "phone": str(phone_val)[:50] if phone_val else None,
        "suspended": suspended,
    }


def fetch_directory_user_info(email: str) -> Dict[str, Any]:
    """Consulta (con caché y degradación elegante) el endpoint de directorio interno de Grupo ANS."""
    directory_url = (settings.GOOGLE_DIRECTORY_API_URL or "").strip()
    if not directory_url:
        return {}

    clean_email = normalize_email(email)
    now = time.monotonic()

    with _DIRECTORY_LOCK:
        if now < _DIRECTORY_CACHE["expires_at"] and _DIRECTORY_CACHE["by_email"]:
            return dict(_DIRECTORY_CACHE["by_email"].get(clean_email, {}))

    try:
        resp = requests.get(directory_url, timeout=4.5)
        if resp.status_code != 200:
            logger.warning(
                "Directorio interno respondió HTTP %s; continuando con perfil OAuth.",
                resp.status_code,
            )
            return {}

        entries = _extract_users_list_from_directory_payload(resp.json())
        mapped: Dict[str, Dict[str, Any]] = {}
        for raw_entry in entries:
            parsed = _parse_directory_entry(raw_entry)
            if parsed and parsed["email"]:
                mapped[parsed["email"]] = parsed

        with _DIRECTORY_LOCK:
            _DIRECTORY_CACHE["by_email"] = mapped
            _DIRECTORY_CACHE["expires_at"] = time.monotonic() + _DIRECTORY_TTL_SECONDS

        return dict(mapped.get(clean_email, {}))
    except Exception as exc:
        logger.warning(
            "No se pudo contactar el directorio interno (%s); aplicando respaldo OAuth.",
            exc,
        )
        return {}


def upsert_google_user(session: Session, google_profile: Dict[str, Any]) -> User:
    """Valida dominio corporativo, enriquece con directorio y crea o actualiza el usuario en MySQL."""
    email = validate_corporate_domain(google_profile.get("email", ""))
    google_sub = google_profile.get("sub")
    google_name = (google_profile.get("name") or "").strip()
    google_pic = google_profile.get("picture")

    # Enriquecimiento opcional contra directorio corporativo de Grupo ANS
    dir_info = fetch_directory_user_info(email)
    if dir_info.get("suspended") is True:
        raise PermissionError(
            "Esta cuenta corporativa se encuentra suspendida en el directorio de Grupo ANS."
        )

    resolved_name = (
        google_name
        or dir_info.get("nombre")
        or email.split("@")[0].replace(".", " ").title()
    )
    resolved_photo = google_pic or dir_info.get("foto_url")
    resolved_cargo = dir_info.get("cargo")
    resolved_phone = dir_info.get("phone")

    # Buscar usuario existente por correo o google_sub
    user = session.exec(select(User).where(User.email == email)).first()
    if user is None and google_sub:
        user = session.exec(select(User).where(User.google_sub == google_sub)).first()

    now = get_utc_now()

    if user is None:
        user = User(
            email=email,
            nombre=resolved_name[:200],
            foto_url=resolved_photo[:512] if resolved_photo else None,
            cargo=resolved_cargo[:150] if resolved_cargo else None,
            telefono=resolved_phone[:50] if resolved_phone else None,
            google_sub=google_sub,
            password_hash=None,
            is_active=True,
            ultimo_acceso=now,
            created_at=now,
            updated_at=now,
        )
        session.add(user)
    else:
        if not user.is_active:
            raise PermissionError(
                "Tu cuenta se encuentra desactivada en ANSLINKS. Contacta al administrador."
            )
        user.email = email
        if resolved_name:
            user.nombre = resolved_name[:200]
        if resolved_photo:
            user.foto_url = resolved_photo[:512]
        if resolved_cargo:
            user.cargo = resolved_cargo[:150]
        if resolved_phone:
            user.telefono = resolved_phone[:50]
        if google_sub:
            user.google_sub = google_sub
        user.ultimo_acceso = now
        user.updated_at = now
        session.add(user)

    session.commit()
    session.refresh(user)
    return user


def authenticate_with_password(session: Session, email: str, password: str) -> User:
    """Autentica un usuario corporativo mediante su correo y la contraseña creada en ANSLINKS."""
    clean_email = validate_corporate_domain(email)

    user = session.exec(select(User).where(User.email == clean_email)).first()
    if user is None:
        raise ValueError(
            "Este correo aún no está registrado en ANSLINKS. "
            "Ingresa por primera vez con el botón 'Iniciar sesión con Google' para activar tu cuenta."
        )

    if not user.is_active:
        raise PermissionError(
            "Tu cuenta se encuentra desactivada. Contacta al administrador."
        )

    if not user.password_hash:
        raise ValueError(
            "Aún no has configurado una contraseña local. "
            "Haz clic en 'Iniciar sesión con Google' para crear tu contraseña."
        )

    if not verify_password(password, user.password_hash):
        raise ValueError("Correo electrónico o contraseña incorrectos.")

    now = get_utc_now()
    user.ultimo_acceso = now
    user.updated_at = now
    session.add(user)
    session.commit()
    session.refresh(user)
    return user


def set_or_update_user_password(
    session: Session,
    user: User,
    new_password: str,
    confirm_password: str,
    current_password: Optional[str] = None,
    auth_method: str = "password",
) -> User:
    """Crea la contraseña en el primer ingreso con Google o actualiza una contraseña existente."""
    if len(new_password) < 8:
        raise ValueError("La contraseña debe tener al menos 8 caracteres.")

    if new_password != confirm_password:
        raise ValueError("Las contraseñas ingresadas no coinciden.")

    # Si ya tenía contraseña y NO entró con Google OAuth en esta sesión, exigir la contraseña actual
    if user.password_hash and auth_method != "google":
        if not current_password:
            raise ValueError("Debes ingresar tu contraseña actual para cambiarla.")
        if not verify_password(current_password, user.password_hash):
            raise ValueError("La contraseña actual ingresada no es correcta.")

    user.password_hash = hash_password(new_password)
    user.updated_at = get_utc_now()
    session.add(user)
    session.commit()
    session.refresh(user)
    return user


def to_user_public(user: User, auth_method: str = "password") -> UserPublic:
    # Convierte el modelo User al esquema público seguro enriqueciendo con teléfono.
    phone_val = getattr(user, "telefono", None)
    if not phone_val and user.email:
        dir_info = fetch_directory_user_info(user.email)
        phone_val = dir_info.get("phone")
    return UserPublic(
        id=int(user.id or 0),
        email=user.email,
        nombre=user.nombre,
        foto_url=user.foto_url,
        cargo=user.cargo,
        telefono=phone_val,
        phone=phone_val,
        has_password=bool(user.password_hash),
        auth_method=auth_method,
        ultimo_acceso=user.ultimo_acceso,
    )
