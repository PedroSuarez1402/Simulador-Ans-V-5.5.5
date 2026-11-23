"""Evaluación integral del balance de potencia RF (`evaluate_rf_budget`)."""

from typing import Any, Dict, Optional

from app.domain.constants import DEFAULT_RECEIVER_NOISE_FIGURE_DB
from app.domain.itu_multipath import (
    calculate_eirp_and_rx,
    calculate_itu_p530_multipath,
    resolve_antenna_altitudes_amsl,
)
from app.domain.mcs_profiles import (
    default_rx_sensitivity_for_bw,
    resolve_rx_sensitivity_details,
)
from app.domain.propagation import (
    calculate_thermal_noise_floor,
    free_space_path_loss,
)
from app.domain.rf_assessment import (
    build_mcs_results_table,
    build_viability_assessment,
    select_reference_mcs_for_target,
)


def evaluate_rf_budget(
    request: Any,
    resolved_rx_map: Optional[Dict[str, Any]] = None,
    resolved_throughput_gbps: Optional[float] = None,
    db_radio: Optional[Any] = None,
    radio: Optional[Any] = None,
) -> Any:
    """Evalúa el balance de potencia RF, disponibilidad ITU-R P.530-17 y tabla MCS."""
    from app.api.v1.schemas.rf import RFBudgetResponse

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
        req_nf if req_nf is not None else (radio_nf if radio_nf is not None else DEFAULT_RECEIVER_NOISE_FIGURE_DB)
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
    throughput_gbps = resolved_throughput_gbps if resolved_throughput_gbps is not None else request.throughput_radio_gbps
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

    p0_fraction, disponibilidad_pct, margen_req_99_99, inclinacion_mrad, alt_min_m = calculate_itu_p530_multipath(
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

    tabla_mcs, mejor_modo = build_mcs_results_table(
        request,
        nivel_rx_dbm,
        sensibilidad_base_dbm,
        mcs_max_dbm,
        mcs_curve_dict,
        total_perdidas_extra,
        throughput_gbps,
        alt_a_m,
        alt_b_m,
        has_explicit_heights,
    )

    modo_mcs_manual = getattr(request, "modo_mcs_manual", None)
    selected_manual_mode = (
        next((row for row in tabla_mcs if row.modo == modo_mcs_manual), None)
        if modo_mcs_manual
        else None
    )
    ref_mcs_99_99 = select_reference_mcs_for_target(tabla_mcs, target_availability_pct=99.99)
    active_mode = selected_manual_mode if selected_manual_mode is not None else ref_mcs_99_99

    sensibilidad_efectiva_dbm = sensibilidad_base_dbm
    if active_mode is not None:
        sensibilidad_efectiva_dbm = active_mode.umbral_rx_dbm
        fade_margin_desfavorable_db = active_mode.fade_margin_db
        fade_margin_favorable_db = round(
            active_mode.fade_margin_db + (2.0 * total_perdidas_extra), 2
        )
        fade_margin_db = fade_margin_desfavorable_db
        if active_mode.alcanzable:
            mode_p0, mode_disp, _, _, _ = calculate_itu_p530_multipath(
                fade_margin_db=active_mode.fade_margin_db,
                distancia_km=request.distancia_km,
                frecuencia_ghz=request.frecuencia_ghz,
                altitud_a_m=alt_a_m,
                altitud_b_m=alt_b_m,
                k_geo=request.k_geo,
                factor_k=request.factor_k,
                min_req_margin_db=request.margen_disponibilidad_min_db,
                has_explicit_heights=has_explicit_heights,
            )
            p0_fraction = mode_p0
            disponibilidad_pct = mode_disp
        else:
            p0_fraction = 1.0
            disponibilidad_pct = 0.0
        modulacion_alcanzable = active_mode.modulacion
        modo_mcs_alcanzable = active_mode.modo
        capacidad_util_mbps = active_mode.capacidad_neta_mbps
    elif mejor_modo is None:
        modulacion_alcanzable = "Sin Sincronismo"
        modo_mcs_alcanzable = "Ninguno (Por debajo de umbral RX)"
        capacidad_util_mbps = 0.0
    else:
        modulacion_alcanzable = mejor_modo.modulacion
        modo_mcs_alcanzable = mejor_modo.modo
        capacidad_util_mbps = mejor_modo.capacidad_neta_mbps

    tiempo_fuera_min = round((1.0 - (disponibilidad_pct / 100.0)) * 525600.0, 2)
    cumple_99_99 = (fade_margin_db >= margen_req_99_99) and (disponibilidad_pct >= 99.99)

    evaluacion, recomendaciones = build_viability_assessment(
        request,
        nivel_rx_dbm,
        fade_margin_db,
        margen_req_99_99,
        disponibilidad_pct,
        cumple_99_99,
        inclinacion_mrad,
        alt_min_m,
        modo_mcs_alcanzable,
        capacidad_util_mbps,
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
        sensibilidad_rx_dbm=sensibilidad_efectiva_dbm,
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
