"""Ganancia de antena, EIRP/RX, altitudes AMSL y desvanecimiento multitrayecto ITU-R P.530-17."""

import math
from typing import Any, Optional, Tuple


def resolve_antenna_gain_dbi(
    antenna: Any,
    freq_ghz: float,
    fallback_gain_dbi: float = 28.0,
) -> float:
    """Interpola la ganancia efectiva (dBi) de una antena según la frecuencia operativa."""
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
        return round(low + ((freq_ghz - f_min) / (f_mid - f_min)) * (mid - low), 2)
    return round(mid + ((freq_ghz - f_mid) / (f_max - f_mid)) * (high - mid), 2)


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
    """Calcula EIRP A, EIRP B, Nivel RX y Target RX a partir de TX, ganancias y FSPL."""
    eirp_a_dbm = round(potencia_tx_dbm + ganancia_antena_a_dbi, 2)
    eirp_b_dbm = round(potencia_tx_dbm + ganancia_antena_b_dbi, 2)
    nivel_rx_dbm = round(eirp_a_dbm + ganancia_antena_b_dbi - fspl_db, 2)
    return eirp_a_dbm, eirp_b_dbm, nivel_rx_dbm, float(math.floor(nivel_rx_dbm))


def resolve_antenna_altitudes_amsl(
    altitud_a_m: Optional[float] = None,
    altitud_b_m: Optional[float] = None,
    elevacion_a_m: Optional[float] = None,
    altura_a_m: Optional[float] = None,
    elevacion_b_m: Optional[float] = None,
    altura_b_m: Optional[float] = None,
) -> Tuple[float, float, bool]:
    """Resuelve las altitudes AMSL de las antenas A y B e indica si se dieron explícitamente."""
    has_explicit = any(
        val is not None for val in (altitud_a_m, altitud_b_m, elevacion_a_m, elevacion_b_m)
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


def precompute_itu_p530_context(
    distancia_km: float,
    frecuencia_ghz: float,
    altitud_a_m: float = 657.0,
    altitud_b_m: float = 335.0,
    k_geo: float = 3.6e-7,
    factor_k: float = 1.333,
    min_req_margin_db: float = 27.28,
    has_explicit_heights: bool = True,
) -> Tuple[float, float, float, float]:
    """Precalcula los factores geográficos constantes de ITU-R P.530-17 por enlace."""
    d = max(0.1, float(distancia_km))
    f = max(0.1, float(frecuencia_ghz))
    h_e = max(0.0, float(altitud_a_m))
    h_r = max(0.0, float(altitud_b_m))

    eps_p_mrad = abs(h_r - h_e) / d
    h_l_m = min(h_e, h_r)

    geo_correction = ((1.0 + eps_p_mrad) ** -1.29) * (10.0 ** (-0.00089 * h_l_m))
    k_refraction_adj = 1.333 / max(0.5, float(factor_k))
    c_itu_cal = 1.0660
    raw_factor = float(k_geo) * c_itu_cal * (d ** 3.0) * (f ** 0.8) * geo_correction * k_refraction_adj

    if not has_explicit_heights and d < 25.0:
        min_req = max(27.0, float(min_req_margin_db))
        effective_factor = max(raw_factor, 10.0 ** ((min_req / 10.0) - 4.0))
    else:
        effective_factor = max(raw_factor, 1.0e-7)

    margen_req_99_99 = round(10.0 * math.log10(effective_factor / 1.0e-4), 2)
    return effective_factor, float(margen_req_99_99), round(eps_p_mrad, 3), round(h_l_m, 1)


def evaluate_itu_p530_with_context(
    effective_factor: float,
    margen_req_99_99: float,
    eps_p_mrad: float,
    h_l_m: float,
    fade_margin_db: float,
) -> Tuple[float, float, float, float, float]:
    """Evalúa P0 y disponibilidad ITU-R P.530-17 reutilizando el contexto geográfico precalculado."""
    p0_fraction = min(1.0, max(1.0e-6, effective_factor * (10.0 ** (-float(fade_margin_db) / 10.0))))
    disponibilidad_pct = round(min(99.9999, max(0.0, (1.0 - p0_fraction) * 100.0)), 4)
    return (
        float(p0_fraction),
        disponibilidad_pct,
        margen_req_99_99,
        eps_p_mrad,
        h_l_m,
    )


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
    """Calcula `(p0_fraction, disponibilidad_pct, margen_req_99_99_db, inclinacion_mrad, h_l_m)` ITU-R P.530-17."""
    ctx = precompute_itu_p530_context(
        distancia_km=distancia_km,
        frecuencia_ghz=frecuencia_ghz,
        altitud_a_m=altitud_a_m,
        altitud_b_m=altitud_b_m,
        k_geo=k_geo,
        factor_k=factor_k,
        min_req_margin_db=min_req_margin_db,
        has_explicit_heights=has_explicit_heights,
    )
    return evaluate_itu_p530_with_context(*ctx, fade_margin_db=fade_margin_db)


def classify_rx_level_viability(nivel_rx_dbm: float) -> Tuple[str, str]:
    """Clasifica el nivel de señal RX en el semáforo de viabilidad RF."""
    rx = float(nivel_rx_dbm)
    if rx > -39.0:
        return "SATURADO", "SATURADO — Nivel RX superior a -39 dBm (Riesgo de saturación en el receptor)"
    if rx >= -49.0:
        return "ÓPTIMO", "ÓPTIMO — Nivel RX dentro del rango ideal (-39 a -49 dBm)"
    if rx >= -56.0:
        return "REGULAR", "REGULAR — Nivel RX marginal (entre -50 y -56 dBm)"
    return "NO ACEPTABLE", "NO ACEPTABLE — Nivel RX por debajo de -56 dBm (Señal insuficiente)"
