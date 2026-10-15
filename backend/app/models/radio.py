"""Modelo de Datos para Radios de Telecomunicaciones con SQLModel."""

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from sqlalchemy import Column, JSON
from sqlmodel import Field, SQLModel


def get_utc_now() -> datetime:
    """Retorna la fecha y hora actual en UTC con información de zona horaria."""
    return datetime.now(timezone.utc)


class RadioBase(SQLModel):
    """Campos base y comunes para el modelo Radio."""

    fabricante: str = Field(
        index=True,
        max_length=100,
        description="Fabricante o marca del equipo (ej. Mimosa Networks, Cambium, Ubiquiti)",
    )
    modelo: str = Field(
        index=True,
        unique=True,
        max_length=100,
        description="Modelo específico del radio (ej. C6x, B6x, Force 400)",
    )
    frec_min_ghz: Optional[float] = Field(
        default=None,
        description="Frecuencia mínima de operación en GHz",
    )
    frec_max_ghz: Optional[float] = Field(
        default=None,
        description="Frecuencia máxima de operación en GHz",
    )
    tx_power_dbm: Optional[float] = Field(
        default=None,
        description="Potencia de transmisión máxima de salida (dBm)",
    )
    ganancia_integrada_dbi: Optional[float] = Field(
        default=0.0,
        description="Ganancia de la antena integrada si la posee (dBi)",
    )
    throughput_gbps: Optional[float] = Field(
        default=None,
        description="Capacidad o throughput máximo anunciado en Gbps",
    )
    anchos_banda_mhz: Optional[List[int]] = Field(
        default=None,
        sa_column=Column(JSON),
        description="Lista de anchos de banda o canalizaciones soportadas en MHz (ej. [20, 40, 80, 160])",
    )
    mimo: Optional[str] = Field(
        default=None,
        max_length=50,
        description="Configuración MIMO soportada (ej. 2x2, 4x4 MU-MIMO)",
    )
    modulacion: Optional[str] = Field(
        default=None,
        max_length=100,
        description="Modulación máxima alcanzable (ej. 1024-QAM, 4096-QAM)",
    )
    sensibilidad_rx_dbm: Optional[Dict[str, Any]] = Field(
        default=None,
        sa_column=Column(JSON),
        description="Mapeo de sensibilidades de recepción (dBm) por canal o modo MCS",
    )
    archivo_origen: Optional[str] = Field(
        default=None,
        max_length=255,
        description="Nombre del archivo datasheet PDF de donde se extrajo la información",
    )
    notas: Optional[str] = Field(
        default=None,
        description="Observaciones técnicas o notas de ingeniería",
    )


class Radio(RadioBase, table=True):
    """Entidad de base de datos para la tabla 'radios'."""

    __tablename__ = "radios"

    id: Optional[int] = Field(default=None, primary_key=True)
    created_at: datetime = Field(default_factory=get_utc_now)
    updated_at: datetime = Field(default_factory=get_utc_now)
