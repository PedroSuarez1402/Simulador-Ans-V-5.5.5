"""Fachada del Motor Matemático de Geodesia (WGS-84) y Propagación RF (ITU-R P.530-17 / P.525).

Re-exporta las funciones de dominio divididas por responsabilidad en:
- `geodesy`: Geodesia elipsoidal WGS-84 (Vincenty directo/inverso, rumbo, distancia).
- `propagation`: Curvatura terrestre, zonas de Fresnel, FSPL, piso de ruido y perfil topográfico.
- `mcs_profiles`: Curvas MCS y normalización/resolución de sensibilidad RX.
- `itu_multipath`: Ganancia de antena, EIRP/RX, altitudes AMSL y multitrayecto ITU-R P.530-17.
- `link_budget`: Orquestación integral del balance de potencia (`evaluate_rf_budget`).
"""

from app.domain.constants import (
    DEFAULT_K_FACTOR,
    DEFAULT_MCS_PROFILE,
    DEFAULT_RECEIVER_NOISE_FIGURE_DB,
    EARTH_RADIUS_KM,
    EXTENDED_MCS_PROFILE_4096QAM,
    FRESNEL_CLEARANCE_FACTOR,
    FSPL_CONSTANT_DB,
    THERMAL_NOISE_DENSITY_DBM_HZ,
    WGS84_A_M,
    WGS84_B_M,
    WGS84_F,
)
from app.domain.geodesy import (
    calculate_bearing,
    geodesic_distance,
    geodesic_wgs84_direct,
    geodesic_wgs84_inverse,
    haversine_distance,
)
from app.domain.itu_multipath import (
    calculate_eirp_and_rx,
    calculate_itu_p530_multipath,
    classify_rx_level_viability,
    resolve_antenna_altitudes_amsl,
    resolve_antenna_gain_dbi,
)
from app.domain.link_budget import evaluate_rf_budget
from app.domain.mcs_profiles import (
    build_mcs_curve,
    default_rx_sensitivity_for_bw,
    extract_entry_thresholds,
    normalize_rx_sensitivity_map,
    resolve_rx_sensitivity_details,
)
from app.domain.propagation import (
    calculate_profile_geometry,
    calculate_thermal_noise_floor,
    earth_curvature_bulge,
    free_space_path_loss,
    fresnel_zone_radius,
)

__all__ = [
    "DEFAULT_K_FACTOR",
    "DEFAULT_MCS_PROFILE",
    "DEFAULT_RECEIVER_NOISE_FIGURE_DB",
    "EARTH_RADIUS_KM",
    "EXTENDED_MCS_PROFILE_4096QAM",
    "FRESNEL_CLEARANCE_FACTOR",
    "FSPL_CONSTANT_DB",
    "THERMAL_NOISE_DENSITY_DBM_HZ",
    "WGS84_A_M",
    "WGS84_B_M",
    "WGS84_F",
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
    "resolve_antenna_gain_dbi",
    "resolve_rx_sensitivity_details",
]
