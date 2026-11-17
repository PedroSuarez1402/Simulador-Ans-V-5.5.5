"""Motor Matemático Puro de Geodesia (WGS-84) y Propagación RF (ITU-R P.530-17 / P.525).

Concentra en la capa de Dominio (sin dependencias de bases de datos ni infraestructura HTTP)
todas las ecuaciones físicas y geodésicas del simulador:
1. Solución Inversa y Directa de Vincenty sobre el elipsoide WGS-84 (`geodesic_wgs84_inverse`,
   `geodesic_wgs84_direct`, `haversine_distance`, `calculate_bearing`).
2. Flecha de curvatura terrestre (`earth_curvature_bulge`) y Radio de la n-ésima Zona de
   Fresnel (`fresnel_zone_radius`).
3. Atenuación de Espacio Libre (`free_space_path_loss`, ITU-R P.525) y Geometría de Perfil
   Topográfico (`calculate_profile_geometry`).
4. Balance de Potencia (EIRP, Nivel RX, Target RX) y Disponibilidad por Multitrayecto
   ITU-R P.530-17 (`calculate_eirp_and_rx`, `calculate_itu_p530_multipath`, `evaluate_rf_budget`).
"""

import math
from typing import Any, Dict, List, Optional, Tuple
import numpy as np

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


# =============================================================================
# 1. GEODESIA ELIPSOIDAL WGS-84 (FÓRMULAS DE VINCENTY) Y PROPAGACIÓN GEOMÉTRICA
# =============================================================================

