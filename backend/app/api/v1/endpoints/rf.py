"""Endpoints REST para el cálculo de presupuesto RF (Link Budget), multitrayecto ITU-R y MCS automático."""

from typing import Any, Dict, List, Optional, Tuple
from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import Session

from app.core.database import get_session
from app.schemas.rf import (
    ChainRFBudgetRequest,
    ChainRFBudgetResponse,
    HopRFBudgetInput,
    HopRFBudgetResult,
    RFBudgetRequest,
    RFBudgetResponse,
)
from app.services.rf_service import (
    DEFAULT_MCS_PROFILE,
    EXTENDED_MCS_PROFILE_4096QAM,
    calculate_eirp_and_rx,
    calculate_itu_p530_multipath,
    evaluate_rf_budget,
    extract_entry_thresholds as _extract_entry_thresholds,
    resolve_rx_sensitivity_details as _resolve_rx_sensitivity_details,
)

router = APIRouter()


def _resolve_rx_sensitivity(
    rx_map: Optional[Dict[str, Any]],
    channel_mhz: int,
    fallback_dbm: float,
) -> float:
    """Obtiene la sensibilidad RX base (mcs_min en dBm) del radio para el ancho de canal dado."""
    mcs_min, _, _ = _resolve_rx_sensitivity_details(rx_map, channel_mhz, fallback_dbm)
    return mcs_min


def _multipath_outage_and_availability(
    fade_margin_db: float,
    distancia_km: float,
    frecuencia_ghz: float,
    k_geo: float = 3.6e-7,
    factor_k: float = 1.333,
    min_req_margin_db: float = 27.28,
    altitud_a_m: float = 657.0,
    altitud_b_m: float = 335.0,
) -> Tuple[float, float, float]:
    """Calcula la probabilidad de interrupción por multitrayecto ITU-R P.530-17."""
    p0_fraction, disponibilidad_pct, margen_req_99_99, _, _ = calculate_itu_p530_multipath(
        fade_margin_db=fade_margin_db,
        distancia_km=distancia_km,
        frecuencia_ghz=frecuencia_ghz,
        altitud_a_m=altitud_a_m,
        altitud_b_m=altitud_b_m,
        k_geo=k_geo,
        factor_k=factor_k,
        min_req_margin_db=min_req_margin_db,
        has_explicit_heights=True,
    )
    return p0_fraction, disponibilidad_pct, margen_req_99_99


@router.post(
    "/budget",
    response_model=RFBudgetResponse,
    status_code=status.HTTP_200_OK,
    summary="Calcular presupuesto de enlace RF, disponibilidad ITU-R P.530-17 y MCS automático",
    description=(
        "Calcula FSPL, EIRP (descontando pérdidas de cable TX), Nivel RX, Fade Margin, probabilidad de "
        "desvanecimiento por multitrayecto ITU-R P.530-17 con corrección de inclinación y altitud AMSL "
        "((1 + |epsilon_p|)^(-1.29) * 10^(-0.00089 * h_L)), y asigna dinámicamente la matriz de modulación (MCS 0 a MCS 13)."
    ),
)
def compute_rf_budget(
    request: RFBudgetRequest,
    session: Session = Depends(get_session),
) -> RFBudgetResponse:
    """Calcula el balance de potencia RF, disponibilidad ITU-R P.530-17 99.99% y modulación/throughput automático."""
    return evaluate_rf_budget(request=request, session=session)


