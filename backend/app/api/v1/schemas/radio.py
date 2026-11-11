"""Esquemas de validación Pydantic / SQLModel para Radios."""

from datetime import datetime
from typing import Any, Dict, List, Optional, Union
from pydantic import BaseModel, Field, model_validator
from sqlmodel import SQLModel
from app.infrastructure.database.models.radio import RadioBase, normalize_rx_sensitivity_map


class ChannelMcsSensitivity(BaseModel):
    """Par de umbrales de sensibilidad RX (dBm) y desglose MCS (MCS 0 a MCS 13) para un ancho de canal."""

    mcs_min: float = Field(description="Umbral RX para modulación base (MCS 0 / MCS 1) en dBm, ej. -83.0")
    mcs_max: float = Field(description="Umbral RX para modulación máxima (MCS 12 / MCS 13) en dBm, ej. -44.0")
    mcs: Optional[Dict[str, float]] = Field(
        default=None,
        description="Desglose opcional de sensibilidad por modulación (MCS0 a MCS13) en dBm",
    )


RxSensitivityEntry = Union[float, int, ChannelMcsSensitivity, Dict[str, Any]]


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

    @model_validator(mode="before")
    @classmethod
    def _normalize_update_payload(cls, data: Any) -> Any:
        if isinstance(data, dict):
            if "rx_sensitivity_dbm" in data and data.get("sensibilidad_rx_dbm") is None:
                data["sensibilidad_rx_dbm"] = data["rx_sensitivity_dbm"]
            if data.get("sensibilidad_rx_dbm") is not None:
                data["sensibilidad_rx_dbm"] = normalize_rx_sensitivity_map(data["sensibilidad_rx_dbm"])
        return data


class RadioRead(RadioBase):
    """Esquema de respuesta para lectura de un radio."""

    id: int
    created_at: datetime
    updated_at: datetime
