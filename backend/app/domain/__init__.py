"""Capa de Dominio (Clean Architecture / DDD).

Contiene:
- `constants`: Constantes físicas puras (WGS-84, factor K, velocidad de la luz, perfiles MCS).
- `entities`: Modelos y objetos de valor de negocio puros (`GeoPoint`, `SiteEntity`, `LinkEndpoints`, `RFSimulationInput`, `TopologyKind`).
- `interfaces`: Contratos e interfaces abstractas (`ReportStrategy`, `ElevationProviderPort`, `CanopyProviderPort`, `EquipmentRepositoryPort`).
- `rf_math`: Fórmulas matemáticas y físicas puras de geodesia y propagación RF (FSPL, Fresnel, ITU-R P.530-17).
"""

from app.domain.constants import (
    DEFAULT_K_FACTOR,
    DEFAULT_MCS_PROFILE,
    DEFAULT_RECEIVER_NOISE_FIGURE_DB,
    EARTH_RADIUS_KM,
    ETH_CANOPY_ASSET,
    EXTENDED_MCS_PROFILE_4096QAM,
    FRESNEL_CLEARANCE_FACTOR,
    FRESNEL_CLEARANCE_RATIO,
    GEDI_MONTHLY_ASSET,
    SPEED_OF_LIGHT_MPS,
    THERMAL_NOISE_DENSITY_DBM_HZ,
)
from app.domain.entities import (
    GeoPoint,
    LinkEndpoints,
    RFSimulationInput,
    SiteEntity,
    TopologyKind,
)
from app.domain.interfaces import (
    CanopyProviderPort,
    ElevationProviderPort,
    EquipmentRepositoryPort,
    ReportStrategy,
)
from app.domain.rf_math import (
    build_mcs_curve,
    calculate_bearing,
    calculate_eirp_and_rx,
    calculate_itu_p530_multipath,
    calculate_profile_geometry,
    calculate_thermal_noise_floor,
    classify_rx_level_viability,
    default_rx_sensitivity_for_bw,
    earth_curvature_bulge,
    evaluate_rf_budget,
    extract_entry_thresholds,
    free_space_path_loss,
    fresnel_zone_radius,
    geodesic_distance,
    geodesic_wgs84_direct,
    geodesic_wgs84_inverse,
    haversine_distance,
    normalize_rx_sensitivity_map,
    resolve_antenna_altitudes_amsl,
    resolve_rx_sensitivity_details,
)

__all__ = [
    "CanopyProviderPort",
    "DEFAULT_K_FACTOR",
    "DEFAULT_MCS_PROFILE",
    "DEFAULT_RECEIVER_NOISE_FIGURE_DB",
    "EARTH_RADIUS_KM",
    "ETH_CANOPY_ASSET",
    "EXTENDED_MCS_PROFILE_4096QAM",
    "ElevationProviderPort",
    "EquipmentRepositoryPort",
    "FRESNEL_CLEARANCE_FACTOR",
    "FRESNEL_CLEARANCE_RATIO",
    "GEDI_MONTHLY_ASSET",
    "GeoPoint",
    "LinkEndpoints",
    "RFSimulationInput",
    "ReportStrategy",
    "SPEED_OF_LIGHT_MPS",
    "SiteEntity",
    "THERMAL_NOISE_DENSITY_DBM_HZ",
    "TopologyKind",
    "build_mcs_curve",
    "calculate_bearing",
    "calculate_eirp_and_rx",
    "calculate_itu_p530_multipath",
    "calculate_profile_geometry",
    "calculate_thermal_noise_floor",
    "classify_rx_level_viability",
    "default_rx_sensitivity_for_bw",
    "earth_curvature_bulge",
    "evaluate_rf_budget",
    "extract_entry_thresholds",
    "free_space_path_loss",
    "fresnel_zone_radius",
    "geodesic_distance",
    "geodesic_wgs84_direct",
    "geodesic_wgs84_inverse",
    "haversine_distance",
    "normalize_rx_sensitivity_map",
    "resolve_antenna_altitudes_amsl",
    "resolve_rx_sensitivity_details",
]
