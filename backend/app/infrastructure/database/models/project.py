"""Modelo de Datos Híbrido Relacional + JSON para Proyectos de Radioenlaces."""

from datetime import datetime, timezone
from typing import Any, Dict, Optional
from uuid import uuid4

from sqlalchemy import Column, Index, JSON, UniqueConstraint
from sqlmodel import Field, Relationship, SQLModel

from app.infrastructure.database.models.antenna import Antenna
from app.infrastructure.database.models.radio import Radio


def get_utc_now() -> datetime:
    """Retorna la fecha y hora actual en UTC con información de zona horaria."""
    return datetime.now(timezone.utc)


class ProjectBase(SQLModel):
    """Campos relacionales de cabecera para listado instantáneo y compatibilidad."""

    uuid: str = Field(
        default_factory=lambda: str(uuid4()),
        max_length=36,
        index=True,
        unique=True,
        nullable=False,
        description="Identificador público UUID expuesto en las rutas REST",
    )
    nombre: str = Field(
        index=True,
        unique=False,
        max_length=150,
        description="Nombre descriptivo del proyecto o radioenlace (único por propietario)",
    )
    descripcion: Optional[str] = Field(
        default=None,
        description="Descripción detallada, cliente o notas de planificación",
    )

    # Propiedad actual e infraestructura Multi-Tenant sembrada
    user_id: Optional[int] = Field(
        default=None,
        foreign_key="users.id",
        index=True,
        description="ID del usuario propietario local sincronizado con ans-core",
    )
    organization_id: Optional[str] = Field(
        default=None,
        max_length=64,
        index=True,
        description="Identificador opcional de empresa cliente / Tenant para fase comercial B2B",
    )

    # Metadatos indexables de resumen del diseño
    topology_mode: str = Field(
        default="PTP",
        max_length=20,
        index=True,
        nullable=False,
        description="Modo topológico resumido: PTP, MULTIHOP o PMP",
    )
    site_count: int = Field(
        default=2,
        nullable=False,
        description="Cantidad total de sitios o nodos en el proyecto",
    )
    link_count: int = Field(
        default=1,
        nullable=False,
        description="Cantidad total de enlaces o saltos RF en el proyecto",
    )
    frecuencia_ghz: Optional[float] = Field(
        default=5.80,
        description="Frecuencia principal de operación en GHz",
    )
    distancia_total_km: Optional[float] = Field(
        default=None,
        description="Distancia geodésica total acumulada de todos los enlaces (km)",
    )
    schema_version: str = Field(
        default="2.1",
        max_length=16,
        nullable=False,
        description="Versión del esquema de diseño alineada con .ansp",
    )
    version: int = Field(
        default=1,
        nullable=False,
        description="Contador incremental para control de concurrencia optimista",
    )

    # Campos de resumen del enlace principal (compatibilidad y consultas rápidas)
    sitio_a_nombre: str = Field(
        default="Sitio A",
        max_length=100,
        description="Nombre o identificador del Sitio A",
    )
    lat_a: Optional[float] = Field(
        default=None,
        description="Latitud geográfica del Sitio A en grados decimales (-90 a 90)",
    )
    lon_a: Optional[float] = Field(
        default=None,
        description="Longitud geográfica del Sitio A en grados decimales (-180 a 180)",
    )
    altura_a: float = Field(
        default=20.0,
        description="Altura de la antena en Sitio A sobre el nivel del terreno (metros)",
    )
    sitio_b_nombre: str = Field(
        default="Sitio B",
        max_length=100,
        description="Nombre o identificador del Sitio B",
    )
    lat_b: Optional[float] = Field(
        default=None,
        description="Latitud geográfica del Sitio B en grados decimales (-90 a 90)",
    )
    lon_b: Optional[float] = Field(
        default=None,
        description="Longitud geográfica del Sitio B en grados decimales (-180 a 180)",
    )
    altura_b: float = Field(
        default=20.0,
        description="Altura de la antena en Sitio B sobre el nivel del terreno (metros)",
    )
    capacidad_mbps: float = Field(
        default=500.0,
        description="Capacidad neta o throughput requerido para el enlace (Mbps)",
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
    radio_id: Optional[int] = Field(
        default=None,
        foreign_key="radios.id",
        description="ID del radio asignado al enlace principal",
    )
    antenna_id: Optional[int] = Field(
        default=None,
        foreign_key="antennas.id",
        description="ID de la antena asignada al enlace principal",
    )
    distancia_km: Optional[float] = Field(
        default=None,
        description="Distancia geodésica del tramo principal (km)",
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
    """Entidad híbrida de base de datos para la tabla 'projects'."""

    __tablename__ = "projects"
    __table_args__ = (
        UniqueConstraint("user_id", "nombre", name="uq_projects_user_nombre"),
        Index("ix_projects_user_updated", "user_id", "updated_at"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    design_payload: Dict[str, Any] = Field(
        default_factory=dict,
        sa_column=Column(JSON, nullable=False),
    )
    created_at: datetime = Field(default_factory=get_utc_now)
    updated_at: datetime = Field(default_factory=get_utc_now)

    radio: Optional[Radio] = Relationship()
    antenna: Optional[Antenna] = Relationship()