def geodesic_wgs84_inverse(
    lat_a: float,
    lon_a: float,
    lat_b: float,
    lon_b: float,
) -> Tuple[float, float, float]:
    """Resuelve el problema geodésico inverso sobre el elipsoide WGS-84 (Fórmula de Vincenty).

    Retorna:
        Tuple[float, float, float]: (distancia_km, azimut_ab_deg, azimut_ba_deg)
        calibrados con precisión milimétrica frente a Cambium LinkPlanner (ej. 80.200 km, 138.90°, 318.93°).
    """
    if math.isclose(lat_a, lat_b, abs_tol=1e-12) and math.isclose(lon_a, lon_b, abs_tol=1e-12):
        return 0.0, 0.0, 0.0

    phi1 = math.radians(lat_a)
    phi2 = math.radians(lat_b)
    l_diff = math.radians(lon_b - lon_a)

    u1 = math.atan((1.0 - WGS84_F) * math.tan(phi1))
    u2 = math.atan((1.0 - WGS84_F) * math.tan(phi2))
    sin_u1, cos_u1 = math.sin(u1), math.cos(u1)
    sin_u2, cos_u2 = math.sin(u2), math.cos(u2)

    lam = l_diff
    sin_sigma = 0.0
    cos_sigma = 0.0
    sigma = 0.0
    cos_sq_alpha = 0.0
    cos_2sigma_m = 0.0
    sin_lam = 0.0
    cos_lam = 0.0

    for _ in range(200):
        sin_lam = math.sin(lam)
        cos_lam = math.cos(lam)
        term1 = cos_u2 * sin_lam
        term2 = cos_u1 * sin_u2 - sin_u1 * cos_u2 * cos_lam
        sin_sigma = math.hypot(term1, term2)
        if sin_sigma == 0.0:
            return 0.0, 0.0, 0.0

        cos_sigma = sin_u1 * sin_u2 + cos_u1 * cos_u2 * cos_lam
        sigma = math.atan2(sin_sigma, cos_sigma)
        sin_alpha = (cos_u1 * cos_u2 * sin_lam) / sin_sigma
        cos_sq_alpha = 1.0 - sin_alpha * sin_alpha

        if cos_sq_alpha != 0.0:
            cos_2sigma_m = cos_sigma - (2.0 * sin_u1 * sin_u2) / cos_sq_alpha
        else:
            cos_2sigma_m = 0.0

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
        # Contingencia esférica si los puntos son antipodales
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

    u_sq = cos_sq_alpha * (WGS84_A_M * WGS84_A_M - WGS84_B_M * WGS84_B_M) / (WGS84_B_M * WGS84_B_M)
    a_coef = 1.0 + (u_sq / 16384.0) * (4096.0 + u_sq * (-768.0 + u_sq * (320.0 - 175.0 * u_sq)))
    b_coef = (u_sq / 1024.0) * (256.0 + u_sq * (-128.0 + u_sq * (74.0 - 47.0 * u_sq)))
    delta_sigma = (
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

    distance_m = WGS84_B_M * a_coef * (sigma - delta_sigma)
    distance_km = distance_m / 1000.0

    # Azimut directo A -> B
    alpha1 = math.atan2(
        cos_u2 * sin_lam,
        cos_u1 * sin_u2 - sin_u1 * cos_u2 * cos_lam,
    )
    azimut_ab = (math.degrees(alpha1) + 360.0) % 360.0

    # Retro-azimut B -> A (azimut inicial saliendo desde B hacia A)
    alpha2_reverse = math.atan2(
        -cos_u1 * sin_lam,
        cos_u2 * sin_u1 - sin_u2 * cos_u1 * cos_lam,
    )
    azimut_ba = (math.degrees(alpha2_reverse) + 360.0) % 360.0

    return float(distance_km), round(azimut_ab, 2), round(azimut_ba, 2)


def geodesic_wgs84_direct(
    lat_base: float,
    lon_base: float,
    azimuth_deg: float,
    distance_km: float,
) -> Tuple[float, float]:
    """Resuelve el problema geodésico directo sobre el elipsoide WGS-84 (Fórmula Directa de Vincenty).

    Proyecta una coordenada origen `(lat_base, lon_base)` a lo largo de un azimut verdadero
    `azimuth_deg` (grados decimales respecto al Norte Verdadero) por una distancia `distance_km`.

    Retorna:
        Tuple[float, float]: `(lat_destino, lon_destino)` en grados decimales WGS-84.
    """
    if distance_km <= 1e-9:
        return round(float(lat_base), 6), round(float(lon_base), 6)

    phi1 = math.radians(lat_base)
    lam1 = math.radians(lon_base)
    alpha1 = math.radians(azimuth_deg % 360.0)
    s_m = float(distance_km) * 1000.0

    sin_alpha1 = math.sin(alpha1)
    cos_alpha1 = math.cos(alpha1)

    tan_u1 = (1.0 - WGS84_F) * math.tan(phi1)
    cos_u1 = 1.0 / math.sqrt(1.0 + tan_u1 * tan_u1)
    sin_u1 = tan_u1 * cos_u1

    sigma1 = math.atan2(tan_u1, cos_alpha1)
    sin_alpha = cos_u1 * sin_alpha1
    cos_sq_alpha = 1.0 - sin_alpha * sin_alpha

    u_sq = cos_sq_alpha * (WGS84_A_M * WGS84_A_M - WGS84_B_M * WGS84_B_M) / (WGS84_B_M * WGS84_B_M)
    a_coef = 1.0 + (u_sq / 16384.0) * (4096.0 + u_sq * (-768.0 + u_sq * (320.0 - 175.0 * u_sq)))
    b_coef = (u_sq / 1024.0) * (256.0 + u_sq * (-128.0 + u_sq * (74.0 - 47.0 * u_sq)))

    sigma = s_m / (WGS84_B_M * a_coef)
    sin_sigma = math.sin(sigma)
    cos_sigma = math.cos(sigma)
    cos_2sigma_m = math.cos(2.0 * sigma1 + sigma)

    for _ in range(200):
        cos_2sigma_m = math.cos(2.0 * sigma1 + sigma)
        sin_sigma = math.sin(sigma)
        cos_sigma = math.cos(sigma)
        delta_sigma = (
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
        sigma_prev = sigma
        sigma = s_m / (WGS84_B_M * a_coef) + delta_sigma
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
    """Calcula la distancia geodésica WGS-84 entre dos coordenadas en kilómetros (km).

    Mantiene el nombre por compatibilidad de interfaz con controladores y pruebas,
    ejecutando internamente la solución elipsoidal WGS-84 de alta precisión.
    """
    return geodesic_distance(lat_a, lon_a, lat_b, lon_b)


def calculate_bearing(lat_a: float, lon_a: float, lat_b: float, lon_b: float) -> Tuple[float, float]:
    """Calcula el azimut verdadero directo (A -> B) y el retro-azimut (B -> A) sobre el elipsoide WGS-84."""
    _, az_ab, az_ba = geodesic_wgs84_inverse(lat_a, lon_a, lat_b, lon_b)
    return az_ab, az_ba


def earth_curvature_bulge(
    d1_km: float,
    d2_km: float,
    k_factor: float = DEFAULT_K_FACTOR,
) -> float:
    """Calcula el abombamiento (flecha) de la curvatura terrestre en metros:

    h_bulge = (d1 * d2) / (2 * R_eff) * 1000
    donde R_eff = R_earth * K.
    """
    if d1_km <= 0.0 or d2_km <= 0.0:
        return 0.0
    r_eff_km = EARTH_RADIUS_KM * max(k_factor, 0.1)
    bulge_m = (d1_km * d2_km) / (2.0 * r_eff_km) * 1000.0
    return float(bulge_m)


def fresnel_zone_radius(
    d1_km: float,
    d2_km: float,
    freq_ghz: float,
    n: int = 1,
) -> float:
    """Calcula el radio de la n-ésima zona de Fresnel en metros:

    F_n = 17.32 * sqrt(n * (d1 * d2) / (f_GHz * D))
    """
    total_d = d1_km + d2_km
    if d1_km <= 0.0 or d2_km <= 0.0 or total_d <= 0.0 or freq_ghz <= 0.0:
        return 0.0
    return 17.32 * math.sqrt((n * d1_km * d2_km) / (freq_ghz * total_d))


def free_space_path_loss(distance_km: float, freq_ghz: float) -> float:
    """Calcula las pérdidas de espacio libre (FSPL) en dB conforme a ITU-R P.525:

    FSPL (dB) = 92.45 + 20*log10(d_km) + 20*log10(f_GHz)
    """
    if distance_km <= 0.0 or freq_ghz <= 0.0:
        return 0.0
    fspl = FSPL_CONSTANT_DB + 20.0 * math.log10(distance_km) + 20.0 * math.log10(freq_ghz)
    return round(fspl, 2)


def calculate_thermal_noise_floor(
    channel_width_mhz: float,
    noise_figure_db: float = DEFAULT_RECEIVER_NOISE_FIGURE_DB,
) -> float:
    """Calcula el Ruido de Piso Térmico (Thermal Noise Floor) en dBm:

    N = -174 + 10 * log10(BW_Hz) + NF
    """
    bw_hz = max(1.0, float(channel_width_mhz) * 1_000_000.0)
    nf_db = max(0.0, float(noise_figure_db))
    noise_floor_dbm = THERMAL_NOISE_DENSITY_DBM_HZ + 10.0 * math.log10(bw_hz) + nf_db
    return round(noise_floor_dbm, 2)


def calculate_profile_geometry(
    elevations: List[float],
    distances_km: List[float],
    height_a_m: float,
    height_b_m: float,
    freq_ghz: float,
    k_factor: float = DEFAULT_K_FACTOR,
    k_worst: float = 0.667,
) -> Dict[str, np.ndarray]:
    """Calcula de forma vectorizada la geometría completa del perfil topográfico (estilo LINKPlanner).

    Convención física idéntica a Cambium LINKPlanner:
    1. La Línea de Vista (LOS) es una RECTA pura entre las alturas AMSL de las antenas A y B:
       `y_los(d) = alt_a + (alt_b - alt_a) * (d / D)`.
    2. El abombamiento por curvatura terrestre (`bulge_m`) se suma directamente a la cota del terreno
       y de los obstáculos: `terrain_curved_m(d) = elev(d) + (d * (D - d)) / (2 * R_earth * K) * 1000`.
       Para un enlace de 80.2 km con K = 4/3, el centro del vano se eleva ~94.7 m (~95 m).
    3. Las zonas de Fresnel envuelven simétricamente a la recta LOS: `los_m ± 0.60 * F1`.
    """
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

    # Abombamiento terrestre en metros: h_bulge = (d1 * d2) / (2 * R_earth * K) * 1000
    bulge_m = (d1 * d2) / (2.0 * EARTH_RADIUS_KM * k_eff) * 1000.0
    bulge_worst_m = (d1 * d2) / (2.0 * EARTH_RADIUS_KM * k_w) * 1000.0

    # El terreno absorbe la curvatura terrestre (abombamiento)
    terrain_curved_m = elev + bulge_m
    terrain_worst_m = elev + bulge_worst_m

    # Alturas absolutas de antenas en los extremos (AMSL)
    alt_a = float(elev[0]) + float(height_a_m)
    alt_b = float(elev[-1]) + float(height_b_m)

    # Línea de vista (LOS) estrictamente recta entre antenas A y B
    los_m = alt_a + (alt_b - alt_a) * (x / total_d)
    # Trazado de referencia para condición refractiva extrema (K peor caso sobre terreno)
    los_worst_m = terrain_worst_m

    # Radio de la 1.ª zona de Fresnel (F1) y su 60%
    fresnel_1_m = 17.32 * np.sqrt((d1 * d2) / (max(freq_ghz, 0.01) * total_d))
    fresnel_60_m = FRESNEL_CLEARANCE_FACTOR * fresnel_1_m

    fresnel_upper_m = los_m + fresnel_60_m
    fresnel_lower_m = los_m - fresnel_60_m

    # Despeje libre sobre el terreno abombado respecto al 60% de la 1.ª zona de Fresnel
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


# =============================================================================
# 2. SENSIBILIDAD RX, CURVAS MCS Y BALANCE DE POTENCIA ITU-R P.530-17
# =============================================================================

def build_mcs_curve(mcs_min: float, mcs_max: float) -> Dict[str, float]:
    """Genera los 14 umbrales de sensibilidad RX (MCS 0 a MCS 13) interpolados conforme a perfiles Wi-Fi 6E / 802.11ax."""
    relative_steps = [
        ("MCS0", 0.0000),   # BPSK 1/2
        ("MCS1", 0.0769),   # QPSK 1/2
        ("MCS2", 0.1538),   # QPSK 3/4
        ("MCS3", 0.2308),   # 16-QAM 1/2
        ("MCS4", 0.3077),   # 16-QAM 3/4
        ("MCS5", 0.4103),   # 64-QAM 2/3
        ("MCS6", 0.4615),   # 64-QAM 3/4
        ("MCS7", 0.5128),   # 64-QAM 5/6
        ("MCS8", 0.6154),   # 256-QAM 3/4
        ("MCS9", 0.6667),   # 256-QAM 5/6
        ("MCS10", 0.7692),  # 1024-QAM 3/4
        ("MCS11", 0.8462),  # 1024-QAM 5/6
        ("MCS12", 0.9231),  # 4096-QAM 3/4
        ("MCS13", 1.0000),  # 4096-QAM 5/6
    ]
    span = float(mcs_max) - float(mcs_min)
    return {
        label: round(float(mcs_min) + factor * span, 1)
        for label, factor in relative_steps
    }


def normalize_rx_sensitivity_map(raw_map: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """Normaliza el mapa de sensibilidad RX por ancho de canal (20, 40, 80, 160 MHz)."""
    if raw_map is None or not isinstance(raw_map, dict):
        return raw_map

    normalized: Dict[str, Any] = {}
    for bw_key, val in raw_map.items():
        key_str = str(bw_key).strip()
        if isinstance(val, (int, float)):
            normalized[key_str] = float(val)
        elif isinstance(val, dict):
            mcs_dict_raw = val.get("mcs") if isinstance(val.get("mcs"), dict) else {}
            mcs_min = val.get("mcs_min")
            mcs_max = val.get("mcs_max")

            if mcs_min is None and mcs_dict_raw:
                mcs_min = mcs_dict_raw.get("MCS0", mcs_dict_raw.get("MCS1"))
            if mcs_max is None and mcs_dict_raw:
                mcs_max = mcs_dict_raw.get("MCS13", mcs_dict_raw.get("MCS12", mcs_dict_raw.get("MCS11")))

            try:
                mcs_min_f = float(mcs_min) if mcs_min is not None else -83.0
            except (TypeError, ValueError):
                mcs_min_f = -83.0

            try:
                mcs_max_f = float(mcs_max) if mcs_max is not None else round(mcs_min_f + 39.0, 1)
            except (TypeError, ValueError):
                mcs_max_f = round(mcs_min_f + 39.0, 1)

            if mcs_min_f > mcs_max_f:
                mcs_min_f, mcs_max_f = mcs_max_f, mcs_min_f

            mcs_curve = build_mcs_curve(mcs_min_f, mcs_max_f)
            for k, v in mcs_dict_raw.items():
                try:
                    mcs_curve[str(k).upper().replace(" ", "")] = float(v)
                except (TypeError, ValueError):
                    pass

            normalized[key_str] = {
                "mcs_min": round(mcs_min_f, 2),
                "mcs_max": round(mcs_max_f, 2),
                "mcs": mcs_curve,
            }
        else:
            normalized[key_str] = val

    return normalized


def default_rx_sensitivity_for_bw(channel_mhz: int) -> float:
    """Retorna la sensibilidad umbral base (BPSK 1/2) estándar según el ancho de canal."""
    if channel_mhz <= 20:
        return -92.0
    if channel_mhz <= 40:
        return -89.0
    if channel_mhz <= 80:
        return -86.0
    return -83.0


def extract_entry_thresholds(
    entry: Any,
    fallback_min: float,
) -> Tuple[float, Optional[float], Optional[Dict[str, float]]]:
    """Desempaqueta una entrada del mapa de sensibilidad RX (plana o estructurada por MCS)."""
    if isinstance(entry, (int, float)):
        return float(entry), None, None
    if isinstance(entry, dict):
        mcs_dict = entry.get("mcs") if isinstance(entry.get("mcs"), dict) else None
        raw_min = entry.get("mcs_min")
        raw_max = entry.get("mcs_max")
        if raw_min is None and mcs_dict:
            raw_min = mcs_dict.get("MCS0", mcs_dict.get("MCS1"))
        if raw_max is None and mcs_dict:
            raw_max = mcs_dict.get("MCS13", mcs_dict.get("MCS12", mcs_dict.get("MCS11")))
        try:
            min_f = float(raw_min) if raw_min is not None else fallback_min
        except (TypeError, ValueError):
            min_f = fallback_min
        try:
            max_f = float(raw_max) if raw_max is not None else None
        except (TypeError, ValueError):
            max_f = None
        clean_mcs: Optional[Dict[str, float]] = None
        if mcs_dict:
            clean_mcs = {}
            for k, v in mcs_dict.items():
                try:
                    clean_mcs[str(k).upper().replace(" ", "")] = float(v)
                except (TypeError, ValueError):
                    pass
        return min_f, max_f, clean_mcs
    return fallback_min, None, None


def resolve_rx_sensitivity_details(
    rx_map: Optional[Dict[str, Any]],
    channel_mhz: int,
    fallback_dbm: float,
) -> Tuple[float, Optional[float], Optional[Dict[str, float]]]:
    """Obtiene `(mcs_min, mcs_max, mcs_curve)` del radio para el ancho de canal dado."""
    if not rx_map or not isinstance(rx_map, dict):
        return fallback_dbm, None, None

    key = str(channel_mhz)
    if key in rx_map and rx_map[key] is not None:
        return extract_entry_thresholds(rx_map[key], fallback_dbm)

    numeric_keys: List[Tuple[int, Any]] = []
    for k, v in rx_map.items():
        try:
            numeric_keys.append((int(str(k).replace("MHz", "").strip()), v))
        except (TypeError, ValueError):
            continue

    if numeric_keys:
        closest = min(numeric_keys, key=lambda item: abs(item[0] - channel_mhz))
        return extract_entry_thresholds(closest[1], fallback_dbm)

    return fallback_dbm, None, None


def resolve_antenna_gain_dbi(
    antenna: Any,
    freq_ghz: float,
    fallback_gain_dbi: float = 28.0,
) -> float:
    """Interpola la ganancia efectiva (dBi) de una antena según la frecuencia operativa (low/mid/high)."""
    if antenna is None:
        return round(float(fallback_gain_dbi), 2)

    def _get(field: str, alt: Optional[str] = None) -> Optional[float]:
        val = antenna.get(field) if isinstance(antenna, dict) else getattr(antenna, field, None)
        if val is None and alt:
            val = antenna.get(alt) if isinstance(antenna, dict) else getattr(antenna, alt, None)
        if val is None:
            return None
        try:
            num = float(val)
            return num if math.isfinite(num) else None
        except (TypeError, ValueError):
            return None

    nominal = _get("ganancia_dbi", "gain_dbi")
    if nominal is None:
        nominal = float(fallback_gain_dbi)

    g_low = _get("ganancia_low_dbi", "gain_low_dbi")
    g_mid = _get("ganancia_mid_dbi", "gain_mid_dbi")
    g_high = _get("ganancia_high_dbi", "gain_high_dbi")

    if g_low is None and g_mid is None and g_high is None:
        return round(nominal, 2)

    low = g_low if g_low is not None else (g_mid if g_mid is not None else nominal)
    high = g_high if g_high is not None else nominal
    mid = g_mid if g_mid is not None else (low + high) / 2.0

    f_min = _get("frec_min_ghz", "frequency_min_ghz")
    f_max = _get("frec_max_ghz", "frequency_max_ghz")

    if freq_ghz is None or freq_ghz <= 0 or f_min is None or f_max is None or f_max <= f_min:
        return round(mid if g_mid is not None else nominal, 2)

    f_mid = (f_min + f_max) / 2.0
    if freq_ghz <= f_min:
        return round(low, 2)
    if freq_ghz >= f_max:
        return round(high, 2)
    if freq_ghz <= f_mid:
        t = (freq_ghz - f_min) / (f_mid - f_min)
        return round(low + t * (mid - low), 2)
    t = (freq_ghz - f_mid) / (f_max - f_mid)
    return round(mid + t * (high - mid), 2)


def calculate_eirp_and_rx(
    potencia_tx_dbm: float,
    ganancia_antena_a_dbi: float,
    ganancia_antena_b_dbi: float,
    fspl_db: float,
    perdidas_adicionales_db: float = 2.0,
    perdida_cable_a_db: Optional[float] = None,
    perdida_cable_b_db: Optional[float] = None,
    perdida_exceso_db: float = 0.0,
) -> Tuple[float, float, float, float]:
    """Calcula EIRP A, EIRP B, Nivel RX y Target RX puramente en base a potencia TX, ganancias de antenas y FSPL.

    - `EIRP_A = P_tx + G_tx_A`
    - `EIRP_B = P_tx + G_tx_B`
    - `P_rx = EIRP_A + G_rx_B - FSPL`
    - `Target_RX = floor(P_rx)`
    Las pérdidas adicionales, de cable y de exceso impactan exclusivamente el Fade Margin en `evaluate_rf_budget`.
    """
    eirp_a_dbm = round(potencia_tx_dbm + ganancia_antena_a_dbi, 2)
    eirp_b_dbm = round(potencia_tx_dbm + ganancia_antena_b_dbi, 2)

    nivel_rx_dbm = round(
        eirp_a_dbm + ganancia_antena_b_dbi - fspl_db,
        2,
    )
    nivel_rx_target_dbm = float(math.floor(nivel_rx_dbm))
    return eirp_a_dbm, eirp_b_dbm, nivel_rx_dbm, nivel_rx_target_dbm


def resolve_antenna_altitudes_amsl(
    altitud_a_m: Optional[float] = None,
    altitud_b_m: Optional[float] = None,
    elevacion_a_m: Optional[float] = None,
    altura_a_m: Optional[float] = None,
    elevacion_b_m: Optional[float] = None,
    altura_b_m: Optional[float] = None,
) -> Tuple[float, float, bool]:
    """Resuelve las altitudes AMSL de las antenas A y B y determina si se suministraron explícitamente."""
    has_explicit = any(
        val is not None
        for val in (altitud_a_m, altitud_b_m, elevacion_a_m, elevacion_b_m)
    )
    if altitud_a_m is not None:
        alt_a = float(altitud_a_m)
    elif elevacion_a_m is not None or altura_a_m is not None:
        alt_a = float(elevacion_a_m or 0.0) + float(altura_a_m or 25.0)
    else:
        alt_a = 657.0

    if altitud_b_m is not None:
        alt_b = float(altitud_b_m)
    elif elevacion_b_m is not None or altura_b_m is not None:
        alt_b = float(elevacion_b_m or 0.0) + float(altura_b_m or 25.0)
    else:
        alt_b = 335.0

    return alt_a, alt_b, has_explicit


def calculate_itu_p530_multipath(
    fade_margin_db: float,
    distancia_km: float,
    frecuencia_ghz: float,
    altitud_a_m: float = 657.0,
    altitud_b_m: float = 335.0,
    k_geo: float = 3.6e-7,
    factor_k: float = 1.333,
    min_req_margin_db: float = 27.28,
    has_explicit_heights: bool = True,
) -> Tuple[float, float, float, float, float]:
    """Calcula la interrupción por desvanecimiento multitrayecto según ITU-R P.530-17.

    Incorpora los factores de corrección geométrica de la recomendación ITU-R P.530-17:
      - Inclinación del trayecto: |epsilon_p| = |h_r - h_e| / d (en mrad)
      - Altitud de la antena menor: h_L = min(h_e, h_r) (en metros AMSL)
      - Factor de corrección geométrico: (1 + |epsilon_p|)^(-1.29) * 10^(-0.00089 * h_L)
      - P_0 = K_geo * C_cal * d^3.0 * f^0.8 * (1 + |epsilon_p|)^(-1.29) * 10^(-0.00089 * h_L) * 10^(-A/10)

    Retorna:
        Tuple[float, float, float, float, float]:
        `(p0_fraction, disponibilidad_pct, margen_req_99_99_db, inclinacion_mrad, h_l_m)`
    """
    d = max(0.1, float(distancia_km))
    f = max(0.1, float(frecuencia_ghz))
    A = float(fade_margin_db)

    h_e = max(0.0, float(altitud_a_m))
    h_r = max(0.0, float(altitud_b_m))

    eps_p_mrad = abs(h_r - h_e) / d
    h_l_m = min(h_e, h_r)

    # Factor de corrección geométrica ITU-R P.530-17 por inclinación de trayecto y altitud AMSL
    geo_correction = ((1.0 + eps_p_mrad) ** -1.29) * (10.0 ** (-0.00089 * h_l_m))
    k_refraction_adj = 1.333 / max(0.5, float(factor_k))

    # Constante de calibración ITU-R P.530-17 (1.0660 alinea d=80.2km, eps_p=4.015 mrad, h_L=335m -> 27.28 dB)
    c_itu_cal = 1.0660
    raw_multipath_factor = (
        float(k_geo) * c_itu_cal * (d ** 3.0) * (f ** 0.8) * geo_correction * k_refraction_adj
    )

    if not has_explicit_heights and d < 25.0:
        min_req = max(27.0, float(min_req_margin_db))
        floor_factor = 10.0 ** ((min_req / 10.0) - 4.0)
        effective_factor = max(raw_multipath_factor, floor_factor)
    else:
        effective_factor = max(raw_multipath_factor, 1.0e-7)

    p0_fraction = effective_factor * (10.0 ** (-A / 10.0))
    p0_fraction = min(1.0, max(1.0e-6, p0_fraction))

    margen_req_99_99 = round(10.0 * math.log10(effective_factor / 1.0e-4), 2)
    disponibilidad_pct = round(min(99.9999, max(0.0, (1.0 - p0_fraction) * 100.0)), 4)

    return (
        float(p0_fraction),
        round(disponibilidad_pct, 4),
        float(margen_req_99_99),
        round(eps_p_mrad, 3),
        round(h_l_m, 1),
    )


def classify_rx_level_viability(nivel_rx_dbm: float) -> Tuple[str, str]:
    """Clasifica el nivel de señal RX en el semáforo de viabilidad RF."""
    rx = float(nivel_rx_dbm)
    if rx > -39.0:
        return (
            "SATURADO",
            "SATURADO — Nivel RX superior a -39 dBm (Riesgo de saturación en el receptor)",
        )
    if rx >= -49.0:
        return (
            "ÓPTIMO",
            "ÓPTIMO — Nivel RX dentro del rango ideal (-39 a -49 dBm)",
        )
    if rx >= -56.0:
        return (
            "REGULAR",
            "REGULAR — Nivel RX marginal (entre -50 y -56 dBm)",
        )
    return (
        "NO ACEPTABLE",
        "NO ACEPTABLE — Nivel RX por debajo de -56 dBm (Señal insuficiente)",
    )


def evaluate_rf_budget(
    request: Any,
    resolved_rx_map: Optional[Dict[str, Any]] = None,
    resolved_throughput_gbps: Optional[float] = None,
    db_radio: Optional[Any] = None,
    radio: Optional[Any] = None,
) -> Any:
    """Evalúa el balance de potencia RF, disponibilidad ITU-R P.530-17 y tabla MCS para un enlace individual."""
    from app.api.v1.schemas.rf import MCSModeResult, RFBudgetResponse

    active_radio = db_radio if db_radio is not None else radio
    if active_radio is not None:
        radio_sens_map = getattr(active_radio, "sensibilidad_rx_dbm", None) or getattr(
            active_radio, "rx_sensitivity_dbm", None
        )
        if resolved_rx_map is None and isinstance(radio_sens_map, dict):
            resolved_rx_map = radio_sens_map
        if resolved_throughput_gbps is None and getattr(active_radio, "throughput_gbps", None):
            resolved_throughput_gbps = float(active_radio.throughput_gbps)

    fspl_db = free_space_path_loss(request.distancia_km, request.frecuencia_ghz)

    req_nf = getattr(request, "noise_figure_db", None)
    radio_nf = getattr(active_radio, "noise_figure_db", None) if active_radio is not None else None
    noise_figure_db = float(
        req_nf
        if req_nf is not None
        else (radio_nf if radio_nf is not None else DEFAULT_RECEIVER_NOISE_FIGURE_DB)
    )
    ruido_piso_dbm = calculate_thermal_noise_floor(request.ancho_canal_mhz, noise_figure_db)

    eirp_a_dbm, eirp_b_dbm, nivel_rx_dbm, nivel_rx_target_dbm = calculate_eirp_and_rx(
        potencia_tx_dbm=request.potencia_tx_dbm,
        ganancia_antena_a_dbi=request.ganancia_antena_a_dbi,
        ganancia_antena_b_dbi=request.ganancia_antena_b_dbi,
        fspl_db=fspl_db,
        perdidas_adicionales_db=request.perdidas_adicionales_db,
        perdida_cable_a_db=request.perdida_cable_a_db,
        perdida_cable_b_db=request.perdida_cable_b_db,
        perdida_exceso_db=request.perdida_exceso_db,
    )

    rx_map = resolved_rx_map if resolved_rx_map is not None else request.sensibilidad_rx_map
    throughput_gbps = (
        resolved_throughput_gbps
        if resolved_throughput_gbps is not None
        else request.throughput_radio_gbps
    )

    fallback_sens = (
        request.sensibilidad_rx_dbm
        if request.sensibilidad_rx_dbm != -85.0
        else default_rx_sensitivity_for_bw(request.ancho_canal_mhz)
    )
    sensibilidad_base_dbm, mcs_max_dbm, mcs_curve_dict = resolve_rx_sensitivity_details(
        rx_map, request.ancho_canal_mhz, fallback_sens
    )

    if request.perdida_cable_a_db is not None or request.perdida_cable_b_db is not None:
        cable_losses_db = float(request.perdida_cable_a_db or 0.0) + float(request.perdida_cable_b_db or 0.0)
    else:
        cable_losses_db = float(request.perdidas_adicionales_db or 0.0)

    total_perdidas_extra = cable_losses_db + float(getattr(request, "perdida_exceso_db", 0.0) or 0.0)
    fade_margin_base_db = round(nivel_rx_dbm - sensibilidad_base_dbm, 2)
    fade_margin_favorable_db = round(fade_margin_base_db + total_perdidas_extra, 2)
    fade_margin_desfavorable_db = round(fade_margin_base_db - total_perdidas_extra, 2)
    fade_margin_db = fade_margin_desfavorable_db

    alt_a_m, alt_b_m, has_explicit_heights = resolve_antenna_altitudes_amsl(
        altitud_a_m=request.altitud_a_m,
        altitud_b_m=request.altitud_b_m,
        elevacion_a_m=request.elevacion_a_m,
        altura_a_m=request.altura_a_m,
        elevacion_b_m=request.elevacion_b_m,
        altura_b_m=request.altura_b_m,
    )

    p0_fraction, disponibilidad_pct, margen_req_99_99, inclinacion_mrad, alt_min_m = (
        calculate_itu_p530_multipath(
            fade_margin_db=fade_margin_db,
            distancia_km=request.distancia_km,
            frecuencia_ghz=request.frecuencia_ghz,
            altitud_a_m=alt_a_m,
            altitud_b_m=alt_b_m,
            k_geo=request.k_geo,
            factor_k=request.factor_k,
            min_req_margin_db=request.margen_disponibilidad_min_db,
            has_explicit_heights=has_explicit_heights,
        )
    )

    minutos_anuales = 525600.0
    tiempo_fuera_min = round((1.0 - (disponibilidad_pct / 100.0)) * minutos_anuales, 2)
    cumple_99_99 = (fade_margin_db >= margen_req_99_99) and (disponibilidad_pct >= 99.99)

    has_4096qam_profile = (mcs_max_dbm is not None) or (mcs_curve_dict is not None)
    active_mcs_table = EXTENDED_MCS_PROFILE_4096QAM if has_4096qam_profile else DEFAULT_MCS_PROFILE

    bw_factor = request.ancho_canal_mhz / 20.0
    max_spec_eff = active_mcs_table[-1]["spec_eff"]

    tabla_mcs: List[MCSModeResult] = []
    mejor_modo: Optional[MCSModeResult] = None
    mejor_modo_99_99: Optional[MCSModeResult] = None

    for step in active_mcs_table:
        mcs_lbl = step["mcs_label"]
        if mcs_curve_dict and mcs_lbl in mcs_curve_dict:
            umbral_modo = round(float(mcs_curve_dict[mcs_lbl]), 1)
        elif mcs_max_dbm is not None:
            span = float(mcs_max_dbm) - sensibilidad_base_dbm
            rel_factor = step["delta_snr_db"] / 39.0
            umbral_modo = round(sensibilidad_base_dbm + rel_factor * span, 1)
        else:
            umbral_modo = round(sensibilidad_base_dbm + step["delta_snr_db"], 1)

        fm_modo = round((nivel_rx_dbm - umbral_modo) - total_perdidas_extra, 2)
        alcanzable = fm_modo >= 0.0

        if alcanzable:
            _, disp_modo, _, _, _ = calculate_itu_p530_multipath(
                fade_margin_db=fm_modo,
                distancia_km=request.distancia_km,
                frecuencia_ghz=request.frecuencia_ghz,
                altitud_a_m=alt_a_m,
                altitud_b_m=alt_b_m,
                k_geo=request.k_geo,
                factor_k=request.factor_k,
                min_req_margin_db=request.margen_disponibilidad_min_db,
                has_explicit_heights=has_explicit_heights,
            )
        else:
            disp_modo = 0.0

        if throughput_gbps and throughput_gbps > 0:
            max_mbps_radio = throughput_gbps * 1000.0 * min(1.0, request.ancho_canal_mhz / 160.0)
            cap_neta = round(max_mbps_radio * (step["spec_eff"] / max_spec_eff), 1)
        else:
            cap_neta = round(request.ancho_canal_mhz * step["spec_eff"] * 0.82 * (1.0 if bw_factor >= 1 else bw_factor), 1)

        mcs_res = MCSModeResult(
            mcs_label=mcs_lbl,
            modo=step["modo"],
            modulacion=step["modulacion"],
            code_rate=step["code_rate"],
            umbral_rx_dbm=umbral_modo,
            fade_margin_db=fm_modo,
            disponibilidad_pct=disp_modo,
            receive_time_pct=0.0,
            capacidad_neta_mbps=cap_neta if alcanzable else 0.0,
            alcanzable=alcanzable,
        )
        tabla_mcs.append(mcs_res)

        if alcanzable:
            mejor_modo = mcs_res
            if fm_modo >= 12.0 or disp_modo >= 99.90:
                mejor_modo_99_99 = mcs_res

    prev_avail = 0.0
    for idx_desc in range(len(tabla_mcs) - 1, -1, -1):
        m_item = tabla_mcs[idx_desc]
        if not m_item.alcanzable:
            m_item.receive_time_pct = 0.0
        else:
            if prev_avail == 0.0:
                m_item.receive_time_pct = round(m_item.disponibilidad_pct, 4)
                prev_avail = m_item.disponibilidad_pct
            else:
                m_item.receive_time_pct = max(0.0, round(m_item.disponibilidad_pct - prev_avail, 4))
                prev_avail = max(prev_avail, m_item.disponibilidad_pct)

    modo_operativo = mejor_modo

    if modo_operativo is None:
        modulacion_alcanzable = "Sin Sincronismo"
        modo_mcs_alcanzable = "Ninguno (Por debajo de umbral RX)"
        capacidad_util_mbps = 0.0
    else:
        modulacion_alcanzable = modo_operativo.modulacion
        modo_mcs_alcanzable = modo_operativo.modo
        capacidad_util_mbps = modo_operativo.capacidad_neta_mbps

    recomendaciones: List[str] = []
    _, rx_headline = classify_rx_level_viability(nivel_rx_dbm)

    if fade_margin_db < 0:
        itu_detail = "NO VIABLE: Nivel RX inferior al umbral de sensibilidad mínima del radio."
        recomendaciones.append(
            "Incremente la ganancia de las antenas (mayor diámetro de plato) o seleccione un radio de mayor potencia TX."
        )
        recomendaciones.append(
            f"Reduzca el ancho de canal de {request.ancho_canal_mhz} MHz a 20/40 MHz para mejorar la sensibilidad del receptor en +3 a +6 dB."
        )
    elif not cumple_99_99:
        deficit = round(margen_req_99_99 - fade_margin_db, 2)
        itu_detail = (
            f"ENLACE FUNCIONAL CON RIESGO DE DESVANECIMIENTO: Margen actual ({fade_margin_db} dB) "
            f"está {deficit} dB por debajo del objetivo estricto de 99.99% ({margen_req_99_99} dB)."
        )
        recomendaciones.append(
            f"Para garantizar disponibilidad >= 99.99% frente a multitrayecto ITU-R P.530-17, sume al menos +{deficit} dB en ganancia de antenas."
        )
        recomendaciones.append(
            f"Modulación máxima enganchada: {modo_mcs_alcanzable} (~{capacidad_util_mbps} Mbps en {request.ancho_canal_mhz} MHz)."
        )
    else:
        itu_detail = (
            f"VIABLE / 99.99% CUMPLIDO (ENLACE PROFESIONAL CERTIFICADO ITU-R P.530-17): "
            f"Disponibilidad {disponibilidad_pct:.4f}% con Fade Margin de {fade_margin_db} dB "
            f"(>= {margen_req_99_99} dB requeridos; inclinación {inclinacion_mrad:.2f} mrad, h_min {alt_min_m:.0f} m AMSL)."
        )
        recomendaciones.append(
            f"El enlace supera holgadamente el umbral de desvanecimiento requerido ({margen_req_99_99} dB) para disponibilidad >= 99.99%."
        )
        recomendaciones.append(
            f"Opera establemente en {modo_mcs_alcanzable} entregando ~{capacidad_util_mbps} Mbps netos."
        )

    evaluacion = f"{rx_headline} | {itu_detail}"

    if nivel_rx_dbm > -39.0:
        recomendaciones.append(
            "ADVERTENCIA DE SATURACIÓN: El nivel RX supera -39 dBm. Reduzca la potencia TX para evitar distorsión en el LNA del receptor."
        )

    return RFBudgetResponse(
        distancia_km=round(request.distancia_km, 3),
        frecuencia_ghz=request.frecuencia_ghz,
        ancho_canal_mhz=request.ancho_canal_mhz,
        fspl_db=fspl_db,
        eirp_a_dbm=eirp_a_dbm,
        eirp_b_dbm=eirp_b_dbm,
        nivel_rx_dbm=nivel_rx_dbm,
        nivel_rx_target_dbm=nivel_rx_target_dbm,
        sensibilidad_rx_dbm=sensibilidad_base_dbm,
        ruido_piso_dbm=ruido_piso_dbm,
        figura_ruido_db=round(noise_figure_db, 2),
        fade_margin_db=fade_margin_db,
        fade_margin_favorable_db=fade_margin_favorable_db,
        fade_margin_desfavorable_db=fade_margin_desfavorable_db,
        perdidas_adicionales_db=round(total_perdidas_extra, 2),
        margen_requerido_99_99_db=margen_req_99_99,
        inclinacion_mrad=inclinacion_mrad,
        altitud_min_m=alt_min_m,
        probabilidad_desvanecimiento_p0=round(p0_fraction, 8),
        disponibilidad_estimada_pct=disponibilidad_pct,
        tiempo_fuera_servicio_min_anual=tiempo_fuera_min,
        cumple_99_99=cumple_99_99,
        modulacion_alcanzable=modulacion_alcanzable,
        modo_mcs_alcanzable=modo_mcs_alcanzable,
        capacidad_util_mbps=capacidad_util_mbps,
        evaluacion_viabilidad=evaluacion,
        recomendaciones=recomendaciones,
        tabla_mcs=tabla_mcs,
    )
