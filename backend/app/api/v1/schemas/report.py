"""Esquemas Pydantic para la generación del Reporte Ejecutivo de Instalación en PDF y Lista de Materiales (BOM)."""

from typing import List, Optional
from pydantic import BaseModel, Field
from app.api.v1.schemas.profile import ProfilePoint
from app.api.v1.schemas.rf import MCSModeResult


class BOMItemSchema(BaseModel):
    """Representa un ítem dentro de la Lista de Materiales (Bill of Materials - BOM)."""

    part_number: str = Field(..., description="Código de parte del fabricante o interno (ej. C050940C221)")
    quantity: int = Field(..., ge=1, description="Cantidad requerida para el enlace completo")
    description: str = Field(
        ...,
        description="Descripción técnica detallada (equipo, antena, montaje, conectores, supresor)",
    )
    category: Optional[str] = Field(
        default="Equipo RF",
        description="Categoría logística: Radio, Antena, Montaje, Conectores/Cableado, Protección",
    )


class DefaultBOMRequest(BaseModel):
    """Solicitud para autogenerar la Lista de Materiales (BOM) según los equipos seleccionados."""

    radio_a_id: Optional[int] = None
    radio_b_id: Optional[int] = None
    antenna_a_id: Optional[int] = None
    antenna_b_id: Optional[int] = None
    symmetric: bool = True
    height_a_m: float = 30.0
    height_b_m: float = 30.0


class InstallationReportRequest(BaseModel):
    """Datos completos de entrada para generar el Reporte Ejecutivo de Instalación en PDF (estilo LINKPlanner)."""

    # 1. Datos del Cliente, Proyecto e Ingeniero Responsable
    project_name: str = Field(
        default="PROYECTO ENLACE PTP CORPORATIVO",
        description="Nombre del proyecto o ticket (ej. Project TICKET 3755 CIRION UM)",
    )
    client_name: str = Field(
        default="CLIENTE CORPORATIVO",
        description="Nombre del cliente final",
    )
    engineer_name: str = Field(
        default="Ingeniería ANSCOMUNICACIONES",
        description="Nombre del ingeniero responsable del diseño",
    )
    organization: str = Field(
        default="ANSCOMUNICACIONES S.A.S",
        description="Organización o empresa integradora",
    )
    phone: str = Field(
        default="",
        description="Teléfono de contacto de ingeniería",
    )
    email: str = Field(
        default="soportediseno2@anscomunicaciones.com.co",
        description="Correo electrónico de soporte/diseño",
    )
    report_date: Optional[str] = Field(
        default=None,
        description="Fecha del reporte (si se omite, se usa la fecha actual)",
    )

    # 2. Datos de los Sitios A (Master) y B (Slave)
    site_a_name: str = Field(..., description="Nombre del Sitio A (Master)")
    lat_a: float = Field(..., ge=-90.0, le=90.0)
    lon_a: float = Field(..., ge=-180.0, le=180.0)
    height_a_m: float = Field(..., ge=0.0, description="Altura de antena en torre Sitio A (m AGL)")

    site_b_name: str = Field(..., description="Nombre del Sitio B (Slave)")
    lat_b: float = Field(..., ge=-90.0, le=90.0)
    lon_b: float = Field(..., ge=-180.0, le=180.0)
    height_b_m: float = Field(..., ge=0.0, description="Altura de antena en torre Sitio B (m AGL)")

    # 3. Equipos Seleccionados y Parámetros RF
    radio_a_id: Optional[int] = None
    radio_b_id: Optional[int] = None
    antenna_a_id: Optional[int] = None
    antenna_b_id: Optional[int] = None
    symmetric: bool = True

    frecuencia_ghz: float = Field(default=5.8, gt=0.0)
    ancho_canal_mhz: int = Field(default=20, gt=0)
    potencia_tx_dbm: float = Field(default=24.0)
    perdidas_adicionales_db: float = Field(default=1.0, ge=0.0)
    factor_k: float = Field(default=1.333, gt=0.0)
    capacidad_requerida_mbps: float = Field(default=100.0, ge=0.0)
    margen_disponibilidad_min_db: float = Field(default=28.0, ge=0.0)

    # 4. Puntos del Perfil Topográfico (con terreno, vegetación en verde y edificaciones en rojo)
    puntos: List[ProfilePoint] = Field(
        default_factory=list,
        description="Lista de puntos del perfil topográfico calculado",
    )

    # 5. Lista de Materiales (BOM) personalizada o autogenerada
    bom_items: Optional[List[BOMItemSchema]] = Field(
        default=None,
        description="Lista de materiales (si se envía vacía o nula, se autogenera según los equipos)",
    )

    # 6. Tabla MCS opcional (si no se envía, el backend la recalcula)
    tabla_mcs: Optional[List[MCSModeResult]] = None

    # 7. Opción para incluir segunda gráfica enfocada en el corredor de Fresnel
    include_fresnel_focus_chart: bool = Field(
        default=False,
        description="Indica si se incluye la gráfica adicional con enfoque en la zona de Fresnel en el PDF",
    )

    # 8. Opción para incluir mapa geográfico de nodos y trazado del enlace
    include_geographic_map: bool = Field(
        default=True,
        description="Indica si se incluye la vista del mapa geográfico con nodos y enlaces en el PDF",
    )


