"""Esquemas Pydantic para el cálculo de presupuesto RF (Link Budget), multitrayecto ITU-R, Multi-Salto y Multipunto (PMP)."""

from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field

from app.api.v1.schemas.profile import ProfileResponse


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
    noise_figure_db: Optional[float] = Field(
        default=None, ge=0.0, description="Figura de ruido del receptor (NF) en dB (por defecto 5.0 dB)"
    )
    modo_mcs_manual: Optional[str] = Field(
        default=None, description="Modo MCS seleccionado manualmente por el usuario (None = automático)"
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
    ruido_piso_dbm: float = -89.97
    figura_ruido_db: float = 5.0
    fade_margin_db: float
    fade_margin_favorable_db: float = 0.0
    fade_margin_desfavorable_db: float = 0.0
    perdidas_adicionales_db: float = 0.0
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
    noise_figure_db: Optional[float] = Field(default=None, ge=0.0)
    modo_mcs_manual: Optional[str] = None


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


# =============================================================================
# ESQUEMAS PARA TOPOLOGÍA MULTIPUNTO RADIAL (PMP: AP -> MÚLTIPLES CPE)
# =============================================================================

class PmpApInput(BaseModel):
    """Parámetros técnicos y geográficos de la Estación Base (AP) en modo Multipunto."""

    name: str = Field(default="Estación Base (AP)", max_length=120)
    lat: float = Field(..., ge=-90.0, le=90.0, description="Latitud WGS-84 de la Estación Base")
    lon: float = Field(..., ge=-180.0, le=180.0, description="Longitud WGS-84 de la Estación Base")
    height_m: float = Field(default=30.0, ge=0.0, description="Altura de antena sectorial del AP en m AGL")
    radio_id: Optional[int] = Field(default=None, description="ID del radio AP en catálogo")
    antenna_id: Optional[int] = Field(default=None, description="ID de la antena sectorial en catálogo")
    antenna_gain_dbi: float = Field(default=17.0, ge=0.0, description="Ganancia de antena sectorial del AP en dBi")
    potencia_tx_dbm: float = Field(default=27.0, description="Potencia TX del AP en dBm")
    frecuencia_ghz: float = Field(default=5.80, gt=0.1, description="Frecuencia central del sector en GHz")
    ancho_canal_mhz: int = Field(default=40, gt=0, description="Ancho de canal del sector en MHz")
    perdidas_adicionales_db: float = Field(default=2.0, ge=0.0, description="Pérdidas acumuladas por enlace en dB")
    factor_k: float = Field(default=1.333, gt=0.1, description="Factor de refracción atmosférica K")
    margen_disponibilidad_min_db: float = Field(default=28.0, ge=0.0, description="Meta de Fade Margin 99.99% en dB")
    sensibilidad_rx_dbm: float = Field(default=-88.0, description="Sensibilidad RX base de respaldo en dBm")


class PmpCpeInput(BaseModel):
    """Parámetros técnicos y geográficos de un Suscriptor (CPE) conectado a la Estación Base."""

    cpe_id: str = Field(..., description="Identificador único del nodo CPE en el proyecto")
    name: str = Field(default="CPE Suscriptor", max_length=120)
    lat: float = Field(..., ge=-90.0, le=90.0, description="Latitud WGS-84 del CPE")
    lon: float = Field(..., ge=-180.0, le=180.0, description="Longitud WGS-84 del CPE")
    height_m: float = Field(default=12.0, ge=0.0, description="Altura de instalación del CPE en m AGL")
    radio_id: Optional[int] = Field(default=None, description="ID opcional del radio CPE en catálogo")
    antenna_id: Optional[int] = Field(default=None, description="ID opcional de la antena directiva del CPE")
    antenna_gain_dbi: float = Field(default=25.0, ge=0.0, description="Ganancia de antena del CPE en dBi")
    sensibilidad_rx_dbm: Optional[float] = Field(default=None, description="Sensibilidad umbral RX del CPE en dBm")


class PmpBudgetRequest(BaseModel):
    """Solicitud de simulación simultánea de perfil topográfico y presupuesto RF para modo PMP."""

    ap: PmpApInput
    cpes: List[PmpCpeInput] = Field(..., min_length=1, description="Lista de CPEs conectados al AP")
    samples_per_cpe: int = Field(default=128, ge=10, le=512, description="Puntos DEM por enlace AP->CPE")
    provider: str = Field(default="Auto", description="Proveedor DEM ('Auto', 'Google', 'Open-Meteo')")
    suavizado: bool = Field(default=True, description="Aplicar filtro de suavizado al terreno")


class PmpCpeBudgetResult(BaseModel):
    """Resultado integral (perfil topográfico + presupuesto RF + ITU-R P.530-17) para un CPE individual."""

    cpe_id: str
    cpe_name: str
    ap_name: str
    lat: float
    lon: float
    height_m: float
    distancia_km: float
    azimut_ap_cpe_deg: float
    azimut_cpe_ap_deg: float
    despeje_minimo_m: float
    puntos_obstruidos: int
    estado_los: str
    fspl_db: float
    eirp_ap_dbm: float
    nivel_rx_dbm: float
    sensibilidad_rx_dbm: float
    ruido_piso_dbm: float = -89.97
    fade_margin_db: float
    fade_margin_favorable_db: float = 0.0
    fade_margin_desfavorable_db: float = 0.0
    perdidas_adicionales_db: float = 0.0
    margen_requerido_99_99_db: float
    disponibilidad_itu_pct: float
    tiempo_fuera_servicio_min_anual: float
    cumple_99_99: bool
    modulacion_alcanzable: str
    modo_mcs_alcanzable: str
    capacidad_util_mbps: float
    profile: ProfileResponse
    budget: RFBudgetResponse


class PmpBudgetResponse(BaseModel):
    """Respuesta consolidada del sector Multipunto con los resultados simultáneos de todos los CPEs."""

    ap_name: str
    total_cpes: int
    cpes_despejados_los: int
    cpes_cumplen_99_99: int
    disponibilidad_minima_pct: float
    capacidad_promedio_mbps: float
    evaluacion_sector: str
    results: List[PmpCpeBudgetResult]
