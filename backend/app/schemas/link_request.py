"""Esquemas DTO (Data Transfer Objects) para solicitudes de cálculo de perfil y enlace."""

from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field


class LinkCoordinatesRequest(BaseModel):
    name_a: str = Field(default="Sitio A", description="Nombre del Sitio A")
    lat_a: float = Field(..., description="Latitud Sitio A (-90 a 90)")
    lon_a: float = Field(..., description="Longitud Sitio A (-180 a 180)")
    height_a: float = Field(default=20.0, ge=0.0, le=500.0, description="Altura antena sobre terreno A (m)")

    name_b: str = Field(default="Sitio B", description="Nombre del Sitio B")
    lat_b: float = Field(..., description="Latitud Sitio B (-90 a 90)")
    lon_b: float = Field(..., description="Longitud Sitio B (-180 a 180)")
    height_b: float = Field(default=20.0, ge=0.0, le=500.0, description="Altura antena sobre terreno B (m)")

    frequency_ghz: float = Field(default=5.8, ge=0.1, le=100.0, description="Frecuencia central en GHz")
    tx_power_dbm: float = Field(default=24.0, description="Potencia de transmisión TX (dBm)")
    antenna_a_gain_dbi: float = Field(default=32.5, description="Ganancia antena A (dBi)")
    antenna_b_gain_dbi: float = Field(default=32.5, description="Ganancia antena B (dBi)")
    cable_losses_db: float = Field(default=2.0, description="Pérdidas en guías de onda/cables (dB)")
    rx_sensitivity_dbm: float = Field(default=-90.0, description="Sensibilidad RX del radio (dBm)")
    k_factor: float = Field(default=1.333, ge=0.5, le=3.0, description="Factor refractivo K")
    samples: int = Field(default=512, ge=50, le=1024, description="Número de puntos a muestrear")


class ProfileRequest(LinkCoordinatesRequest):
    elevation_provider: str = Field(
        default="Open-Meteo",
        description="Proveedor de elevación: 'Open-Meteo' o 'Google'"
    )
    apply_smoothing: bool = Field(
        default=True,
        description="Aplica reconstrucción continua sub-píxel en Open-Meteo"
    )
    include_canopy: bool = Field(
        default=False,
        description="Consulta modelo ETH 10m en Google Earth Engine"
    )
    ee_project: Optional[str] = Field(
        default=None,
        description="ID del proyecto Google Earth Engine autenticado"
    )
    google_api_key: Optional[str] = Field(
        default=None,
        description="API Key opcional de Google Maps Elevation"
    )
    exclusions: Optional[List[Dict[str, Any]]] = Field(
        default=None,
        description="Lista de exclusiones de vegetación [{inicio_km, fin_km}]"
    )
    canopy_overrides: Optional[List[Dict[str, Any]]] = Field(
        default=None,
        description="Lista de overrides de altura de copa [{inicio_km, fin_km, altura_m, activo}]"
    )
    manual_obstacles: Optional[List[Dict[str, Any]]] = Field(
        default=None,
        description="Lista de obstáculos manuales [{distancia_km, altura_m, ancho_m, nombre, activo}]"
    )
