"""Entidades y Objetos de Valor puros del Dominio de Radioenlaces.

Libres de acoplamiento con SQLModel, SQLAlchemy o FastAPI.
"""

from dataclasses import dataclass, field
from enum import Enum
from typing import Dict, Optional


class TopologyKind(str, Enum):
    """Tipos de topología soportados por el motor de ingeniería y reportes."""

    PTP = "PTP"
    MULTIHOP = "MULTIHOP"
    PMP = "PMP"


@dataclass(frozen=True)
class GeoPoint:
    """Objeto de valor inmutable que representa una coordenada geográfica WGS-84."""

    lat: float
    lon: float

    def rounded_tile_key(self, decimals: int = 4) -> str:
        """Genera la clave intrínseca de celda (Flyweight Tile Key).

        Con 4 decimales la resolución espacial es ~11.1 metros en el ecuador,
        óptima para grillas SRTM 30m y Copernicus DEM 30m.
        """
        return f"{round(float(self.lat), decimals):.{decimals}f}:{round(float(self.lon), decimals):.{decimals}f}"


@dataclass(frozen=True)
class SiteEntity:
    """Entidad de dominio que modela un emplazamiento de telecomunicaciones."""

    name: str
    coordinates: GeoPoint
    antenna_height_m: float = 30.0
    ground_elevation_m: float = 0.0

    @property
    def total_altitude_amsl_m(self) -> float:
        """Altitud total de la antena sobre el nivel medio del mar (AMSL)."""
        return float(self.ground_elevation_m) + float(self.antenna_height_m)


@dataclass(frozen=True)
class LinkEndpoints:
    """Par origen-destino para cálculos geodésicos y de perfil topográfico."""

    site_a: SiteEntity
    site_b: SiteEntity
    frequency_ghz: float = 5.8
    k_factor: float = 1.333
    samples: int = 100


@dataclass
class RFSimulationInput:
    """Parámetros consolidados de entrada para la simulación integral de un radioenlace."""

    lat_a: float
    lon_a: float
    height_a_m: float
    lat_b: float
    lon_b: float
    height_b_m: float
    frecuencia_ghz: float = 5.8
    ancho_canal_mhz: int = 40
    potencia_tx_dbm: float = 27.0
    ganancia_antena_a_dbi: float = 28.0
    ganancia_antena_b_dbi: float = 28.0
    perdidas_adicionales_db: float = 2.0
    factor_k: float = 1.333
    samples: int = 100
    radio_a_id: Optional[int] = None
    radio_b_id: Optional[int] = None
    antenna_a_id: Optional[int] = None
    antenna_b_id: Optional[int] = None
    include_canopy: bool = False
    extra_metadata: Dict[str, float] = field(default_factory=dict)
