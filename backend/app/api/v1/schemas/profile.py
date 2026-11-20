"""Esquemas Pydantic para cálculo de perfiles de elevación, línea de vista y arborización."""

from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class ProfileRequest(BaseModel):
    """Solicitud de cálculo de perfil topográfico y zonas de Fresnel."""

    lat_a: float = Field(description="Latitud geográfica Sitio A en grados decimales (-90 a 90)")
    lon_a: float = Field(description="Longitud geográfica Sitio A en grados decimales (-180 a 180)")
    altura_a_m: float = Field(default=20.0, ge=0.0, description="Altura antena A sobre terreno en metros")

    lat_b: float = Field(description="Latitud geográfica Sitio B en grados decimales (-90 a 90)")
    lon_b: float = Field(description="Longitud geográfica Sitio B en grados decimales (-180 a 180)")
    altura_b_m: float = Field(default=20.0, ge=0.0, description="Altura antena B sobre terreno en metros")

    frecuencia_ghz: float = Field(default=5.80, gt=0.1, description="Frecuencia de portadora en GHz")
    factor_k: float = Field(default=1.333, gt=0.1, description="Factor de refracción atmosférica K")
    samples: int = Field(default=256, ge=2, le=512, description="Número de puntos de muestreo a lo largo del enlace")
    provider: str = Field(default="Auto", description="Proveedor de elevación: 'Auto', 'Google' o 'Open-Meteo'")
    suavizado: bool = Field(default=True, description="Aplicar filtro de suavizado a la grilla DEM")


class ProfilePoint(BaseModel):
    """Información geométrica, topográfica, arbórea y de edificaciones de un punto a lo largo del enlace."""

    sample_index: int
    distancia_km: float
    lat: float
    lon: float
    elevacion_terreno_m: float
    cota_los_m: float
    cota_los_worst_m: Optional[float] = None
    fresnel_superior_m: float
    fresnel_inferior_m: float
    altura_arbol_auto_m: Optional[float] = 0.0
    altura_arbol_m: float = 0.0
    altura_edificio_auto_m: Optional[float] = 0.0
    altura_edificio_m: float = 0.0
    presencia_edificio: Optional[float] = 0.0
    tipo_estructura: Optional[str] = None
    cota_obstruccion_m: Optional[float] = None
    margen_los_m: Optional[float] = None
    margen_fresnel_m: Optional[float] = None
    margen_despeje_m: Optional[float] = None
    status: str = "🟢 Despejado"


class ProfileResponse(BaseModel):
    """Respuesta completa del perfil topográfico y geométrico."""

    distancia_total_km: float
    azimut_ab_deg: float
    azimut_ba_deg: float
    puntos: List[ProfilePoint]
    resumen_despeje: Dict[str, Any]


class CanopyProfileRequest(BaseModel):
    """Solicitud para agregar información de dosel vegetal, edificaciones 2.5D y obstáculos a un perfil existente."""

    puntos: List[ProfilePoint]
    exclusiones: Optional[List[Dict[str, Any]]] = Field(
        default=None,
        description="Lista de tramos a excluir [{'inicio_km': 1.0, 'fin_km': 2.5}]",
    )
    sobreescrituras: Optional[List[Dict[str, Any]]] = Field(
        default=None,
        description="Sobreescritura manual por rango [{'inicio_km': 2.0, 'fin_km': 2.5, 'altura_m': 15.0, 'activo': True}]",
    )
    sobreescrituras_puntuales: Optional[Dict[int, float]] = Field(
        default=None,
        description="Sobreescritura puntual de árboles por sample_index {sample_index: altura_m}",
    )
    sobreescrituras_edificios_puntuales: Optional[Dict[int, float]] = Field(
        default=None,
        description="Sobreescritura puntual de edificaciones por sample_index {sample_index: altura_m}",
    )
    obstaculos_manuales: Optional[List[Dict[str, Any]]] = Field(
        default=None,
        description="Obstáculos artificiales [{'distancia_km': 3.0, 'altura_m': 25.0, 'ancho_m': 10.0, 'nombre': 'Edificio'}]",
    )
    ee_project: Optional[str] = Field(default=None, description="Proyecto Google Earth Engine")


class CanopyProfileResponse(BaseModel):
    """Respuesta del perfil combinado con árboles, edificaciones y obstáculos."""

    puntos: List[ProfilePoint]
    total_obstrucciones_los: int
    total_intrusiones_fresnel: int
    estado_general: str


# =============================================================================
# ESQUEMAS PARA ENLACES ENCADENADOS (MULTI-SALTO A -> B -> C ...)
# =============================================================================

