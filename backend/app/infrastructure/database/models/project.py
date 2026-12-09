"""Modelo de Datos para Proyectos de Radioenlaces con SQLModel."""

from datetime import datetime, timezone
from typing import Optional
from sqlalchemy import UniqueConstraint
from sqlmodel import Field, Relationship, SQLModel
from app.infrastructure.database.models.antenna import Antenna
from app.infrastructure.database.models.radio import Radio


def get_utc_now() -> datetime:
    """Retorna la fecha y hora actual en UTC con información de zona horaria."""
    return datetime.now(timezone.utc)


class ProjectBase(SQLModel):
    """Campos base y comunes para el modelo Project."""

    nombre: str = Field(
        index=True,
        unique=False,
        max_length=150,
        description="Nombre descriptivo del proyecto o radioenlace PTP (único por propietario)",
    )
    descripcion: Optional[str] = Field(
        default=None,
        description="Descripción detallada, cliente o notas de planificación",
    )

    # Parámetros Sitio A
    sitio_a_nombre: str = Field(
        default="Sitio A",
        max_length=100,
        description="Nombre o identificador del Sitio A",
    )
    lat_a: float = Field(
        description="Latitud geográfica del Sitio A en grados decimales (-90 a 90)",
    )
    lon_a: float = Field(
        description="Longitud geográfica del Sitio A en grados decimales (-180 a 180)",
    )
    altura_a: float = Field(
        default=20.0,
        description="Altura de la antena en Sitio A sobre el nivel del terreno (metros)",
    )

    # Parámetros Sitio B
    sitio_b_nombre: str = Field(
        default="Sitio B",
        max_length=100,
        description="Nombre o identificador del Sitio B",
    )
    lat_b: float = Field(
        description="Latitud geográfica del Sitio B en grados decimales (-90 a 90)",
    )
    lon_b: float = Field(
        description="Longitud geográfica del Sitio B en grados decimales (-180 a 180)",
    )
    altura_b: float = Field(
        default=20.0,
        description="Altura de la antena en Sitio B sobre el nivel del terreno (metros)",
    )

    # Requerimientos y Parámetros RF
    capacidad_mbps: float = Field(
        default=500.0,
        description="Capacidad neta o throughput requerido para el enlace (Mbps)",
    )
    frecuencia_ghz: Optional[float] = Field(
        default=5.80,
        description="Frecuencia central de operación en GHz",
    )
    potencia_tx_dbm: Optional[float] = Field(
        default=24.0,
        description="Potencia de transmisión configurada en dBm",
    )
    ancho_canal_mhz: Optional[int] = Field(
        default=80,
        description="Ancho de canal RF configurado en MHz",
    )
    factor_k: Optional[float] = Field(
        default=1.333,
        description="Factor de refracción atmosférica K (1.333 para atmósfera estándar)",
    )
    perdidas_adicionales_db: Optional[float] = Field(
        default=2.0,
        description="Pérdidas adicionales contempladas (conectores, jumpers, etc.) en dB",
    )

    # Claves foráneas para equipamiento seleccionado y propietario local
    user_id: Optional[int] = Field(
        default=None,
        foreign_key="users.id",
        index=True,
        description="ID del usuario propietario local sincronizado con ans-core",
    )
    radio_id: Optional[int] = Field(
        default=None,
        foreign_key="radios.id",
        description="ID del radio asignado al enlace",
    )
    antenna_id: Optional[int] = Field(
        default=None,
        foreign_key="antennas.id",
        description="ID de la antena asignada al enlace",
    )

    # Métricas geodésicas calculadas
    distancia_km: Optional[float] = Field(
        default=None,
        description="Distancia geodésica calculada entre Sitio A y Sitio B (km)",
    )
    azimut_ab_deg: Optional[float] = Field(
        default=None,
        description="Azimut geodésico desde Sitio A hacia Sitio B en grados",
    )
    azimut_ba_deg: Optional[float] = Field(
        default=None,
        description="Azimut geodésico desde Sitio B hacia Sitio A en grados",
    )


class Project(ProjectBase, table=True):
    """Entidad de base de datos para la tabla 'projects'."""

    __tablename__ = "projects"
    __table_args__ = (
        UniqueConstraint("user_id", "nombre", name="uq_projects_user_nombre"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    created_at: datetime = Field(default_factory=get_utc_now)
    updated_at: datetime = Field(default_factory=get_utc_now)

    # Relaciones relacionales con Radio y Antenna
    radio: Optional[Radio] = Relationship()
    antenna: Optional[Antenna] = Relationship()
