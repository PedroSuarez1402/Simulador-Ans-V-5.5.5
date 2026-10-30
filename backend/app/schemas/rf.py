"""Esquemas Pydantic para el cálculo de presupuesto RF (Link Budget), multitrayecto ITU-R y MCS automático."""

from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class MCSModeResult(BaseModel):
    """Resultado de evaluación para un escalón de modulación (MCS)."""

    mcs_label: str = "MCS0"
    modo: str
    modulacion: str
    code_rate: float
    umbral_rx_dbm: float
    fade_margin_db: float
    disponibilidad_pct: float
    receive_time_pct: float = 0.0
    capacidad_neta_mbps: float
    alcanzable: bool


class RFBudgetRequest(BaseModel):
    """Parámetros de entrada para el cálculo del balance de potencias RF."""

    distancia_km: float = Field(gt=0.0, description="Distancia geodésica del enlace en kilómetros")
    frecuencia_ghz: float = Field(gt=0.1, description="Frecuencia central de operación en GHz (ej. 5.80)")
    potencia_tx_dbm: float = Field(default=24.0, description="Potencia de salida del transmisor TX en dBm")
    ganancia_antena_a_dbi: float = Field(default=30.0, ge=0.0, description="Ganancia de antena en Sitio A en dBi")
    ganancia_antena_b_dbi: float = Field(default=30.0, ge=0.0, description="Ganancia de antena en Sitio B en dBi")
    perdidas_adicionales_db: float = Field(
        default=2.0, ge=0.0, description="Pérdidas acumuladas en conectores, cables y jumpers en dB (suma A+B)"
    )
    perdida_cable_a_db: Optional[float] = Field(
        default=None, ge=0.0, description="Pérdida de cable/conector en el extremo transmisor A en dB"
    )
    perdida_cable_b_db: Optional[float] = Field(
        default=None, ge=0.0, description="Pérdida de cable/conector en el extremo receptor B en dB"
    )
    perdida_exceso_db: float = Field(
        default=0.0, ge=0.0, description="Pérdida de exceso por absorción/difracción adicional en el vano en dB"
    )
    altitud_a_m: Optional[float] = Field(
        default=None, description="Altitud absoluta AMSL de la antena en Sitio A en metros (elevación_terreno + altura_torre)"
    )
    altitud_b_m: Optional[float] = Field(
        default=None, description="Altitud absoluta AMSL de la antena en Sitio B en metros (elevación_terreno + altura_torre)"
    )
    elevacion_a_m: Optional[float] = Field(default=None, description="Elevación del terreno en Sitio A (m AMSL)")
    altura_a_m: Optional[float] = Field(default=None, description="Altura de la antena sobre torre en Sitio A (m AGL)")
    elevacion_b_m: Optional[float] = Field(default=None, description="Elevación del terreno en Sitio B (m AMSL)")
    altura_b_m: Optional[float] = Field(default=None, description="Altura de la antena sobre torre en Sitio B (m AGL)")
    sensibilidad_rx_dbm: float = Field(
        default=-85.0, description="Sensibilidad umbral de recepción del radio para la modulación mínima (dBm)"
    )
    margen_disponibilidad_min_db: float = Field(
        default=27.28, ge=0.0, description="Margen de desvanecimiento mínimo de referencia para >= 99.99% anual"
    )
    ancho_canal_mhz: int = Field(
        default=80, gt=0, description="Ancho de canal de operación en MHz (20, 40, 80, 160)"
    )
    factor_k: float = Field(
        default=1.333, gt=0.1, description="Factor K de curvatura efectiva terrestre (estándar 4/3 = 1.333)"
    )
    k_geo: float = Field(
        default=3.6e-7, gt=0.0, description="Factor geoclimático/topográfico K_geo para ecuación de multitrayecto ITU-R"
    )
    radio_id: Optional[int] = Field(
        default=None, description="ID opcional del radio en la base de datos para cruzar matriz rx_sensitivity_dbm"
    )
    sensibilidad_rx_map: Optional[Dict[str, Any]] = Field(
        default=None, description="Mapa opcional de sensibilidad RX por ancho de canal del radio"
    )
    throughput_radio_gbps: Optional[float] = Field(
        default=None, description="Throughput máximo anunciado del radio en Gbps"
    )


