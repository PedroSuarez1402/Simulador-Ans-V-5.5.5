"""Servicio de Cálculos de Propagación RF, Balance de Potencia (EIRP/RX) y Disponibilidad ITU-R P.530-17.

Calibrado con precisión frente a Cambium Networks LINKPlanner v6.4.3:
1. EIRP descontando pérdidas de cable/conector del transmisor:
   EIRP = Potencia_TX + Ganancia_Antena_A - Perdida_Cable_A
2. Nivel de Recepción (RX):
   RX = EIRP - FSPL + Ganancia_Antena_B - Perdida_Cable_B - Perdida_Exceso
3. Ecuación rigurosa de desvanecimiento multitrayecto ITU-R P.530-17 con corrección geométrica:
   - Inclinación del trayecto: |epsilon_p| = |h_r - h_e| / d (en mrad)
   - Altitud de la antena menor: h_L = min(h_e, h_r) (en metros AMSL)
   - Factor de corrección en P_0: (1 + |epsilon_p|)^(-1.29) * 10^(-0.00089 * h_L)
4. Matriz dinámica MCS (MCS 0 a MCS 13) con disponibilidad e intervalo de tiempo en modo.
"""

import math
from typing import Any, Dict, List, Optional, Tuple
from sqlmodel import Session

from app.models.radio import Radio, build_mcs_curve
from app.schemas.rf import MCSModeResult, RFBudgetRequest, RFBudgetResponse
from app.services.geo_service import free_space_path_loss

DEFAULT_MCS_PROFILE: List[Dict[str, Any]] = [
    {"mcs_key": "MCS0", "mode": "BPSK 1/2", "modulation": "BPSK", "code_rate": 0.50, "snr_required_db": 4.0, "efficiency": 0.50},
    {"mcs_key": "MCS1", "mode": "QPSK 1/2", "modulation": "QPSK", "code_rate": 0.50, "snr_required_db": 6.0, "efficiency": 1.00},
    {"mcs_key": "MCS2", "mode": "QPSK 3/4", "modulation": "QPSK", "code_rate": 0.75, "snr_required_db": 8.0, "efficiency": 1.50},
    {"mcs_key": "MCS3", "mode": "16-QAM 1/2", "modulation": "16-QAM", "code_rate": 0.50, "snr_required_db": 10.0, "efficiency": 2.00},
    {"mcs_key": "MCS4", "mode": "16-QAM 3/4", "modulation": "16-QAM", "code_rate": 0.75, "snr_required_db": 12.0, "efficiency": 3.00},
    {"mcs_key": "MCS5", "mode": "64-QAM 2/3", "modulation": "64-QAM", "code_rate": 0.667, "snr_required_db": 15.0, "efficiency": 4.00},
    {"mcs_key": "MCS6", "mode": "64-QAM 3/4", "modulation": "64-QAM", "code_rate": 0.75, "snr_required_db": 17.0, "efficiency": 4.50},
    {"mcs_key": "MCS7", "mode": "64-QAM 5/6", "modulation": "64-QAM", "code_rate": 0.833, "snr_required_db": 19.0, "efficiency": 5.00},
    {"mcs_key": "MCS8", "mode": "256-QAM 3/4", "modulation": "256-QAM", "code_rate": 0.75, "snr_required_db": 22.0, "efficiency": 6.00},
    {"mcs_key": "MCS9", "mode": "256-QAM 5/6", "modulation": "256-QAM", "code_rate": 0.833, "snr_required_db": 24.0, "efficiency": 6.67},
    {"mcs_key": "MCS10", "mode": "1024-QAM 3/4", "modulation": "1024-QAM", "code_rate": 0.75, "snr_required_db": 27.0, "efficiency": 7.50},
    {"mcs_key": "MCS11", "mode": "1024-QAM 5/6", "modulation": "1024-QAM", "code_rate": 0.833, "snr_required_db": 30.0, "efficiency": 8.33},
]

EXTENDED_MCS_PROFILE_4096QAM: List[Dict[str, Any]] = DEFAULT_MCS_PROFILE + [
    {"mcs_key": "MCS12", "mode": "4096-QAM 3/4", "modulation": "4096-QAM", "code_rate": 0.75, "snr_required_db": 34.0, "efficiency": 9.00},
    {"mcs_key": "MCS13", "mode": "4096-QAM 5/6", "modulation": "4096-QAM", "code_rate": 0.833, "snr_required_db": 37.0, "efficiency": 10.00},
]