@router.post(
    "/chain-budget",
    response_model=ChainRFBudgetResponse,
    status_code=status.HTTP_200_OK,
    summary="Calcular balance RF y disponibilidad acumulada para cadena multi-salto",
    description=(
        "Evalúa cada salto individual y calcula la disponibilidad en serie extremo a extremo (producto "
        "de disponibilidades), tiempo fuera de servicio anual total y throughput cuello de botella."
    ),
)
def compute_chain_rf_budget(
    request: ChainRFBudgetRequest,
    session: Session = Depends(get_session),
) -> ChainRFBudgetResponse:
    """Calcula el balance RF compuesto y disponibilidad acumulada para una cadena multi-salto."""
    if not request.hops:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="La cadena debe contener al menos un salto para calcular presupuesto RF.",
        )

    hop_results: List[HopRFBudgetResult] = []
    total_dist_km = 0.0
    cum_avail_fraction = 1.0
    total_downtime_min = 0.0
    min_capacity_mbps = float("inf")
    all_comply = True

    for h_in in request.hops:
        single_req = RFBudgetRequest(
            distancia_km=h_in.distancia_km,
            frecuencia_ghz=h_in.frecuencia_ghz,
            potencia_tx_dbm=h_in.potencia_tx_dbm,
            ganancia_antena_a_dbi=h_in.ganancia_antena_a_dbi,
            ganancia_antena_b_dbi=h_in.ganancia_antena_b_dbi,
            perdidas_adicionales_db=h_in.perdidas_adicionales_db,
            perdida_cable_a_db=h_in.perdida_cable_a_db,
            perdida_cable_b_db=h_in.perdida_cable_b_db,
            perdida_exceso_db=h_in.perdida_exceso_db,
            altitud_a_m=h_in.altitud_a_m,
            altitud_b_m=h_in.altitud_b_m,
            sensibilidad_rx_dbm=h_in.sensibilidad_rx_dbm,
            margen_disponibilidad_min_db=h_in.margen_disponibilidad_min_db,
            ancho_canal_mhz=h_in.ancho_canal_mhz,
            factor_k=h_in.factor_k,
            k_geo=h_in.k_geo,
            radio_id=h_in.radio_id,
            sensibilidad_rx_map=h_in.sensibilidad_rx_map,
            throughput_radio_gbps=h_in.throughput_radio_gbps,
        )

        b_res = compute_rf_budget(single_req, session=session)
        total_dist_km += b_res.distancia_km
        cum_avail_fraction *= (b_res.disponibilidad_estimada_pct / 100.0)
        total_downtime_min += b_res.tiempo_fuera_servicio_min_anual
        if b_res.capacidad_util_mbps < min_capacity_mbps:
            min_capacity_mbps = b_res.capacidad_util_mbps
        if not b_res.cumple_99_99:
            all_comply = False

        hop_results.append(
            HopRFBudgetResult(
                hop_index=h_in.hop_index,
                site_from_name=h_in.site_from_name,
                site_to_name=h_in.site_to_name,
                budget=b_res,
            )
        )

    cum_avail_pct = round(cum_avail_fraction * 100.0, 4)
    cumple_global = all_comply and (cum_avail_pct >= 99.99)
    eff_cap = round(min_capacity_mbps, 1) if min_capacity_mbps != float("inf") else 0.0

    if cumple_global:
        eval_global = (
            f"CADENA MULTI-SALTO CERTIFICADA (99.99% ITU-R): {len(request.hops)} saltos consecutivos "
            f"con distancia acumulada de {total_dist_km:.2f} km. Disponibilidad compuesta extremo a extremo: "
            f"{cum_avail_pct:.4f}% ({total_downtime_min:.1f} min/año fuera de servicio). "
            f"Capacidad útil garantizada (cuello de botella): {eff_cap} Mbps."
        )
    else:
        eval_global = (
            f"CADENA MULTI-SALTO DEGRADADA: Disponibilidad compuesta {cum_avail_pct:.4f}% "
            f"({total_downtime_min:.1f} min/año fuera de servicio). Capacidad cuello de botella: {eff_cap} Mbps. "
            f"Se requiere reforzar margen de desvanecimiento en saltos críticos para alcanzar 99.99% E2E."
        )

    return ChainRFBudgetResponse(
        total_hops=len(request.hops),
        distancia_total_km=round(total_dist_km, 3),
        disponibilidad_acumulada_pct=cum_avail_pct,
        tiempo_fuera_servicio_total_min_anual=round(total_downtime_min, 1),
        capacidad_cuello_botella_mbps=eff_cap,
        cumple_99_99_global=cumple_global,
        evaluacion_global=eval_global,
        hops=hop_results,
    )