class RFBudgetResponse(BaseModel):
    """Resultados analíticos del balance de enlace, disponibilidad ITU-R y modulación automática."""

    distancia_km: float
    frecuencia_ghz: float
    ancho_canal_mhz: int
    fspl_db: float
    eirp_a_dbm: float
    eirp_b_dbm: float
    nivel_rx_dbm: float
    nivel_rx_target_dbm: float = -50.0
    sensibilidad_rx_dbm: float
    fade_margin_db: float
    margen_requerido_99_99_db: float
    inclinacion_mrad: float = 0.0
    altitud_min_m: float = 0.0
    probabilidad_desvanecimiento_p0: float
    disponibilidad_estimada_pct: float
    tiempo_fuera_servicio_min_anual: float
    cumple_99_99: bool
    modulacion_alcanzable: str
    modo_mcs_alcanzable: str
    capacidad_util_mbps: float
    evaluacion_viabilidad: str
    recomendaciones: List[str]
    tabla_mcs: List[MCSModeResult] = Field(default_factory=list)


# =============================================================================
# ESQUEMAS PARA PRESUPUESTO RF DE ENLACES ENCADENADOS (MULTI-SALTO)
# =============================================================================

class HopRFBudgetInput(BaseModel):
    """Parámetros RF para un salto individual dentro de una cadena multi-salto."""

    hop_index: int = Field(..., description="Índice del salto (0 = A->B, 1 = B->C, ...)")
    site_from_name: str = Field(default="Sitio A", description="Nombre del sitio origen del salto")
    site_to_name: str = Field(default="Sitio B", description="Nombre del sitio destino del salto")
    distancia_km: float = Field(..., gt=0.0, description="Distancia geodésica del salto en km")
    frecuencia_ghz: float = Field(default=5.8, gt=0.1)
    potencia_tx_dbm: float = Field(default=24.0)
    ganancia_antena_a_dbi: float = Field(default=30.0, ge=0.0)
    ganancia_antena_b_dbi: float = Field(default=30.0, ge=0.0)
    perdidas_adicionales_db: float = Field(default=2.0, ge=0.0)
    perdida_cable_a_db: Optional[float] = Field(default=None, ge=0.0)
    perdida_cable_b_db: Optional[float] = Field(default=None, ge=0.0)
    perdida_exceso_db: float = Field(default=0.0, ge=0.0)
    altitud_a_m: Optional[float] = None
    altitud_b_m: Optional[float] = None
    sensibilidad_rx_dbm: float = Field(default=-85.0)
    margen_disponibilidad_min_db: float = Field(default=27.28, ge=0.0)
    ancho_canal_mhz: int = Field(default=80, gt=0)
    factor_k: float = Field(default=1.333, gt=0.1)
    k_geo: float = Field(default=3.6e-7, gt=0.0)
    radio_id: Optional[int] = None
    sensibilidad_rx_map: Optional[Dict[str, Any]] = None
    throughput_radio_gbps: Optional[float] = None


class HopRFBudgetResult(BaseModel):
    """Resultado del presupuesto RF de un salto individual en la cadena."""

    hop_index: int
    site_from_name: str
    site_to_name: str
    budget: RFBudgetResponse


class ChainRFBudgetRequest(BaseModel):
    """Solicitud de evaluación del balance RF y disponibilidad para una cadena completa de saltos."""

    hops: List[HopRFBudgetInput] = Field(..., min_length=1, description="Lista ordenada de saltos consecutivos")


class ChainRFBudgetResponse(BaseModel):
    """Resultado analítico global de la cadena de radioenlaces encadenados."""

    total_hops: int
    distancia_total_km: float
    disponibilidad_acumulada_pct: float
    tiempo_fuera_servicio_total_min_anual: float
    capacidad_cuello_botella_mbps: float
    cumple_99_99_global: bool
    evaluacion_global: str
    hops: List[HopRFBudgetResult]