# =============================================================================
# ESQUEMAS PARA REPORTE EJECUTIVO Y BOM DE ENLACES ENCADENADOS (MULTI-SALTO)
# =============================================================================

class ChainHopReportConfig(BaseModel):
    """Configuración e información técnica de un tramo individual dentro de una cadena multi-salto."""

    hop_index: int = Field(..., description="Índice del tramo (0 = A->B, 1 = B->C, ...)")
    site_from_name: str = Field(..., description="Nombre del sitio origen del tramo")
    lat_a: float = Field(..., ge=-90.0, le=90.0)
    lon_a: float = Field(..., ge=-180.0, le=180.0)
    height_a_m: float = Field(..., ge=0.0)

    site_to_name: str = Field(..., description="Nombre del sitio destino del tramo")
    lat_b: float = Field(..., ge=-90.0, le=90.0)
    lon_b: float = Field(..., ge=-180.0, le=180.0)
    height_b_m: float = Field(..., ge=0.0)

    radio_a_id: Optional[int] = None
    radio_b_id: Optional[int] = None
    antenna_a_id: Optional[int] = None
    antenna_b_id: Optional[int] = None
    symmetric: bool = True

    frecuencia_ghz: float = Field(default=5.8, gt=0.0)
    ancho_canal_mhz: int = Field(default=20, gt=0)
    potencia_tx_dbm: float = Field(default=24.0)
    perdidas_adicionales_db: float = Field(default=1.0, ge=0.0)
    factor_k: float = Field(default=1.333, gt=0.0)
    capacidad_requerida_mbps: float = Field(default=100.0, ge=0.0)
    margen_disponibilidad_min_db: float = Field(default=28.0, ge=0.0)

    puntos: List[ProfilePoint] = Field(default_factory=list)
    tabla_mcs: Optional[List[MCSModeResult]] = None


class ChainDefaultBOMRequest(BaseModel):
    """Solicitud de autogeneración de Lista de Materiales (BOM) consolidada para una cadena multi-salto."""

    hops: List[ChainHopReportConfig] = Field(..., min_length=1)


class ChainInstallationReportRequest(BaseModel):
    """Solicitud completa para la generación del Reporte Ejecutivo PDF multi-salto."""

    project_name: str = Field(default="PROYECTO ENLACE MULTI-SALTO ENCADENADO")
    client_name: str = Field(default="CLIENTE CORPORATIVO")
    engineer_name: str = Field(default="Ingeniería ANSCOMUNICACIONES")
    organization: str = Field(default="ANSCOMUNICACIONES S.A.S")
    phone: str = Field(default="")
    email: str = Field(default="soportediseno2@anscomunicaciones.com.co")
    report_date: Optional[str] = None

    hops: List[ChainHopReportConfig] = Field(..., min_length=1)
    bom_items: Optional[List[BOMItemSchema]] = None
    include_fresnel_focus_chart: bool = Field(
        default=False,
        description="Indica si se incluye la gráfica adicional con enfoque en la zona de Fresnel en cada salto del PDF",
    )
    include_geographic_map: bool = Field(
        default=True,
        description="Indica si se incluye la vista del mapa geográfico consolidado con los nodos y enlaces en el PDF",
    )
