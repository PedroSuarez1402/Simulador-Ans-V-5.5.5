"""Modelo de Datos para Radios de Telecomunicaciones con SQLModel."""

import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from pydantic import model_validator
from sqlalchemy import Column, Text, TypeDecorator
from sqlmodel import Field, SQLModel


def get_utc_now() -> datetime:
    """Retorna la fecha y hora actual en UTC con información de zona horaria."""
    return datetime.now(timezone.utc)


def build_mcs_curve(mcs_min: float, mcs_max: float) -> Dict[str, float]:
    """Genera los 14 umbrales de sensibilidad RX (MCS 0 a MCS 13) interpolados conforme a perfiles Wi-Fi 6E / 802.11ax."""
    relative_steps = [
        ("MCS0", 0.0000),   # BPSK 1/2
        ("MCS1", 0.0769),   # QPSK 1/2
        ("MCS2", 0.1538),   # QPSK 3/4
        ("MCS3", 0.2308),   # 16-QAM 1/2
        ("MCS4", 0.3077),   # 16-QAM 3/4
        ("MCS5", 0.4103),   # 64-QAM 2/3
        ("MCS6", 0.4615),   # 64-QAM 3/4
        ("MCS7", 0.5128),   # 64-QAM 5/6
        ("MCS8", 0.6154),   # 256-QAM 3/4
        ("MCS9", 0.6667),   # 256-QAM 5/6
        ("MCS10", 0.7692),  # 1024-QAM 3/4
        ("MCS11", 0.8462),  # 1024-QAM 5/6
        ("MCS12", 0.9231),  # 4096-QAM 3/4
        ("MCS13", 1.0000),  # 4096-QAM 5/6
    ]
    span = float(mcs_max) - float(mcs_min)
    return {
        label: round(float(mcs_min) + factor * span, 1)
        for label, factor in relative_steps
    }


def normalize_rx_sensitivity_map(raw_map: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """
    Normaliza el mapa de sensibilidad RX por ancho de canal (20, 40, 80, 160 MHz).
    Admite tanto formato plano legacy (`{"160": -83.0}`) como estructura desglosada por MCS:
    `{"160": {"mcs_min": -83.0, "mcs_max": -44.0, "mcs": {"MCS0": -83.0, ..., "MCS13": -44.0}}}`.
    """
    if raw_map is None or not isinstance(raw_map, dict):
        return raw_map

    normalized: Dict[str, Any] = {}
    for bw_key, val in raw_map.items():
        key_str = str(bw_key).strip()
        if isinstance(val, (int, float)):
            normalized[key_str] = float(val)
        elif isinstance(val, dict):
            mcs_dict_raw = val.get("mcs") if isinstance(val.get("mcs"), dict) else {}
            mcs_min = val.get("mcs_min")
            mcs_max = val.get("mcs_max")

            if mcs_min is None and mcs_dict_raw:
                mcs_min = mcs_dict_raw.get("MCS0", mcs_dict_raw.get("MCS1"))
            if mcs_max is None and mcs_dict_raw:
                mcs_max = mcs_dict_raw.get("MCS13", mcs_dict_raw.get("MCS12", mcs_dict_raw.get("MCS11")))

            try:
                mcs_min_f = float(mcs_min) if mcs_min is not None else -83.0
            except (TypeError, ValueError):
                mcs_min_f = -83.0

            try:
                mcs_max_f = float(mcs_max) if mcs_max is not None else round(mcs_min_f + 39.0, 1)
            except (TypeError, ValueError):
                mcs_max_f = round(mcs_min_f + 39.0, 1)

            if mcs_min_f > mcs_max_f:
                mcs_min_f, mcs_max_f = mcs_max_f, mcs_min_f

            mcs_curve = build_mcs_curve(mcs_min_f, mcs_max_f)
            for k, v in mcs_dict_raw.items():
                try:
                    mcs_curve[str(k).upper().replace(" ", "")] = float(v)
                except (TypeError, ValueError):
                    pass

            normalized[key_str] = {
                "mcs_min": round(mcs_min_f, 2),
                "mcs_max": round(mcs_max_f, 2),
                "mcs": mcs_curve,
            }
        else:
            normalized[key_str] = val

    return normalized


class JSONEncodedText(TypeDecorator):
    """Almacena estructuras JSON sobre columnas TEXT/JSON con compatibilidad total en MySQL y MariaDB."""

    impl = Text
    cache_ok = True

    def process_bind_param(self, value: Any, dialect: Any) -> Optional[str]:
        if value is None:
            return None
        if isinstance(value, str):
            return value
        return json.dumps(value, ensure_ascii=False)

    def process_result_value(self, value: Any, dialect: Any) -> Any:
        if value is None:
            return None
        if isinstance(value, (dict, list)):
            return value
        if isinstance(value, str):
            raw = value.strip()
            if not raw:
                return None
            return json.loads(raw)
        return value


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
        description="Modelo específico del radio (ej. C6x, B6x, ePMP Force 4600C)",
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
        default=28.0,
        description="Potencia de transmisión máxima de salida (dBm, ej. +28 dBm)",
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
        sa_column=Column(JSONEncodedText),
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
        sa_column=Column(JSONEncodedText),
        description=(
            "Mapeo JSON de sensibilidades de recepción (dBm) por ancho de canal (20, 40, 80, 160 MHz). "
            "Soporta par {'mcs_min': float, 'mcs_max': float, 'mcs': {'MCS0': ..., 'MCS13': ...}} o valor numérico base."
        ),
    )
    archivo_origen: Optional[str] = Field(
        default=None,
        max_length=255,
        description="Nombre del archivo datasheet PDF de donde se extrajo la información",
    )
    notas: Optional[str] = Field(
        default=None,
        sa_column=Column(Text),
        description="Observaciones técnicas o notas de ingeniería",
    )

    @model_validator(mode="before")
    @classmethod
    def _sync_rx_sensitivity_aliases(cls, data: Any) -> Any:
        if isinstance(data, dict):
            if "rx_sensitivity_dbm" in data and data.get("sensibilidad_rx_dbm") is None:
                data["sensibilidad_rx_dbm"] = data["rx_sensitivity_dbm"]
            if data.get("sensibilidad_rx_dbm") is not None:
                data["sensibilidad_rx_dbm"] = normalize_rx_sensitivity_map(data["sensibilidad_rx_dbm"])
        return data

    @property
    def rx_sensitivity_dbm(self) -> Optional[Dict[str, Any]]:
        """Alias compatible con nomenclatura técnica internacional (`rx_sensitivity_dbm`)."""
        return self.sensibilidad_rx_dbm

    @rx_sensitivity_dbm.setter
    def rx_sensitivity_dbm(self, value: Optional[Dict[str, Any]]) -> None:
        self.sensibilidad_rx_dbm = normalize_rx_sensitivity_map(value)


class Radio(RadioBase, table=True):
    """Entidad de base de datos para la tabla 'radios'."""

    __tablename__ = "radios"

    id: Optional[int] = Field(default=None, primary_key=True)
    created_at: datetime = Field(default_factory=get_utc_now)
    updated_at: datetime = Field(default_factory=get_utc_now)
