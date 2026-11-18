"""Propagación geométrica, zonas de Fresnel, FSPL (ITU-R P.525) y perfil topográfico."""

import math
from typing import Dict, List
import numpy as np

from app.domain.constants import (
    DEFAULT_K_FACTOR,
    DEFAULT_RECEIVER_NOISE_FIGURE_DB,
    EARTH_RADIUS_KM,
    FRESNEL_CLEARANCE_FACTOR,
    FSPL_CONSTANT_DB,
    THERMAL_NOISE_DENSITY_DBM_HZ,
)


def earth_curvature_bulge(
    d1_km: float,
    d2_km: float,
    k_factor: float = DEFAULT_K_FACTOR,
) -> float:
    """Calcula el abombamiento (flecha) de la curvatura terrestre en metros."""
    if d1_km <= 0.0 or d2_km <= 0.0:
        return 0.0
    r_eff_km = EARTH_RADIUS_KM * max(k_factor, 0.1)
    return float((d1_km * d2_km) / (2.0 * r_eff_km) * 1000.0)


def fresnel_zone_radius(
    d1_km: float,
    d2_km: float,
    freq_ghz: float,
    n: int = 1,
) -> float:
    """Calcula el radio de la n-ésima zona de Fresnel en metros."""
    total_d = d1_km + d2_km
    if d1_km <= 0.0 or d2_km <= 0.0 or total_d <= 0.0 or freq_ghz <= 0.0:
        return 0.0
    return 17.32 * math.sqrt((n * d1_km * d2_km) / (freq_ghz * total_d))


def free_space_path_loss(distance_km: float, freq_ghz: float) -> float:
    """Calcula las pérdidas de espacio libre (FSPL) en dB conforme a ITU-R P.525."""
    if distance_km <= 0.0 or freq_ghz <= 0.0:
        return 0.0
    fspl = FSPL_CONSTANT_DB + 20.0 * math.log10(distance_km) + 20.0 * math.log10(freq_ghz)
    return round(fspl, 2)


def calculate_thermal_noise_floor(
    channel_width_mhz: float,
    noise_figure_db: float = DEFAULT_RECEIVER_NOISE_FIGURE_DB,
) -> float:
    """Calcula el Ruido de Piso Térmico en dBm: `N = -174 + 10*log10(BW_Hz) + NF`."""
    bw_hz = max(1.0, float(channel_width_mhz) * 1_000_000.0)
    nf_db = max(0.0, float(noise_figure_db))
    return round(THERMAL_NOISE_DENSITY_DBM_HZ + 10.0 * math.log10(bw_hz) + nf_db, 2)


def calculate_profile_geometry(
    elevations: List[float],
    distances_km: List[float],
    height_a_m: float,
    height_b_m: float,
    freq_ghz: float,
    k_factor: float = DEFAULT_K_FACTOR,
    k_worst: float = 0.667,
) -> Dict[str, np.ndarray]:
    """Calcula de forma vectorizada la geometría completa del perfil topográfico (estilo LINKPlanner)."""
    x = np.array(distances_km, dtype=float)
    elev = np.array(elevations, dtype=float)
    total_d = float(x[-1]) if len(x) > 0 else 0.0

    if total_d <= 0.0 or len(x) < 2:
        zeros = np.zeros_like(x)
        return {
            "bulge_m": zeros,
            "bulge_worst_m": zeros,
            "terrain_curved_m": elev,
            "terrain_worst_m": elev,
            "los_m": elev,
            "los_worst_m": elev,
            "fresnel_1_m": zeros,
            "fresnel_60_m": zeros,
            "fresnel_upper_m": elev,
            "fresnel_lower_m": elev,
            "clearance_terrain_m": zeros,
        }

    d1 = x
    d2 = np.maximum(total_d - x, 0.0)
    k_eff = max(k_factor, 0.1)
    k_w = max(min(k_factor, k_worst), 0.1)

    bulge_m = (d1 * d2) / (2.0 * EARTH_RADIUS_KM * k_eff) * 1000.0
    bulge_worst_m = (d1 * d2) / (2.0 * EARTH_RADIUS_KM * k_w) * 1000.0

    terrain_curved_m = elev + bulge_m
    terrain_worst_m = elev + bulge_worst_m

    alt_a = float(elev[0]) + float(height_a_m)
    alt_b = float(elev[-1]) + float(height_b_m)

    los_m = alt_a + (alt_b - alt_a) * (x / total_d)
    los_worst_m = terrain_worst_m

    fresnel_1_m = 17.32 * np.sqrt((d1 * d2) / (max(freq_ghz, 0.01) * total_d))
    fresnel_60_m = FRESNEL_CLEARANCE_FACTOR * fresnel_1_m
    fresnel_upper_m = los_m + fresnel_60_m
    fresnel_lower_m = los_m - fresnel_60_m
    clearance_terrain_m = fresnel_lower_m - terrain_curved_m

    return {
        "bulge_m": bulge_m,
        "bulge_worst_m": bulge_worst_m,
        "terrain_curved_m": terrain_curved_m,
        "terrain_worst_m": terrain_worst_m,
        "los_m": los_m,
        "los_worst_m": los_worst_m,
        "fresnel_1_m": fresnel_1_m,
        "fresnel_60_m": fresnel_60_m,
        "fresnel_upper_m": fresnel_upper_m,
        "fresnel_lower_m": fresnel_lower_m,
        "clearance_terrain_m": clearance_terrain_m,
    }