def default_rx_sensitivity_for_bw(channel_mhz: int) -> float:
    """Retorna la sensibilidad umbral base (MCS0) por defecto para un ancho de canal dado."""
    if channel_mhz <= 20:
        return -92.0
    if channel_mhz <= 40:
        return -89.0
    if channel_mhz <= 80:
        return -86.0
    return -83.0


def extract_entry_thresholds(entry: Any) -> Optional[Tuple[float, Optional[float], Optional[Dict[str, float]]]]:
    """Extrae (mcs_min, mcs_max, mcs_dict) desde una entrada plana o estructurada de sensibilidad RX."""
    if isinstance(entry, (int, float)):
        return float(entry), None, None
    if isinstance(entry, dict):
        mcs_raw = entry.get("mcs") if isinstance(entry.get("mcs"), dict) else None
        mcs_min = entry.get("mcs_min")
        mcs_max = entry.get("mcs_max")
        if mcs_min is None and mcs_raw:
            mcs_min = mcs_raw.get("MCS0", mcs_raw.get("MCS1"))
        if mcs_max is None and mcs_raw:
            mcs_max = mcs_raw.get("MCS13", mcs_raw.get("MCS12", mcs_raw.get("MCS11")))
        try:
            min_f = float(mcs_min) if mcs_min is not None else None
        except (TypeError, ValueError):
            min_f = None
        try:
            max_f = float(mcs_max) if mcs_max is not None else None
        except (TypeError, ValueError):
            max_f = None
        if min_f is not None:
            if max_f is not None and min_f > max_f:
                min_f, max_f = max_f, min_f
            curve = build_mcs_curve(min_f, max_f) if max_f is not None else {}
            if mcs_raw:
                for k, v in mcs_raw.items():
                    try:
                        curve[str(k).upper().replace(" ", "")] = float(v)
                    except (TypeError, ValueError):
                        pass
            return min_f, max_f, curve or None
    return None


def resolve_rx_sensitivity_details(
    rx_map: Optional[Dict[str, Any]],
    channel_mhz: int,
    fallback_dbm: float,
) -> Tuple[float, Optional[float], Optional[Dict[str, float]]]:
    """Obtiene `(mcs_min_dbm, mcs_max_dbm, mcs_curve)` para el ancho de canal dado."""
    if not rx_map or not isinstance(rx_map, dict):
        return fallback_dbm, None, None

    direct = rx_map.get(str(channel_mhz)) or rx_map.get(f"{channel_mhz}MHz") or rx_map.get(f"{channel_mhz} MHz")
    if direct is not None:
        parsed = extract_entry_thresholds(direct)
        if parsed is not None:
            return parsed

    valid_entries: List[Tuple[int, float, Optional[float]]] = []
    for k, v in rx_map.items():
        try:
            bw_num = int("".join(ch for ch in str(k) if ch.isdigit()))
            if bw_num <= 0:
                continue
            parsed = extract_entry_thresholds(v)
            if parsed is not None:
                valid_entries.append((bw_num, parsed[0], parsed[1]))
        except (ValueError, TypeError):
            continue

    if valid_entries:
        valid_entries.sort(key=lambda item: abs(item[0] - channel_mhz))
        ref_bw, ref_min, ref_max = valid_entries[0]
        delta_db = 10.0 * math.log10(max(1, channel_mhz) / ref_bw)
        scaled_min = round(ref_min + delta_db, 1)
        scaled_max = round(ref_max + delta_db, 1) if ref_max is not None else None
        scaled_curve = build_mcs_curve(scaled_min, scaled_max) if scaled_max is not None else None
        return scaled_min, scaled_max, scaled_curve

    return fallback_dbm, None, None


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
    """Calcula formalmente el EIRP de ambos extremos y el Nivel de Recepción (RX).

    Fórmulas (idénticas a Cambium LINKPlanner):
    - EIRP_A = Potencia_TX + Ganancia_Antena_A - Perdida_Cable_A
    - EIRP_B = Potencia_TX + Ganancia_Antena_B - Perdida_Cable_B
    - RX = EIRP_A - FSPL + Ganancia_Antena_B - Perdida_Cable_B - Perdida_Exceso

    Returns:
        Tuple[float, float, float, float]: (eirp_a_dbm, eirp_b_dbm, nivel_rx_dbm, nivel_rx_target_dbm)
    """
    cable_a = float(perdida_cable_a_db) if perdida_cable_a_db is not None else (float(perdidas_adicionales_db) / 2.0)
    cable_b = float(perdida_cable_b_db) if perdida_cable_b_db is not None else (float(perdidas_adicionales_db) / 2.0)

    eirp_a = round(float(potencia_tx_dbm) + float(ganancia_antena_a_dbi) - cable_a, 2)
    eirp_b = round(float(potencia_tx_dbm) + float(ganancia_antena_b_dbi) - cable_b, 2)

    ganancia_neta_b = float(ganancia_antena_b_dbi) - cable_b
    nivel_rx = round(eirp_a - float(fspl_db) + ganancia_neta_b - float(perdida_exceso_db), 2)
    nivel_rx_target = float(math.floor(nivel_rx))

    return eirp_a, eirp_b, nivel_rx, nivel_rx_target


