"""Construcción de tabla MCS y evaluación de viabilidad/recomendaciones RF."""

from typing import Any, Dict, List, Optional, Tuple

from app.domain.constants import DEFAULT_MCS_PROFILE, EXTENDED_MCS_PROFILE_4096QAM
from app.domain.itu_multipath import (
    classify_rx_level_viability,
    evaluate_itu_p530_with_context,
    precompute_itu_p530_context,
)


def build_mcs_results_table(
    request: Any,
    nivel_rx_dbm: float,
    sensibilidad_base_dbm: float,
    mcs_max_dbm: Optional[float],
    mcs_curve_dict: Optional[Dict[str, float]],
    total_perdidas_extra: float,
    throughput_gbps: Optional[float],
    alt_a_m: float,
    alt_b_m: float,
    has_explicit_heights: bool,
    itu_context: Optional[Tuple[float, float, float, float]] = None,
) -> Tuple[List[Any], Optional[Any]]:
    """Construye la tabla MCS completa con disponibilidad, receive_time y capacidad neta."""
    from app.api.v1.schemas.rf import MCSModeResult

    ctx = itu_context or precompute_itu_p530_context(
        distancia_km=request.distancia_km,
        frecuencia_ghz=request.frecuencia_ghz,
        altitud_a_m=alt_a_m,
        altitud_b_m=alt_b_m,
        k_geo=request.k_geo,
        factor_k=request.factor_k,
        min_req_margin_db=request.margen_disponibilidad_min_db,
        has_explicit_heights=has_explicit_heights,
    )

    has_4096qam = (mcs_max_dbm is not None) or (mcs_curve_dict is not None)
    active_table = EXTENDED_MCS_PROFILE_4096QAM if has_4096qam else DEFAULT_MCS_PROFILE
    bw_factor = request.ancho_canal_mhz / 20.0
    max_spec_eff = active_table[-1]["spec_eff"]

    tabla_mcs: List[MCSModeResult] = []
    mejor_modo: Optional[MCSModeResult] = None

    for step in active_table:
        mcs_lbl = step["mcs_label"]
        if mcs_curve_dict and mcs_lbl in mcs_curve_dict:
            umbral_modo = round(float(mcs_curve_dict[mcs_lbl]), 1)
        elif mcs_max_dbm is not None:
            span = float(mcs_max_dbm) - sensibilidad_base_dbm
            umbral_modo = round(sensibilidad_base_dbm + (step["delta_snr_db"] / 39.0) * span, 1)
        else:
            umbral_modo = round(sensibilidad_base_dbm + step["delta_snr_db"], 1)

        fm_modo = round((nivel_rx_dbm - umbral_modo) - total_perdidas_extra, 2)
        alcanzable = fm_modo >= 0.0
        disp_modo = evaluate_itu_p530_with_context(*ctx, fade_margin_db=fm_modo)[1] if alcanzable else 0.0

        if throughput_gbps and throughput_gbps > 0:
            max_mbps = throughput_gbps * 1000.0 * min(1.0, request.ancho_canal_mhz / 160.0)
            cap_neta = round(max_mbps * (step["spec_eff"] / max_spec_eff), 1)
        else:
            cap_neta = round(
                request.ancho_canal_mhz * step["spec_eff"] * 0.82 * (1.0 if bw_factor >= 1 else bw_factor),
                1,
            )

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

    prev_avail = 0.0
    for m_item in reversed(tabla_mcs):
        if not m_item.alcanzable:
            m_item.receive_time_pct = 0.0
        elif prev_avail == 0.0:
            m_item.receive_time_pct = round(m_item.disponibilidad_pct, 4)
            prev_avail = m_item.disponibilidad_pct
        else:
            m_item.receive_time_pct = max(0.0, round(m_item.disponibilidad_pct - prev_avail, 4))
            prev_avail = max(prev_avail, m_item.disponibilidad_pct)

    return tabla_mcs, mejor_modo


def select_reference_mcs_for_target(
    tabla_mcs: List[Any],
    target_availability_pct: float = 99.99,
) -> Optional[Any]:
    """Selecciona el escalón MCS más próximo por encima de la meta (p. ej. >= 99.99%).

    En `tabla_mcs` (ordenada de menor a mayor modulación), toma el último modo alcanzable
    que aún garantiza >= `target_availability_pct`, reflejando la disponibilidad más realista
    para dimensionar proyectos sobre el objetivo 99.99%.
    """
    qualifying = [
        row for row in tabla_mcs
        if row.alcanzable and row.disponibilidad_pct >= target_availability_pct
    ]
    if not qualifying:
        return None
    return min(reversed(qualifying), key=lambda row: row.disponibilidad_pct)


def build_viability_assessment(
    request: Any,
    nivel_rx_dbm: float,
    fade_margin_db: float,
    margen_req_99_99: float,
    disponibilidad_pct: float,
    cumple_99_99: bool,
    inclinacion_mrad: float,
    alt_min_m: float,
    modo_mcs_alcanzable: str,
    capacidad_util_mbps: float,
) -> Tuple[str, List[str]]:
    """Genera el texto resumen de viabilidad RF y la lista de recomendaciones de ingeniería."""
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

    if nivel_rx_dbm > -39.0:
        recomendaciones.append(
            "ADVERTENCIA DE SATURACIÓN: El nivel RX supera -39 dBm. Reduzca la potencia TX para evitar distorsión en el LNA del receptor."
        )

    return f"{rx_headline} | {itu_detail}", recomendaciones
