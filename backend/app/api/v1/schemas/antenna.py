"""Esquemas de validación Pydantic / SQLModel para Antenas."""

from datetime import datetime
from typing import Optional
from sqlmodel import SQLModel
from app.infrastructure.database.models.antenna import AntennaBase


class AntennaCreate(AntennaBase):
    """Esquema para la creación de una nueva antena."""

    pass


class AntennaUpdate(SQLModel):
    """Esquema para actualización parcial o total de una antena."""

    fabricante: Optional[str] = None
    modelo: Optional[str] = None
    ganancia_dbi: Optional[float] = None
    ganancia_low_dbi: Optional[float] = None
    ganancia_mid_dbi: Optional[float] = None
    ganancia_high_dbi: Optional[float] = None
    beamwidth_deg: Optional[float] = None
    diametro_m: Optional[float] = None
    frec_min_ghz: Optional[float] = None
    frec_max_ghz: Optional[float] = None
    polarizacion: Optional[str] = None
    relacion_frente_espalda_db: Optional[float] = None
    aislamiento_puertos_db: Optional[float] = None
    vswr: Optional[str] = None
    tipo_conector: Optional[str] = None
    blindaje_radomo: Optional[str] = None
    peso_kg: Optional[float] = None
    viento_operacional_kmh: Optional[float] = None
    viento_supervivencia_kmh: Optional[float] = None
    archivo_origen: Optional[str] = None
    notas: Optional[str] = None


class AntennaRead(AntennaBase):
    """Esquema de respuesta para lectura de una antena."""

    id: int
    created_at: datetime
    updated_at: datetime
