"""Servicio de Cálculos Geodésicos, Curvatura Terrestre y Radiofrecuencia (RF).

Contiene la física fundamental para el dimensionamiento de radioenlaces PTP:
distancias ortodrómicas, azimuts directos e inversos, abombamiento terrestre,
zonas de Fresnel y pérdidas en espacio libre (FSPL).
"""

import math
from typing import List, Tuple
import numpy as np
from app.core.constants import DEFAULT_K_FACTOR, EARTH_RADIUS_KM

# Parámetros oficiales del elipsoide de referencia WGS-84 (ITU-R / NGA)
WGS84_A_M: float = 6378137.0
WGS84_F: float = 1.0 / 298.257223563
WGS84_B_M: float = (1.0 - WGS84_F) * WGS84_A_M


def _spherical_haversine_and_bearing(
    lat1: float, lon1: float, lat2: float, lon2: float
) -> Tuple[float, float, float]:
    """Respaldo esférico (Haversine) para puntos antipodales o degenerados."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2.0) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2.0) ** 2
    c = 2.0 * math.asin(math.sqrt(max(0.0, min(1.0, a))))
    dist_km = EARTH_RADIUS_KM * c

    y_ab = math.sin(dl) * math.cos(p2)
    x_ab = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    az_ab = (math.degrees(math.atan2(y_ab, x_ab)) + 360.0) % 360.0

    dl_ba = -dl
    y_ba = math.sin(dl_ba) * math.cos(p1)
    x_ba = math.cos(p2) * math.sin(p1) - math.sin(p2) * math.cos(p1) * math.cos(dl_ba)
    az_ba = (math.degrees(math.atan2(y_ba, x_ba)) + 360.0) % 360.0
    return dist_km, az_ab, az_ba


def geodesic_wgs84_inverse(
    lat1: float, lon1: float, lat2: float, lon2: float
) -> Tuple[float, float, float]:
    """Resuelve el problema geodésico inverso sobre el elipsoide WGS-84 (método de Vincenty).

    Calcula con precisión milimétrica la distancia geodésica elipsoidal y los azimuts
    geodésicos directo (A -> B) e inverso (B -> A), idéntico a Cambium LINKPlanner.

    Args:
        lat1: Latitud del Sitio A en grados decimales.
        lon1: Longitud del Sitio A en grados decimales.
        lat2: Latitud del Sitio B en grados decimales.
        lon2: Longitud del Sitio B en grados decimales.

    Returns:
        Tuple[float, float, float]: (distancia_km, azimut_ab_deg, azimut_ba_deg).
    """
    if abs(lat1 - lat2) < 1e-12 and abs(lon1 - lon2) < 1e-12:
        return 0.0, 0.0, 0.0

    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    L = math.radians(lon2 - lon1)

    U1 = math.atan((1.0 - WGS84_F) * math.tan(phi1))
    U2 = math.atan((1.0 - WGS84_F) * math.tan(phi2))
    sinU1, cosU1 = math.sin(U1), math.cos(U1)
    sinU2, cosU2 = math.sin(U2), math.cos(U2)

    lam = L
    sin_sigma = 0.0
    cos_sigma = 0.0
    sigma = 0.0
    cos2_alpha = 0.0
    cos_2sigma_m = 0.0

    for _ in range(200):
        sin_lam = math.sin(lam)
        cos_lam = math.cos(lam)
        t1 = cosU2 * sin_lam
        t2 = cosU1 * sinU2 - sinU1 * cosU2 * cos_lam
        sin_sigma = math.sqrt(t1 * t1 + t2 * t2)
        if sin_sigma == 0.0:
            return 0.0, 0.0, 0.0

        cos_sigma = sinU1 * sinU2 + cosU1 * cosU2 * cos_lam
        sigma = math.atan2(sin_sigma, cos_sigma)
        sin_alpha = (cosU1 * cosU2 * sin_lam) / sin_sigma
        cos2_alpha = 1.0 - sin_alpha * sin_alpha

        if abs(cos2_alpha) > 1e-12:
            cos_2sigma_m = cos_sigma - (2.0 * sinU1 * sinU2) / cos2_alpha
        else:
            cos_2sigma_m = 0.0

        C = (WGS84_F / 16.0) * cos2_alpha * (4.0 + WGS84_F * (4.0 - 3.0 * cos2_alpha))
        lam_prev = lam
        lam = L + (1.0 - C) * WGS84_F * sin_alpha * (
            sigma
            + C * sin_sigma * (cos_2sigma_m + C * cos_sigma * (-1.0 + 2.0 * (cos_2sigma_m ** 2)))
        )
        if abs(lam - lam_prev) <= 1e-13:
            break
    else:
        return _spherical_haversine_and_bearing(lat1, lon1, lat2, lon2)

    u_sq = cos2_alpha * (WGS84_A_M * WGS84_A_M - WGS84_B_M * WGS84_B_M) / (WGS84_B_M * WGS84_B_M)
    A = 1.0 + (u_sq / 16384.0) * (4096.0 + u_sq * (-768.0 + u_sq * (320.0 - 175.0 * u_sq)))
    B = (u_sq / 1024.0) * (256.0 + u_sq * (-128.0 + u_sq * (74.0 - 47.0 * u_sq)))
    delta_sigma = (
        B
        * sin_sigma
        * (
            cos_2sigma_m
            + (B / 4.0)
            * (
                cos_sigma * (-1.0 + 2.0 * (cos_2sigma_m ** 2))
                - (B / 6.0)
                * cos_2sigma_m
                * (-3.0 + 4.0 * (sin_sigma ** 2))
                * (-3.0 + 4.0 * (cos_2sigma_m ** 2))
            )
        )
    )
    distance_m = WGS84_B_M * A * (sigma - delta_sigma)
    distance_km = distance_m / 1000.0

    sin_lam = math.sin(lam)
    cos_lam = math.cos(lam)
    az_ab_rad = math.atan2(cosU2 * sin_lam, cosU1 * sinU2 - sinU1 * cosU2 * cos_lam)
    # Azimut inverso de B hacia A (opuesto de la tangente de llegada en B)
    az_ba_rad = math.atan2(-cosU1 * sin_lam, sinU1 * cosU2 - cosU1 * sinU2 * cos_lam)

    az_ab = (math.degrees(az_ab_rad) + 360.0) % 360.0
    az_ba = (math.degrees(az_ba_rad) + 360.0) % 360.0

    return distance_km, az_ab, az_ba


def geodesic_wgs84_direct(
    lat1: float, lon1: float, azimuth_deg: float, dist_km: float
) -> Tuple[float, float]:
    """Resuelve el problema geodésico directo sobre el elipsoide WGS-84 (método de Vincenty).

    Calcula las coordenadas geográficas de destino (latitud, longitud) a partir de un punto
    inicial, un azimut de salida y una distancia ortodrómica en kilómetros.

    Args:
        lat1: Latitud inicial en grados decimales.
        lon1: Longitud inicial en grados decimales.
        azimuth_deg: Azimut de proyección en grados decimales [0, 360).
        dist_km: Distancia geodésica a recorrer en kilómetros.

    Returns:
        Tuple[float, float]: (lat2, lon2) en grados decimales.
    """
    if dist_km <= 0.0:
        return lat1, lon1

    s = dist_km * 1000.0  # metros
    alpha1 = math.radians(azimuth_deg % 360.0)
    phi1 = math.radians(lat1)
    L1 = math.radians(lon1)

    sin_alpha1 = math.sin(alpha1)
    cos_alpha1 = math.cos(alpha1)

    tanU1 = (1.0 - WGS84_F) * math.tan(phi1)
    cosU1 = 1.0 / math.sqrt(1.0 + tanU1 * tanU1)
    sinU1 = tanU1 * cosU1

    sigma1 = math.atan2(tanU1, cos_alpha1)
    sin_alpha = cosU1 * sin_alpha1
    cos2_alpha = 1.0 - sin_alpha * sin_alpha

    u_sq = cos2_alpha * (WGS84_A_M * WGS84_A_M - WGS84_B_M * WGS84_B_M) / (WGS84_B_M * WGS84_B_M)
    A = 1.0 + (u_sq / 16384.0) * (4096.0 + u_sq * (-768.0 + u_sq * (320.0 - 175.0 * u_sq)))
    B = (u_sq / 1024.0) * (256.0 + u_sq * (-128.0 + u_sq * (74.0 - 47.0 * u_sq)))

    sigma = s / (WGS84_B_M * A)
    for _ in range(200):
        two_sigma_m = 2.0 * sigma1 + sigma
        cos_2sigma_m = math.cos(two_sigma_m)
        sin_sigma = math.sin(sigma)
        cos_sigma = math.cos(sigma)

        delta_sigma = (
            B
            * sin_sigma
            * (
                cos_2sigma_m
                + (B / 4.0)
                * (
                    cos_sigma * (-1.0 + 2.0 * (cos_2sigma_m ** 2))
                    - (B / 6.0)
                    * cos_2sigma_m
                    * (-3.0 + 4.0 * (sin_sigma ** 2))
                    * (-3.0 + 4.0 * (cos_2sigma_m ** 2))
                )
            )
        )
        sigma_prev = sigma
        sigma = s / (WGS84_B_M * A) + delta_sigma
        if abs(sigma - sigma_prev) <= 1e-12:
            break

    tmp = sinU1 * sin_sigma - cosU1 * cos_sigma * cos_alpha1
    phi2 = math.atan2(
        sinU1 * cos_sigma + cosU1 * sin_sigma * cos_alpha1,
        (1.0 - WGS84_F) * math.sqrt(sin_alpha * sin_alpha + tmp * tmp),
    )

    lam = math.atan2(
        sin_sigma * sin_alpha1,
        cosU1 * cos_sigma - sinU1 * sin_sigma * cos_alpha1,
    )
    C = (WGS84_F / 16.0) * cos2_alpha * (4.0 + WGS84_F * (4.0 - 3.0 * cos2_alpha))
    L = lam - (1.0 - C) * WGS84_F * sin_alpha * (
        sigma + C * sin_sigma * (cos_2sigma_m + C * cos_sigma * (-1.0 + 2.0 * (cos_2sigma_m ** 2)))
    )

    lon2 = L1 + L
    lon2_deg = (math.degrees(lon2) + 540.0) % 360.0 - 180.0
    lat2_deg = math.degrees(phi2)

    return lat2_deg, lon2_deg


def geodesic_distance(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calcula la distancia geodésica sobre el elipsoide WGS-84 en kilómetros."""
    dist_km, _, _ = geodesic_wgs84_inverse(lat1, lon1, lat2, lon2)
    return dist_km


