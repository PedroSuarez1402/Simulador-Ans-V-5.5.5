"""Modelo de Datos para Usuarios Corporativos con SQLModel (Autenticación Híbrida)."""

from datetime import datetime, timezone
from typing import Optional
from sqlmodel import Field, SQLModel


def get_utc_now() -> datetime:
    """Retorna la fecha y hora actual en UTC."""
    return datetime.now(timezone.utc)


class UserBase(SQLModel):
    """Campos base del usuario corporativo en ANSLINKS."""

    email: str = Field(
        index=True,
        unique=True,
        max_length=191,
        description="Correo electrónico corporativo único (ej. usuario@anscomunicaciones.com.co)",
    )
    nombre: str = Field(
        max_length=200,
        description="Nombre completo del colaborador obtenido de Google Workspace / Directorio",
    )
    foto_url: Optional[str] = Field(
        default=None,
        max_length=512,
        description="URL de la foto de perfil de Google Workspace",
    )
    cargo: Optional[str] = Field(
        default=None,
        max_length=150,
        description="Cargo o área enriquecido desde el directorio corporativo",
    )
    telefono: Optional[str] = Field(
        default=None,
        max_length=50,
        description="Teléfono de contacto enriquecido desde el directorio corporativo",
    )
    is_active: bool = Field(
        default=True,
        description="Indica si el usuario tiene acceso activo a la plataforma",
    )


class User(UserBase, table=True):
    """Entidad persistente en la tabla 'users' de MySQL."""

    __tablename__ = "users"

    id: Optional[int] = Field(default=None, primary_key=True)
    core_user_id: Optional[str] = Field(
        default=None,
        index=True,
        unique=True,
        max_length=128,
        description="Identificador único inmutable ('sub' / UUID) emitido por ans-core",
    )
    google_sub: Optional[str] = Field(
        default=None,
        index=True,
        unique=True,
        max_length=128,
        description="Identificador único inmutable 'sub' de Google OpenID Connect",
    )
    password_hash: Optional[str] = Field(
        default=None,
        max_length=255,
        description="Hash criptográfico (scrypt) de la contraseña local; None hasta que el usuario la cree",
    )
    ultimo_acceso: Optional[datetime] = Field(
        default=None,
        description="Fecha y hora UTC del último inicio de sesión exitoso",
    )
    created_at: datetime = Field(
        default_factory=get_utc_now,
        nullable=False,
        description="Fecha y hora UTC de creación del registro",
    )
    updated_at: datetime = Field(
        default_factory=get_utc_now,
        nullable=False,
        sa_column_kwargs={"onupdate": get_utc_now},
        description="Fecha y hora UTC de última actualización",
    )