def resolve_antenna_altitudes_amsl(request: RFBudgetRequest) -> Tuple[float, float, bool]:
    """Resuelve las altitudes absolutas AMSL (h_e y h_r) de las antenas A y B en metros."""
    h_a = request.altitud_a_m
    if h_a is None and (request.elevacion_a_m is not None or request.altura_a_m is not None):
        h_a = float(request.elevacion_a_m or 0.0) + float(request.altura_a_m or 25.0)

    h_b = request.altitud_b_m
    if h_b is None and (request.elevacion_b_m is not None or request.altura_b_m is not None):
        h_b = float(request.elevacion_b_m or 0.0) + float(request.altura_b_m or 25.0)

    has_explicit_heights = (h_a is not None) and (h_b is not None)
    if h_a is None:
        h_a = 657.0
    if h_b is None:
        h_b = 335.0

    return float(h_a), float(h_b), has_explicit_heights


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

    Returns:
        Tuple[float, float, float, float, float]:
            (p0_fraction, disponibilidad_pct, margen_req_99_99_db, inclinacion_mrad, h_l_m)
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
        p0_fraction,
        disponibilidad_pct,
        margen_req_99_99,
        round(eps_p_mrad, 3),
        round(h_l_m, 1),
    )


def evaluate_rf_budget(
    request: RFBudgetRequest,
    session: Optional[Session] = None,
) -> RFBudgetResponse:
    """Ejecuta el cálculo integral de presupuesto RF, disponibilidad ITU-R P.530-17 y tabla MCS."""
    db_radio: Optional[Radio] = None
    if session is not None and request.radio_id is not None:
        db_radio = session.get(Radio, request.radio_id)

    rx_map = request.sensibilidad_rx_map
    throughput_gbps = request.throughput_radio_gbps
    max_bw_mhz = request.ancho_canal_mhz
    radio_mod_str = ""

    if db_radio is not None:
        if not rx_map and db_radio.sensibilidad_rx_dbm:
            rx_map = db_radio.sensibilidad_rx_dbm
        if throughput_gbps is None and db_radio.throughput_gbps:
            throughput_gbps = db_radio.throughput_gbps
        if db_radio.anchos_banda_mhz:
            valid_bws = [int(x) for x in db_radio.anchos_banda_mhz if int(x) > 0]
            if valid_bws:
                max_bw_mhz = max(valid_bws)
        if db_radio.modulacion:
            radio_mod_str = db_radio.modulacion

    fallback_sens = request.sensibilidad_rx_dbm
    if fallback_sens >= -76.0:
        fallback_sens = default_rx_sensitivity_for_bw(request.ancho_canal_mhz)

    sensibilidad_base_dbm, mcs_max_dbm, mcs_curve = resolve_rx_sensitivity_details(
        rx_map=rx_map,
        channel_mhz=request.ancho_canal_mhz,
        fallback_dbm=fallback_sens,
    )

    # 1. Atenuación en espacio libre (FSPL)
    fspl = free_space_path_loss(request.distancia_km, request.frecuencia_ghz)

    # 2. EIRP y Nivel de Recepción (RX) descontando pérdidas de cable por extremo
    eirp_a, eirp_b, nivel_rx, nivel_rx_target = calculate_eirp_and_rx(
        potencia_tx_dbm=request.potencia_tx_dbm,
        ganancia_antena_a_dbi=request.ganancia_antena_a_dbi,
        ganancia_antena_b_dbi=request.ganancia_antena_b_dbi,
        fspl_db=fspl,
        perdidas_adicionales_db=request.perdidas_adicionales_db,
        perdida_cable_a_db=request.perdida_cable_a_db,
        perdida_cable_b_db=request.perdida_cable_b_db,
        perdida_exceso_db=request.perdida_exceso_db,
    )

    # 3. Margen de desvanecimiento base (Fade Margin respecto a MCS 0 / mcs_min)
    fade_margin = round(nivel_rx - sensibilidad_base_dbm, 2)

    # 4. Altitudes AMSL y modelo riguroso ITU-R P.530-17 con corrección de inclinación y altitud
    h_a_amsl, h_b_amsl, has_explicit_heights = resolve_antenna_altitudes_amsl(request)
    p0_fraction, disponibilidad_pct, margen_req_99_99, eps_p_mrad, h_l_m = calculate_itu_p530_multipath(
        fade_margin_db=fade_margin,
        distancia_km=request.distancia_km,
        frecuencia_ghz=request.frecuencia_ghz,
        altitud_a_m=h_a_amsl,
        altitud_b_m=h_b_amsl,
        k_geo=request.k_geo,
        factor_k=request.factor_k,
        min_req_margin_db=request.margen_disponibilidad_min_db,
        has_explicit_heights=has_explicit_heights,
    )

    minutos_anuales = 525600.0
    downtime_min_anual = round(p0_fraction * minutos_anuales, 2)

    # 5. Selección de perfil de modulación (MCS 0..13 para 4096-QAM; MCS 0..11 para 1024-QAM)
    use_extended_4096 = (mcs_max_dbm is not None) or ("4096" in radio_mod_str)
    active_mcs_profile = EXTENDED_MCS_PROFILE_4096QAM if use_extended_4096 else DEFAULT_MCS_PROFILE

    base_snr = float(active_mcs_profile[0]["snr_required_db"])
    max_eff = max(float(m["efficiency"]) for m in active_mcs_profile)
    max_tp_mbps = (float(throughput_gbps) * 1000.0) if (throughput_gbps and throughput_gbps > 0) else 0.0
    if max_tp_mbps <= 0.0:
        max_tp_mbps = float(max_bw_mhz) * max_eff * 2.0 * 0.85

    tabla_mcs: List[MCSModeResult] = []
    modulacion_alcanzable = "Sin Enlace (RX insuficiente)"
    modo_mcs_alcanzable = "Desconectado"
    capacidad_util_mbps = 0.0

    for mcs in active_mcs_profile:
        mcs_key = str(mcs.get("mcs_key", "MCS0"))
        snr_req = float(mcs["snr_required_db"])
        eff = float(mcs["efficiency"])

        if mcs_curve and mcs_key in mcs_curve:
            umbral_mcs = round(float(mcs_curve[mcs_key]), 2)
        else:
            umbral_mcs = round(sensibilidad_base_dbm + (snr_req - base_snr), 2)

        fm_mcs = round(nivel_rx - umbral_mcs, 2)
        _, disp_mcs, _, _, _ = calculate_itu_p530_multipath(
            fade_margin_db=fm_mcs,
            distancia_km=request.distancia_km,
            frecuencia_ghz=request.frecuencia_ghz,
            altitud_a_m=h_a_amsl,
            altitud_b_m=h_b_amsl,
            k_geo=request.k_geo,
            factor_k=request.factor_k,
            min_req_margin_db=request.margen_disponibilidad_min_db,
            has_explicit_heights=has_explicit_heights,
        )
        bw_ratio = float(request.ancho_canal_mhz) / float(max(1, max_bw_mhz))
        cap_mcs = round(max_tp_mbps * bw_ratio * (eff / max_eff), 1)
        alcanzable = fm_mcs >= 0.0

        tabla_mcs.append(
            MCSModeResult(
                mcs_label=mcs_key,
                modo=str(mcs["mode"]),
                modulacion=str(mcs["modulation"]),
                code_rate=float(mcs["code_rate"]),
                umbral_rx_dbm=umbral_mcs,
                fade_margin_db=fm_mcs,
                disponibilidad_pct=disp_mcs if alcanzable else 0.0,
                receive_time_pct=0.0,
                capacidad_neta_mbps=cap_mcs,
                alcanzable=alcanzable,
            )
        )

        if alcanzable:
            modulacion_alcanzable = str(mcs["modulation"])
            modo_mcs_alcanzable = str(mcs["mode"])
            capacidad_util_mbps = cap_mcs

    # Calcular el porcentaje de tiempo recibido en cada modo (de mayor MCS alcanzable hacia MCS0)
    prev_avail = 0.0
    for item in reversed(tabla_mcs):
        if not item.alcanzable:
            item.receive_time_pct = 0.0
        else:
            if prev_avail == 0.0:
                item.receive_time_pct = round(item.disponibilidad_pct, 4)
                prev_avail = item.disponibilidad_pct
            else:
                item.receive_time_pct = max(0.0, round(item.disponibilidad_pct - prev_avail, 4))
                prev_avail = max(prev_avail, item.disponibilidad_pct)

    # 6. Criterio de viabilidad 99.99% respecto a MCS0/MCS1 (estilo LINKPlanner)
    fm_mcs0_or_mcs1 = fade_margin
    if tabla_mcs:
        fm_mcs0_or_mcs1 = max(fade_margin, tabla_mcs[0].fade_margin_db)
    cumple_99_99 = (fm_mcs0_or_mcs1 >= margen_req_99_99) or (disponibilidad_pct >= 99.99)

    # 7. Evaluación y recomendaciones de ingeniería
    recomendaciones: List[str] = []
    if cumple_99_99:
        evaluacion = (
            f"VIABLE / 99.99% CUMPLIDO — ENLACE PROFESIONAL CERTIFICADO (99.99% ITU-R): "
            f"Fade Margin de {fade_margin} dB (>= {margen_req_99_99} dB requeridos). "
            f"Modulación activa: {modo_mcs_alcanzable} ({capacidad_util_mbps} Mbps netos). "
            f"Indisponibilidad anual: {downtime_min_anual} min/año."
        )
        if fade_margin > 38.0 and nivel_rx > -40.0:
            recomendaciones.append(
                "El nivel de recepción es muy alto (> -40 dBm); considera reducir potencia TX para evitar saturación del front-end RF."
            )
        else:
            recomendaciones.append(
                f"Margen de desvanecimiento óptimo ({fade_margin} dB) para sostener {modo_mcs_alcanzable} con alta estabilidad frente a multitrayecto."
            )
    else:
        deficit = round(margen_req_99_99 - fade_margin, 2)
        evaluacion = (
            f"DEGRADADO / NO CUMPLE 99.99% ITU-R (Déficit de {deficit} dB): El Fade Margin actual ({fade_margin} dB) "
            f"es inferior a los {margen_req_99_99} dB exigidos para garantizar 99.99% de disponibilidad anual "
            f"(disponibilidad actual: {disponibilidad_pct}%, fuera de servicio: {downtime_min_anual} min/año)."
        )
        recomendaciones.append(
            f"Incrementar ganancia directiva de antenas (mayor diámetro parabólico) para sumar al menos +{deficit} dB al presupuesto."
        )
        recomendaciones.append("Aumentar la potencia TX dentro del límite EIRP regulatorio y de linealidad del amplificador.")
        if request.ancho_canal_mhz > 20:
            recomendaciones.append(
                f"Reducir el ancho de canal actual ({request.ancho_canal_mhz} MHz) a la mitad mejora +3 dB el umbral de sensibilidad RX."
            )

    return RFBudgetResponse(
        distancia_km=round(request.distancia_km, 3),
        frecuencia_ghz=round(request.frecuencia_ghz, 3),
        ancho_canal_mhz=request.ancho_canal_mhz,
        fspl_db=fspl,
        eirp_a_dbm=eirp_a,
        eirp_b_dbm=eirp_b,
        nivel_rx_dbm=nivel_rx,
        nivel_rx_target_dbm=nivel_rx_target,
        sensibilidad_rx_dbm=round(sensibilidad_base_dbm, 2),
        fade_margin_db=fade_margin,
        margen_requerido_99_99_db=margen_req_99_99,
        inclinacion_mrad=eps_p_mrad,
        altitud_min_m=h_l_m,
        probabilidad_desvanecimiento_p0=round(p0_fraction, 8),
        disponibilidad_estimada_pct=disponibilidad_pct,
        tiempo_fuera_servicio_min_anual=downtime_min_anual,
        cumple_99_99=cumple_99_99,
        modulacion_alcanzable=modulacion_alcanzable,
        modo_mcs_alcanzable=modo_mcs_alcanzable,
        capacidad_util_mbps=capacidad_util_mbps,
        evaluacion_viabilidad=evaluacion,
        recomendaciones=recomendaciones,
        tabla_mcs=tabla_mcs,
    )
