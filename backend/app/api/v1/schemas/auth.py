"""Esquemas Pydantic para Autenticación Híbrida (Google Workspace OIDC + Login Tradicional)."""

from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    """Petición de inicio de sesión tradicional con correo corporativo y contraseña."""

    email: str = Field(..., min_length=5, max_length=191, description="Correo electrónico corporativo")
    password: str = Field(..., min_length=1, max_length=128, description="Contraseña creada en ANSLINKS")


class SetPasswordRequest(BaseModel):
    """Petición para crear (primer ingreso con Google) o actualizar la contraseña local."""

    password: str = Field(
        ...,
        min_length=8,
        max_length=128,
        description="Nueva contraseña (mínimo 8 caracteres)",
    )
    confirm_password: str = Field(
        ...,
        min_length=8,
        max_length=128,
        description="Confirmación de la nueva contraseña",
    )
    current_password: Optional[str] = Field(
        default=None,
        max_length=128,
        description="Contraseña actual (requerida solo si ya tenía contraseña y no entró vía Google OAuth)",
    )


class UserPublic(BaseModel):
    # Esquema con los datos públicos del usuario autenticado.
    id: int
    email: str
    nombre: str
    foto_url: Optional[str] = None
    cargo: Optional[str] = None
    telefono: Optional[str] = None
    phone: Optional[str] = None
    has_password: bool
    auth_method: str = "password"
    ultimo_acceso: Optional[datetime] = None
    permissions: List[str] = Field(default_factory=list)


class TokenResponse(BaseModel):
    """Respuesta tras autenticación exitosa con token JWT firmado por ANSLINKS."""

    access_token: str
    token_type: str = "bearer"
    auth_method: str = "password"
    requires_password_setup: bool = False
    user: UserPublic


class AuthConfigResponse(BaseModel):
    """Configuración pública de autenticación para que el Frontend adapte la pantalla de Login."""

    google_enabled: bool
    allowed_domains: List[str]
