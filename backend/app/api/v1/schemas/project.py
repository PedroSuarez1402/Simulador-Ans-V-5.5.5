"""Esquemas Pydantic para CRUD de proyectos de radioenlace aislados por usuario."""

from datetime import datetime
from typing import Optional
from sqlmodel import Field, SQLModel


class ProjectCreate(SQLModel):
    """Carga útil para crear un proyecto del usuario autenticado (ignora cualquier user_id externo)."""

    nombre: str = Field(min_length=1, max_length=150)
    descripcion: Optional[str] = None
    sitio_a_nombre: str = Field(default="Sitio A", max_length=100)
    lat_a: float = Field(ge=-90.0, le=90.0)
    lon_a: float = Field(ge=-180.0, le=180.0)
    altura_a: float = Field(default=20.0, ge=0.0)
    sitio_b_nombre: str = Field(default="Sitio B", max_length=100)
    lat_b: float = Field(ge=-90.0, le=90.0)
    lon_b: float = Field(ge=-180.0, le=180.0)
    altura_b: float = Field(default=20.0, ge=0.0)
    capacidad_mbps: float = Field(default=500.0, gt=0.0)
    frecuencia_ghz: Optional[float] = Field(default=5.80, gt=0.0)
    potencia_tx_dbm: Optional[float] = 24.0
    ancho_canal_mhz: Optional[int] = Field(default=80, gt=0)
    factor_k: Optional[float] = Field(default=1.333, gt=0.0)
    perdidas_adicionales_db: Optional[float] = Field(default=2.0, ge=0.0)
    radio_id: Optional[int] = None
    antenna_id: Optional[int] = None


class ProjectUpdate(SQLModel):
    """Carga útil parcial para actualizar un proyecto perteneciente al usuario en sesión."""

    nombre: Optional[str] = Field(default=None, min_length=1, max_length=150)
    descripcion: Optional[str] = None
    sitio_a_nombre: Optional[str] = Field(default=None, max_length=100)
    lat_a: Optional[float] = Field(default=None, ge=-90.0, le=90.0)
    lon_a: Optional[float] = Field(default=None, ge=-180.0, le=180.0)
    altura_a: Optional[float] = Field(default=None, ge=0.0)
    sitio_b_nombre: Optional[str] = Field(default=None, max_length=100)
    lat_b: Optional[float] = Field(default=None, ge=-90.0, le=90.0)
    lon_b: Optional[float] = Field(default=None, ge=-180.0, le=180.0)
    altura_b: Optional[float] = Field(default=None, ge=0.0)
    capacidad_mbps: Optional[float] = Field(default=None, gt=0.0)
    frecuencia_ghz: Optional[float] = Field(default=None, gt=0.0)
    potencia_tx_dbm: Optional[float] = None
    ancho_canal_mhz: Optional[int] = Field(default=None, gt=0)
    factor_k: Optional[float] = Field(default=None, gt=0.0)
    perdidas_adicionales_db: Optional[float] = Field(default=None, ge=0.0)
    radio_id: Optional[int] = None
    antenna_id: Optional[int] = None


class ProjectRead(SQLModel):
    """Representación pública de un proyecto propiedad del usuario autenticado."""

    id: int
    user_id: int
    nombre: str
    descripcion: Optional[str] = None
    sitio_a_nombre: str
    lat_a: float
    lon_a: float
    altura_a: float
    sitio_b_nombre: str
    lat_b: float
    lon_b: float
    altura_b: float
    capacidad_mbps: float
    frecuencia_ghz: Optional[float] = None
    potencia_tx_dbm: Optional[float] = None
    ancho_canal_mhz: Optional[int] = None
    factor_k: Optional[float] = None
    perdidas_adicionales_db: Optional[float] = None
    radio_id: Optional[int] = None
    antenna_id: Optional[int] = None
    distancia_km: Optional[float] = None
    azimut_ab_deg: Optional[float] = None
    azimut_ba_deg: Optional[float] = None
    created_at: datetime
    updated_at: datetime
