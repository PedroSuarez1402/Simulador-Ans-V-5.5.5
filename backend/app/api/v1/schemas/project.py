"""Esquemas Pydantic para CRUD Cloud-First de proyectos con concurrencia optimista."""

from datetime import datetime
from typing import Any, Dict, Optional
from pydantic import Field, model_validator
from sqlmodel import SQLModel

from app.api.v1.schemas.project_design import (
    DEFAULT_SCHEMA_VERSION,
    DesignPayloadSchema,
)


class _ProjectLegacyFieldsMixin(SQLModel):
    """Campos planos opcionales de compatibilidad Sitio A – Sitio B."""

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


class ProjectCreate(_ProjectLegacyFieldsMixin):
    """Carga útil para crear un proyecto Cloud-First del usuario autenticado."""

    nombre: str = Field(min_length=1, max_length=150)
    descripcion: Optional[str] = None
    schema_version: str = Field(default=DEFAULT_SCHEMA_VERSION, min_length=1, max_length=16)
    design_payload: Optional[DesignPayloadSchema] = None

    @model_validator(mode="after")
    def _require_design_or_legacy_coords(self) -> "ProjectCreate":
        if self.design_payload is not None:
            return self
        has_legacy_coords = (
            self.lat_a is not None
            and self.lon_a is not None
            and self.lat_b is not None
            and self.lon_b is not None
        )
        if not has_legacy_coords:
            raise ValueError(
                "Debes enviar 'design_payload' o las coordenadas completas (lat_a, lon_a, lat_b, lon_b)."
            )
        return self


class ProjectReplace(ProjectCreate):
    """Carga útil completa (`PUT`) con control de concurrencia optimista."""

    expected_version: int = Field(ge=1)


class ProjectUpdate(_ProjectLegacyFieldsMixin):
    """Carga útil parcial (`PATCH`) con control de concurrencia optimista."""

    expected_version: int = Field(ge=1)
    nombre: Optional[str] = Field(default=None, min_length=1, max_length=150)
    descripcion: Optional[str] = None
    schema_version: Optional[str] = Field(default=None, min_length=1, max_length=16)
    design_payload: Optional[DesignPayloadSchema] = None


class ProjectDuplicateRequest(SQLModel):
    """Carga útil opcional para duplicar un proyecto existente."""

    nombre: Optional[str] = Field(default=None, min_length=1, max_length=150)


class ProjectSummaryRead(SQLModel):
    """Cabecera ligera para listados rápidos (sin `design_payload` ni `id` secuencial)."""

    uuid: str
    organization_id: Optional[str] = None
    nombre: str
    descripcion: Optional[str] = None
    topology_mode: str
    site_count: int
    link_count: int
    frecuencia_ghz: Optional[float] = None
    distancia_total_km: Optional[float] = None
    schema_version: str
    version: int
    created_at: datetime
    updated_at: datetime


class ProjectDetailRead(ProjectSummaryRead):
    """Representación completa del proyecto con `design_payload` para edición en lienzo."""

    design_payload: Dict[str, Any]
    sitio_a_nombre: Optional[str] = None
    sitio_b_nombre: Optional[str] = None
    distancia_km: Optional[float] = None
    azimut_ab_deg: Optional[float] = None
    azimut_ba_deg: Optional[float] = None
