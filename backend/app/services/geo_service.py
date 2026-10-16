"""Servicio de Cálculos Geodésicos, Curvatura Terrestre y Radiofrecuencia (RF).

Contiene la física fundamental para el dimensionamiento de radioenlaces PTP:
distancias ortodrómicas, azimuts directos e inversos, abombamiento terrestre,
zonas de Fresnel y pérdidas en espacio libre (FSPL).
"""

import math
from typing import List, Tuple
import numpy as np
from app.core.constants import DEFAULT_K_FACTOR, EARTH_RADIUS_KM


def haversine_distance(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calcula la distancia geodésica del gran círculo entre dos coordenadas en kilómetros.

    Utiliza la formulación trigonométrica de Haversine con el radio medio de la Tierra.

    Args:
        lat1: Latitud del punto 1 en grados decimales (-90 a 90).
        lon1: Longitud del punto 1 en grados decimales (-180 a 180).
        lat2: Latitud del punto 2 en grados decimales (-90 a 90).
        lon2: Longitud del punto 2 en grados decimales (-180 a 180).

    Returns:
        float: Distancia calculada en kilómetros.
    """
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2.0) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2.0) ** 2
    c = 2.0 * math.asin(math.sqrt(max(0.0, min(1.0, a))))
    return EARTH_RADIUS_KM * c


def calculate_bearing(lat1: float, lon1: float, lat2: float, lon2: float) -> Tuple[float, float]:
    """Calcula el azimut inicial de A hacia B y el azimut inverso de B hacia A en grados (0° a 360°).

    Args:
        lat1: Latitud del Sitio A.
        lon1: Longitud del Sitio A.
        lat2: Latitud del Sitio B.
        lon2: Longitud del Sitio B.

    Returns:
        Tuple[float, float]: (azimut_a_b, azimut_b_a) en grados decimales normalizados [0, 360).
    """
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dl_ab = math.radians(lon2 - lon1)

    # Azimut A -> B
    y_ab = math.sin(dl_ab) * math.cos(p2)
    x_ab = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl_ab)
    bearing_ab = (math.degrees(math.atan2(y_ab, x_ab)) + 360.0) % 360.0

    # Azimut inverso B -> A
    dl_ba = math.radians(lon1 - lon2)
    y_ba = math.sin(dl_ba) * math.cos(p1)
    x_ba = math.cos(p2) * math.sin(p1) - math.sin(p2) * math.cos(p1) * math.cos(dl_ba)
    bearing_ba = (math.degrees(math.atan2(y_ba, x_ba)) + 360.0) % 360.0

    return round(bearing_ab, 2), round(bearing_ba, 2)


def earth_curvature_bulge(d1_km: float, d2_km: float, k_factor: float = DEFAULT_K_FACTOR) -> float:
    """Calcula la altura de abombamiento aparente del terreno debida a la curvatura de la Tierra.

    Fórmula: h (m) = (d1 * d2) / (2 * R_eff) * 1000, con R_eff = R_tierra * k.

    Args:
        d1_km: Distancia desde el transmisor (Sitio A) en km.
        d2_km: Distancia hacia el receptor (Sitio B) en km.
        k_factor: Factor de refracción atmosférica (1.333 = 4/3 atmósfera estándar).

    Returns:
        float: Elevación del abombamiento en metros.
    """
    k = max(k_factor, 0.1)
    r_eff = EARTH_RADIUS_KM * k
    return (d1_km * d2_km) / (2.0 * r_eff) * 1000.0


def fresnel_zone_radius(d1_km: float, d2_km: float, freq_ghz: float, n: int = 1) -> float:
    """Calcula el radio de la enésima zona de Fresnel (por defecto n=1, primera zona F1) en metros.

    Fórmula: r_n = 17.32 * sqrt((n * d1 * d2) / (f_GHz * d_total)).

    Args:
        d1_km: Distancia desde el Sitio A en km.
        d2_km: Distancia hacia el Sitio B en km.
        freq_ghz: Frecuencia de la portadora en GHz (ej. 5.8).
        n: Orden de la zona de Fresnel (default 1).

    Returns:
        float: Radio de Fresnel en metros.
    """
    d_total = d1_km + d2_km
    if d_total <= 0.0 or freq_ghz <= 0.0 or d1_km <= 0.0 or d2_km <= 0.0:
        return 0.0
    return 17.32 * math.sqrt((n * d1_km * d2_km) / (freq_ghz * d_total))


def free_space_path_loss(distance_km: float, freq_ghz: float) -> float:
    """Calcula la atenuación de propagación en espacio libre (FSPL) en dB.

    Fórmula estándar UIT-R: FSPL (dB) = 92.45 + 20*log10(d_km) + 20*log10(f_GHz).

    Args:
        distance_km: Distancia entre antenas en kilómetros.
        freq_ghz: Frecuencia de operación en GHz.

    Returns:
        float: Pérdida en dB redondeada a 2 decimales.
    """
    d = max(distance_km, 0.001)
    f = max(freq_ghz, 0.1)
    fspl = 92.45 + 20.0 * math.log10(d) + 20.0 * math.log10(f)
    return round(fspl, 2)


def calculate_profile_geometry(
    elevations: List[float],
    distances_km: List[float],
    height_a_m: float,
    height_b_m: float,
    freq_ghz: float,
    k_factor: float = DEFAULT_K_FACTOR,
) -> dict:
    """Calcula la geometría del perfil: Línea de Vista (LOS), Zonas de Fresnel y despejes.

    Args:
        elevations: Elevación del terreno en metros para cada muestra.
        distances_km: Distancia acumulada desde el Sitio A en km.
        height_a_m: Altura de la antena A sobre el terreno en metros.
        height_b_m: Altura de la antena B sobre el terreno en metros.
        freq_ghz: Frecuencia en GHz.
        k_factor: Factor refractivo atmosférico K.

    Returns:
        dict: Diccionario con arrays de los cálculos de LOS, curvatura, Fresnel y márgenes.
    """
    elev_arr = np.array(elevations, dtype=float)
    x_arr = np.array(distances_km, dtype=float)
    total_dist = float(x_arr[-1]) if len(x_arr) > 0 else 0.0

    endpoint_a = elev_arr[0] + height_a_m
    endpoint_b = elev_arr[-1] + height_b_m

    # Línea de vista recta geométrica
    los_straight = np.linspace(endpoint_a, endpoint_b, len(elev_arr))

    # Curvatura terrestre y peor caso (k crítico ≈ 0.667)
    d1 = x_arr
    d2 = np.maximum(total_dist - x_arr, 0.0)

    bulge_k = (d1 * d2) / (2.0 * EARTH_RADIUS_KM * max(k_factor, 0.1)) * 1000.0
    bulge_worst = (d1 * d2) / (2.0 * EARTH_RADIUS_KM * min(max(k_factor, 0.1), 0.667)) * 1000.0

    los_effective = los_straight - bulge_k
    los_worst = los_straight - bulge_worst

    # Radios de Fresnel (F1 y 60% F1)
    with np.errstate(divide="ignore", invalid="ignore"):
        d_tot = max(total_dist, 1e-6)
        f1_radii = 17.32 * np.sqrt(np.maximum(d1 * d2, 0.0) / (max(freq_ghz, 0.1) * d_tot))
        f1_radii = np.nan_to_num(f1_radii, nan=0.0)

    fresnel_60 = 0.60 * f1_radii
    fresnel_upper = los_effective + fresnel_60
    fresnel_lower = los_effective - fresnel_60
    clearance_terrain = los_worst - elev_arr

    return {
        "los_m": los_effective.tolist(),
        "los_worst_m": los_worst.tolist(),
        "f1_radius_m": f1_radii.tolist(),
        "fresnel_60_m": fresnel_60.tolist(),
        "fresnel_upper_m": fresnel_upper.tolist(),
        "fresnel_lower_m": fresnel_lower.tolist(),
        "clearance_terrain_m": clearance_terrain.tolist(),
    }
