"""Geodesia elipsoidal WGS-84 (fórmulas directa e inversa de Vincenty, rumbo y distancia)."""

import math
from typing import Tuple

from app.domain.constants import EARTH_RADIUS_KM, WGS84_A_M, WGS84_B_M, WGS84_F

_WGS84_U_SQ_RATIO = (WGS84_A_M * WGS84_A_M - WGS84_B_M * WGS84_B_M) / (WGS84_B_M * WGS84_B_M)
_WGS84_ONE_MINUS_F = 1.0 - WGS84_F


def _vincenty_delta_sigma(
    b_coef: float,
    sin_sigma: float,
    cos_sigma: float,
    cos_2sigma_m: float,
) -> float:
    """Calcula el término de corrección angular Δσ de Vincenty."""
    return (
        b_coef
        * sin_sigma
        * (
            cos_2sigma_m
            + (b_coef / 4.0)
            * (
                cos_sigma * (-1.0 + 2.0 * cos_2sigma_m * cos_2sigma_m)
                - (b_coef / 6.0)
                * cos_2sigma_m
                * (-3.0 + 4.0 * sin_sigma * sin_sigma)
                * (-3.0 + 4.0 * cos_2sigma_m * cos_2sigma_m)
            )
        )
    )


def _spherical_inverse_fallback(
    phi1: float,
    phi2: float,
    l_diff: float,
) -> Tuple[float, float, float]:
    """Contingencia esférica cuando Vincenty no converge en puntos antipodales."""
    d_lat = phi2 - phi1
    a_sph = (
        math.sin(d_lat / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(l_diff / 2.0) ** 2
    )
    dist_km = EARTH_RADIUS_KM * 2.0 * math.atan2(math.sqrt(a_sph), math.sqrt(max(0.0, 1.0 - a_sph)))
    y_f = math.sin(l_diff) * math.cos(phi2)
    x_f = math.cos(phi1) * math.sin(phi2) - math.sin(phi1) * math.cos(phi2) * math.cos(l_diff)
    az_ab = (math.degrees(math.atan2(y_f, x_f)) + 360.0) % 360.0
    az_ba = (az_ab + 180.0) % 360.0
    return dist_km, az_ab, az_ba


def geodesic_wgs84_inverse(
    lat_a: float,
    lon_a: float,
    lat_b: float,
    lon_b: float,
) -> Tuple[float, float, float]:
    """Resuelve el problema geodésico inverso sobre WGS-84: `(distancia_km, azimut_ab_deg, azimut_ba_deg)`."""
    if math.isclose(lat_a, lat_b, abs_tol=1e-12) and math.isclose(lon_a, lon_b, abs_tol=1e-12):
        return 0.0, 0.0, 0.0

    phi1 = math.radians(lat_a)
    phi2 = math.radians(lat_b)
    l_diff = math.radians(lon_b - lon_a)

    u1 = math.atan(_WGS84_ONE_MINUS_F * math.tan(phi1))
    u2 = math.atan(_WGS84_ONE_MINUS_F * math.tan(phi2))
    sin_u1, cos_u1 = math.sin(u1), math.cos(u1)
    sin_u2, cos_u2 = math.sin(u2), math.cos(u2)
    sin_u1_sin_u2 = sin_u1 * sin_u2
    cos_u1_cos_u2 = cos_u1 * cos_u2
    cos_u1_sin_u2 = cos_u1 * sin_u2
    sin_u1_cos_u2 = sin_u1 * cos_u2
    two_sin_u1_sin_u2 = 2.0 * sin_u1_sin_u2

    lam = l_diff
    sin_sigma = cos_sigma = sigma = cos_sq_alpha = cos_2sigma_m = sin_lam = cos_lam = 0.0

    for _ in range(200):
        sin_lam = math.sin(lam)
        cos_lam = math.cos(lam)
        sin_sigma = math.hypot(cos_u2 * sin_lam, cos_u1_sin_u2 - sin_u1_cos_u2 * cos_lam)
        if sin_sigma == 0.0:
            return 0.0, 0.0, 0.0

        cos_sigma = sin_u1_sin_u2 + cos_u1_cos_u2 * cos_lam
        sigma = math.atan2(sin_sigma, cos_sigma)
        sin_alpha = (cos_u1_cos_u2 * sin_lam) / sin_sigma
        cos_sq_alpha = 1.0 - sin_alpha * sin_alpha
        cos_2sigma_m = cos_sigma - (two_sin_u1_sin_u2 / cos_sq_alpha) if cos_sq_alpha != 0.0 else 0.0

        c_corr = (WGS84_F / 16.0) * cos_sq_alpha * (4.0 + WGS84_F * (4.0 - 3.0 * cos_sq_alpha))
        lam_prev = lam
        lam = l_diff + (1.0 - c_corr) * WGS84_F * sin_alpha * (
            sigma
            + c_corr
            * sin_sigma
            * (cos_2sigma_m + c_corr * cos_sigma * (-1.0 + 2.0 * cos_2sigma_m * cos_2sigma_m))
        )
        if abs(lam - lam_prev) <= 1e-12:
            break
    else:
        return _spherical_inverse_fallback(phi1, phi2, l_diff)

    u_sq = cos_sq_alpha * _WGS84_U_SQ_RATIO
    a_coef = 1.0 + (u_sq / 16384.0) * (4096.0 + u_sq * (-768.0 + u_sq * (320.0 - 175.0 * u_sq)))
    b_coef = (u_sq / 1024.0) * (256.0 + u_sq * (-128.0 + u_sq * (74.0 - 47.0 * u_sq)))
    delta_sigma = _vincenty_delta_sigma(b_coef, sin_sigma, cos_sigma, cos_2sigma_m)

    distance_km = (WGS84_B_M * a_coef * (sigma - delta_sigma)) / 1000.0
    alpha1 = math.atan2(cos_u2 * sin_lam, cos_u1_sin_u2 - sin_u1_cos_u2 * cos_lam)
    azimut_ab = (math.degrees(alpha1) + 360.0) % 360.0
    alpha2_reverse = math.atan2(-cos_u1 * sin_lam, sin_u1_cos_u2 - cos_u1_sin_u2 * cos_lam)
    azimut_ba = (math.degrees(alpha2_reverse) + 360.0) % 360.0

    return float(distance_km), round(azimut_ab, 2), round(azimut_ba, 2)


def geodesic_wgs84_direct(
    lat_base: float,
    lon_base: float,
    azimuth_deg: float,
    distance_km: float,
) -> Tuple[float, float]:
    """Proyecta `(lat_base, lon_base)` a lo largo de `azimuth_deg` y `distance_km` sobre WGS-84."""
    if distance_km <= 1e-9:
        return round(float(lat_base), 6), round(float(lon_base), 6)

    phi1 = math.radians(lat_base)
    lam1 = math.radians(lon_base)
    alpha1 = math.radians(azimuth_deg % 360.0)
    s_m = float(distance_km) * 1000.0

    sin_alpha1, cos_alpha1 = math.sin(alpha1), math.cos(alpha1)
    tan_u1 = _WGS84_ONE_MINUS_F * math.tan(phi1)
    cos_u1 = 1.0 / math.sqrt(1.0 + tan_u1 * tan_u1)
    sin_u1 = tan_u1 * cos_u1

    sigma1 = math.atan2(tan_u1, cos_alpha1)
    two_sigma1 = 2.0 * sigma1
    sin_alpha = cos_u1 * sin_alpha1
    cos_sq_alpha = 1.0 - sin_alpha * sin_alpha

    u_sq = cos_sq_alpha * _WGS84_U_SQ_RATIO
    a_coef = 1.0 + (u_sq / 16384.0) * (4096.0 + u_sq * (-768.0 + u_sq * (320.0 - 175.0 * u_sq)))
    b_coef = (u_sq / 1024.0) * (256.0 + u_sq * (-128.0 + u_sq * (74.0 - 47.0 * u_sq)))

    base_sigma = s_m / (WGS84_B_M * a_coef)
    sigma = base_sigma
    sin_sigma = 0.0
    cos_sigma = 1.0
    cos_2sigma_m = 1.0

    for _ in range(200):
        cos_2sigma_m = math.cos(two_sigma1 + sigma)
        sin_sigma = math.sin(sigma)
        cos_sigma = math.cos(sigma)
        delta_sigma = _vincenty_delta_sigma(b_coef, sin_sigma, cos_sigma, cos_2sigma_m)
        sigma_prev = sigma
        sigma = base_sigma + delta_sigma
        if abs(sigma - sigma_prev) <= 1e-12:
            break

    tmp = sin_u1 * sin_sigma - cos_u1 * cos_sigma * cos_alpha1
    phi2 = math.atan2(
        sin_u1 * cos_sigma + cos_u1 * sin_sigma * cos_alpha1,
        (1.0 - WGS84_F) * math.hypot(sin_alpha, tmp),
    )
    lam = math.atan2(
        sin_sigma * sin_alpha1,
        cos_u1 * cos_sigma - sin_u1 * sin_sigma * cos_alpha1,
    )
    c_corr = (WGS84_F / 16.0) * cos_sq_alpha * (4.0 + WGS84_F * (4.0 - 3.0 * cos_sq_alpha))
    l_diff = lam - (1.0 - c_corr) * WGS84_F * sin_alpha * (
        sigma
        + c_corr
        * sin_sigma
        * (cos_2sigma_m + c_corr * cos_sigma * (-1.0 + 2.0 * cos_2sigma_m * cos_2sigma_m))
    )

    lon2_deg = (math.degrees(lam1 + l_diff) + 540.0) % 360.0 - 180.0
    lat2_deg = math.degrees(phi2)
    return round(float(lat2_deg), 6), round(float(lon2_deg), 6)


def geodesic_distance(lat_a: float, lon_a: float, lat_b: float, lon_b: float) -> float:
    """Calcula la distancia geodésica elipsoidal WGS-84 entre dos coordenadas en kilómetros (km)."""
    dist_km, _, _ = geodesic_wgs84_inverse(lat_a, lon_a, lat_b, lon_b)
    return dist_km


def haversine_distance(lat_a: float, lon_a: float, lat_b: float, lon_b: float) -> float:
    """Alias de compatibilidad que ejecuta la solución geodésica WGS-84 en kilómetros (km)."""
    return geodesic_distance(lat_a, lon_a, lat_b, lon_b)


def calculate_bearing(lat_a: float, lon_a: float, lat_b: float, lon_b: float) -> Tuple[float, float]:
    """Calcula el azimut verdadero directo (A -> B) y el retro-azimut (B -> A) sobre WGS-84."""
    _, az_ab, az_ba = geodesic_wgs84_inverse(lat_a, lon_a, lat_b, lon_b)
    return az_ab, az_ba
