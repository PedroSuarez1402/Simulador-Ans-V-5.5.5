"""Esquemas Pydantic para el cálculo de presupuesto RF (Link Budget) y disponibilidad."""

from typing import List, Optional
from pydantic import BaseModel, Field


class RFBudgetRequest(BaseModel):
    """Parámetros de entrada para el cálculo del balance de potencias RF."""

    distancia_km: float = Field(gt=0.0, description="Distancia geodésica del enlace en kilómetros")
    frecuencia_ghz: float = Field(gt=0.1, description="Frecuencia central de operación en GHz (ej. 5.80)")
    potencia_tx_dbm: float = Field(default=24.0, description="Potencia de salida del transmisor TX en dBm")
    ganancia_antena_a_dbi: float = Field(default=30.0, ge=0.0, description="Ganancia de antena en Sitio A en dBi")
    ganancia_antena_b_dbi: float = Field(default=30.0, ge=0.0, description="Ganancia de antena en Sitio B en dBi")
    perdidas_adicionales_db: float = Field(
        default=2.0, ge=0.0, description="Pérdidas acumuladas en conectores, cables y jumpers en dB"
    )
    sensibilidad_rx_dbm: float = Field(
        default=-85.0, description="Sensibilidad umbral de recepción del radio para la modulación mínima (dBm)"
    )
    margen_disponibilidad_min_db: float = Field(
        default=15.0, ge=0.0, description="Margen de desvanecimiento mínimo para asegurar 99.99% de disponibilidad operativa"
    )


class RFBudgetResponse(BaseModel):
    """Resultados analíticos del balance de enlace y disponibilidad."""

    distancia_km: float
    frecuencia_ghz: float
    fspl_db: float
    eirp_a_dbm: float
    eirp_b_dbm: float
    nivel_rx_dbm: float
    sensibilidad_rx_dbm: float
    fade_margin_db: float
    disponibilidad_estimada_pct: float
    cumple_99_99: bool
    evaluacion_viabilidad: str
    recomendaciones: List[str]