class SiteNodeSchema(BaseModel):
    """Representa un sitio geográfico dentro de una cadena multi-salto."""

    name: str = Field(default="Sitio", max_length=120, description="Nombre descriptivo del sitio")
    lat: float = Field(..., ge=-90.0, le=90.0, description="Latitud en grados decimales")
    lon: float = Field(..., ge=-180.0, le=180.0, description="Longitud en grados decimales")
    height_m: float = Field(default=20.0, ge=0.0, description="Altura de antena sobre terreno (m AGL)")


class ChainHopPairSchema(BaseModel):
    """Define explícitamente un salto (origen -> destino) en una topología multi-salto o ramificada."""

    hop_index: int = Field(..., ge=0, description="Índice del salto dentro de la red")
    site_from: SiteNodeSchema
    site_to: SiteNodeSchema
    frecuencia_ghz: Optional[float] = Field(
        default=None,
        gt=0.1,
        description="Frecuencia central específica del salto en GHz (independiente de otros saltos)",
    )
    factor_k: Optional[float] = Field(
        default=None,
        gt=0.1,
        description="Factor de refracción atmosférica K específico del salto",
    )


class ChainHopProfileResponse(BaseModel):
    """Resultado del perfil topográfico para un salto individual dentro de la cadena."""

    hop_index: int = Field(..., description="Índice secuencial del salto (0 = A->B, 1 = B->C, ...)")
    site_from: SiteNodeSchema
    site_to: SiteNodeSchema
    profile: ProfileResponse


class ChainProfileRequest(BaseModel):
    """Solicitud de cálculo de perfil topográfico para una red multi-salto (consecutiva o ramificada)."""

    sites: List[SiteNodeSchema] = Field(
        ...,
        min_length=2,
        description="Lista de al menos 2 sitios únicos de la red",
    )
    hops: Optional[List[ChainHopPairSchema]] = Field(
        default=None,
        description="Lista opcional de saltos explícitos (from -> to) para topologías ramificadas",
    )
    frecuencia_ghz: float = Field(default=5.80, gt=0.1, description="Frecuencia central de portadora en GHz")
    factor_k: float = Field(default=1.333, gt=0.1, description="Factor de refracción atmosférica K")
    samples_per_hop: int = Field(default=100, ge=10, le=512, description="Muestras de elevación por salto")
    provider: str = Field(default="Auto", description="Proveedor DEM ('Auto', 'Google', 'Open-Meteo')")
    suavizado: bool = Field(default=True, description="Aplicar filtro de suavizado a la grilla DEM")


class ChainProfileResponse(BaseModel):
    """Respuesta consolidada para la cadena de enlaces consecutivos."""

    total_sites: int
    total_hops: int
    distancia_total_cadena_km: float
    hops: List[ChainHopProfileResponse]
    despeje_minimo_global_m: float
    estado_global: str


class TerrainExtensionPoint(BaseModel):
    """Muestra topográfica individual del terreno extendido fuera de los nodos."""

    distancia_km: float = Field(..., description="Coordenada sobre el eje del enlace (negativo antes de A, > D después de B)")
    distancia_desde_nodo_km: float = Field(..., description="Distancia radial ortodrómica desde el nodo base (km)")
    lat: float = Field(..., description="Latitud geográfica WGS-84")
    lon: float = Field(..., description="Longitud geográfica WGS-84")
    elevacion_m: float = Field(..., description="Cota DEM pura del terreno sobre el nivel del mar")
    bulge_m: float = Field(..., description="Abombamiento por curvatura terrestre respecto a la LOS recta (negativo fuera del enlace)")
    y_curved_m: float = Field(..., description="Cota del terreno abombado (elevacion_m + bulge_m)")


class TerrainExtensionResponse(BaseModel):
    """Respuesta de extensión topográfica periférica para exploración fuera de límites."""

    direction: str = Field(..., description="'backward' (hacia atrás del Nodo A) o 'forward' (más allá del Nodo B)")
    azimuth_deg: float = Field(..., description="Azimut utilizado en la proyección ortodrómica")
    start_dist_km: float = Field(..., description="Distancia inicial solicitada desde el nodo base (km)")
    end_dist_km: float = Field(..., description="Distancia final solicitada desde el nodo base (km)")
    distancia_total_enlace: float = Field(..., description="Distancia total original del enlace (km)")
    k_factor: float = Field(..., description="Factor refractivo K aplicado")
    puntos: List[TerrainExtensionPoint] = Field(default_factory=list, description="Lista ordenada de muestras del terreno")
