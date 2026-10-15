"""Esquemas de validación Pydantic / SQLModel para Radios."""

from datetime import datetime
from typing import Any, Dict, List, Optional
from sqlmodel import SQLModel
from app.models.radio import RadioBase


class RadioCreate(RadioBase):
    """Esquema para la creación de un nuevo radio."""

    pass


class RadioUpdate(SQLModel):
    """Esquema para actualización parcial o total de un radio."""

    fabricante: Optional[str] = None
    modelo: Optional[str] = None
    frec_min_ghz: Optional[float] = None
    frec_max_ghz: Optional[float] = None
    tx_power_dbm: Optional[float] = None
    ganancia_integrada_dbi: Optional[float] = None
    throughput_gbps: Optional[float] = None
    anchos_banda_mhz: Optional[List[int]] = None
    mimo: Optional[str] = None
    modulacion: Optional[str] = None
    sensibilidad_rx_dbm: Optional[Dict[str, Any]] = None
    archivo_origen: Optional[str] = None
    notas: Optional[str] = None


class RadioRead(RadioBase):
    """Esquema de respuesta para lectura de un radio."""

    id: int
    created_at: datetime
    updated_at: datetime