def haversine_distance(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calcula la distancia geodésica entre dos coordenadas en kilómetros sobre el elipsoide WGS-84.

    Mantiene el nombre `haversine_distance` por compatibilidad con el resto de módulos,
    pero utiliza la solución elipsoidal WGS-84 de Vincenty (a=6378137.0 m, f=1/298.257223563).

    Args:
        lat1: Latitud del punto 1 en grados decimales (-90 a 90).
        lon1: Longitud del punto 1 en grados decimales (-180 a 180).
        lat2: Latitud del punto 2 en grados decimales (-90 a 90).
        lon2: Longitud del punto 2 en grados decimales (-180 a 180).

    Returns:
        float: Distancia geodésica calculada en kilómetros.
    """
    dist_km, _, _ = geodesic_wgs84_inverse(lat1, lon1, lat2, lon2)
    return dist_km


def calculate_bearing(lat1: float, lon1: float, lat2: float, lon2: float) -> Tuple[float, float]:
    """Calcula el azimut inicial de A hacia B y el azimut inverso de B hacia A sobre WGS-84 (0° a 360°).

    Args:
        lat1: Latitud del Sitio A.
        lon1: Longitud del Sitio A.
        lat2: Latitud del Sitio B.
        lon2: Longitud del Sitio B.

    Returns:
        Tuple[float, float]: (azimut_a_b, azimut_b_a) en grados decimales normalizados [0, 360).
    """
    _, bearing_ab, bearing_ba = geodesic_wgs84_inverse(lat1, lon1, lat2, lon2)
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

    Siguiendo el estándar de Cambium LinkPlanner y UIT-R:
    - La Línea de Vista (LOS) es un haz recto directo entre la antena A y la antena B.
    - La primera zona de Fresnel (60%) se proyecta simétrica respecto al eje recto de LOS.
    - El abombamiento terrestre (curvatura) se aplica sobre el terreno y obstáculos:
      h_bulge = (d1 * d2) / (2 * R_tierra * K) * 1000  [m]
    - La curva de peor caso K (K crítico ≈ 0.667) corresponde a la cota del terreno
      abombado con K=2/3 para verificar posibles intrusiones por sub-refracción.

    Args:
        elevations: Elevación del terreno en metros para cada muestra.
        distances_km: Distancia acumulada desde el Sitio A en km.
        height_a_m: Altura de la antena A sobre el terreno en metros.
        height_b_m: Altura de la antena B sobre el terreno en metros.
        freq_ghz: Frecuencia en GHz.
        k_factor: Factor refractivo atmosférico K.

    Returns:
        dict: Diccionario con arrays de los cálculos de LOS recta, Fresnel y cotas de terreno.
    """
    elev_arr = np.array(elevations, dtype=float)
    x_arr = np.array(distances_km, dtype=float)
    total_dist = float(x_arr[-1]) if len(x_arr) > 0 else 0.0

    endpoint_a = elev_arr[0] + height_a_m
    endpoint_b = elev_arr[-1] + height_b_m

    # 1. Línea de vista recta geométrica entre antenas (haz electromagnético recto)
    if total_dist > 0.0:
        los_straight = endpoint_a + (endpoint_b - endpoint_a) * (x_arr / total_dist)
    else:
        los_straight = np.full_like(x_arr, endpoint_a)

    # 2. Abombamiento terrestre por curvatura de la Tierra (h_bulge en metros)
    d1 = x_arr
    d2 = np.maximum(total_dist - x_arr, 0.0)

    k_eff = max(k_factor, 0.1)
    k_worst = min(k_eff, 0.667)

    bulge_k = (d1 * d2) / (2.0 * EARTH_RADIUS_KM * k_eff) * 1000.0
    bulge_worst = (d1 * d2) / (2.0 * EARTH_RADIUS_KM * k_worst) * 1000.0

    # Terreno abombado con curvatura terrestre K activo y K crítico
    terrain_curved = elev_arr + bulge_k
    terrain_worst = elev_arr + bulge_worst

    # 3. Radios de Fresnel (F1 y 60% F1) proyectados simétricamente alrededor del rayo recto LOS
    with np.errstate(divide="ignore", invalid="ignore"):
        d_tot = max(total_dist, 1e-6)
        f1_radii = 17.32 * np.sqrt(np.maximum(d1 * d2, 0.0) / (max(freq_ghz, 0.1) * d_tot))
        f1_radii = np.nan_to_num(f1_radii, nan=0.0)

    fresnel_60 = 0.60 * f1_radii
    fresnel_upper = los_straight + fresnel_60
    fresnel_lower = los_straight - fresnel_60

    # Holguras respecto a LOS recta y Fresnel 60% sobre el terreno abombado
    clearance_fresnel = fresnel_lower - terrain_curved
    clearance_los = los_straight - terrain_worst
    clearance_terrain = np.minimum(clearance_los, clearance_fresnel)

    return {
        "los_m": los_straight.tolist(),
        "los_worst_m": terrain_worst.tolist(),
        "f1_radius_m": f1_radii.tolist(),
        "fresnel_60_m": fresnel_60.tolist(),
        "fresnel_upper_m": fresnel_upper.tolist(),
        "fresnel_lower_m": fresnel_lower.tolist(),
        "clearance_terrain_m": clearance_terrain.tolist(),
        "bulge_m": bulge_k.tolist(),
        "terrain_curved_m": terrain_curved.tolist(),
    }
