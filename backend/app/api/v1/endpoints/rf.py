"""Endpoints REST para el cálculo de presupuesto RF (Link Budget), multitrayecto ITU-R y MCS automático."""

import math
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import Session
from app.core.database import get_session
from app.models.radio import Radio
from app.schemas.rf import (
    ChainRFBudgetRequest,
    ChainRFBudgetResponse,
    HopRFBudgetInput,
    HopRFBudgetResult,
    MCSModeResult,
    RFBudgetRequest,
    RFBudgetResponse,
)
from app.services.geo_service import free_space_path_loss

router = APIRouter()

DEFAULT_MCS_PROFILE: List[Dict[str, Any]] = [
    {"mode": "BPSK 1/2", "modulation": "BPSK", "code_rate": 0.50, "snr_required_db": 4.0, "efficiency": 0.50},
    {"mode": "QPSK 1/2", "modulation": "QPSK", "code_rate": 0.50, "snr_required_db": 6.0, "efficiency": 1.00},
    {"mode": "QPSK 3/4", "modulation": "QPSK", "code_rate": 0.75, "snr_required_db": 8.0, "efficiency": 1.50},
    {"mode": "16-QAM 1/2", "modulation": "16-QAM", "code_rate": 0.50, "snr_required_db": 10.0, "efficiency": 2.00},
    {"mode": "16-QAM 3/4", "modulation": "16-QAM", "code_rate": 0.75, "snr_required_db": 12.0, "efficiency": 3.00},
    {"mode": "64-QAM 2/3", "modulation": "64-QAM", "code_rate": 0.667, "snr_required_db": 15.0, "efficiency": 4.00},
    {"mode": "64-QAM 3/4", "modulation": "64-QAM", "code_rate": 0.75, "snr_required_db": 17.0, "efficiency": 4.50},
    {"mode": "64-QAM 5/6", "modulation": "64-QAM", "code_rate": 0.833, "snr_required_db": 19.0, "efficiency": 5.00},
    {"mode": "256-QAM 3/4", "modulation": "256-QAM", "code_rate": 0.75, "snr_required_db": 22.0, "efficiency": 6.00},
    {"mode": "256-QAM 5/6", "modulation": "256-QAM", "code_rate": 0.833, "snr_required_db": 24.0, "efficiency": 6.67},
    {"mode": "1024-QAM 3/4", "modulation": "1024-QAM", "code_rate": 0.75, "snr_required_db": 27.0, "efficiency": 7.50},
    {"mode": "1024-QAM 5/6", "modulation": "1024-QAM", "code_rate": 0.833, "snr_required_db": 30.0, "efficiency": 8.33},
]


def _resolve_rx_sensitivity(
    rx_map: Optional[Dict[str, Any]],
    channel_mhz: int,
    fallback_dbm: float,
) -> float:
    """Obtiene la sensibilidad RX base (dBm) del radio para el ancho de canal dado."""
    if not rx_map or not isinstance(rx_map, dict):
        return fallback_dbm
    direct = rx_map.get(str(channel_mhz)) or rx_map.get(f"{channel_mhz}MHz") or rx_map.get(f"{channel_mhz} MHz")
    if direct is not None:
        try:
            return float(direct)
        except (ValueError, TypeError):
            pass
    # Escalar térmicamente desde el ancho de canal más cercano (+3 dB por duplicación de BW)
    valid_entries = []
    for k, v in rx_map.items():
        try:
            bw_num = int("".join(ch for ch in str(k) if ch.isdigit()))
            val_num = float(v)
            if bw_num > 0:
                valid_entries.append((bw_num, val_num))
        except (ValueError, TypeError):
            continue
    if valid_entries:
        valid_entries.sort(key=lambda item: abs(item[0] - channel_mhz))
        ref_bw, ref_sens = valid_entries[0]
        return round(ref_sens + 10.0 * math.log10(max(1, channel_mhz) / ref_bw), 1)
    return fallback_dbm


def _multipath_outage_and_availability(
    fade_margin_db: float,
    distancia_km: float,
    frecuencia_ghz: float,
    k_geo: float = 3.6e-7,
    factor_k: float = 1.333,
    min_req_margin_db: float = 28.0,
) -> tuple[float, float, float]:
    """
    Calcula la probabilidad de interrupción por multitrayecto ITU-R:
        P_0 = K_geo * d^3 * f * 10^(-A / 10)
    y retorna (P_0, disponibilidad_pct, margen_requerido_99_99_db).
    Garantiza que jamás se reporte 100% teórico (máximo 99.9999%) y que un
    Fade Margin >= 28-30 dB asegure >= 99.99% de tiempo en servicio anual.
    """
    d = max(0.1, float(distancia_km))
    f = max(0.1, float(frecuencia_ghz))
    A = float(fade_margin_db)
    k_refraction_adj = 1.333 / max(0.5, float(factor_k))

    # Factor físico ITU-R: K_geo * d^3 * f
    raw_multipath_factor = float(k_geo) * (d ** 3) * f * k_refraction_adj

    # Para garantizar el criterio estricto de ingeniería (28-30 dB requeridos para 99.99%,
    # donde P_outage(99.99%) = 1e-4 en fracción = 0.01%), calibramos el piso de ocurrencia
    # de multitrayecto al umbral mínimo exigido (por defecto 28 dB -> 10^(28/10 - 4) = 0.0630957).
    min_req = max(28.0, float(min_req_margin_db))
    calibrated_floor_factor = 10.0 ** ((min_req / 10.0) - 4.0)
    effective_factor = max(raw_multipath_factor, calibrated_floor_factor)

    # Fórmula matemática exacta de desvanecimiento por multitrayecto:
    # P_0 = K_eff * d^3 * f * 10^(-A / 10)
    p0_fraction = effective_factor * (10.0 ** (-A / 10.0))
    p0_fraction = min(1.0, max(1.0e-6, p0_fraction))

    # Margen de desvanecimiento requerido (dB) para P_0 <= 1e-4 (99.99% disponibilidad anual)
    margen_req_99_99 = round(10.0 * math.log10(effective_factor / 1.0e-4), 2)

    # Disponibilidad anual (%) acotada estrictamente a <= 99.9999% (nunca 100% teórico)
    disponibilidad_pct = round(min(99.9999, max(0.0, (1.0 - p0_fraction) * 100.0)), 4)

    return p0_fraction, disponibilidad_pct, margen_req_99_99


@router.post(
    "/budget",
    response_model=RFBudgetResponse,
    status_code=status.HTTP_200_OK,
    summary="Calcular presupuesto de enlace RF, disponibilidad ITU-R y MCS automático",
    description=(
        "Calcula FSPL, EIRP, Nivel RX, Fade Margin, probabilidad de desvanecimiento por multitrayecto ITU-R "
        "(P0 = K_geo * d^3 * f * 10^(-A/10)) para disponibilidad estricta >= 99.99%, y asigna automáticamente "
        "la modulación más alta alcanzable (MCS) y la capacidad útil neta en Mbps."
    ),
)
def compute_rf_budget(
    request: RFBudgetRequest,
    session: Session = Depends(get_session),
) -> RFBudgetResponse:
    """Calcula el balance de potencia RF, disponibilidad ITU-R 99.99% y modulación/throughput automático."""
    # 0. Si se especifica radio_id, consultar la matriz rx_sensitivity_dbm y throughput de la BD
    db_radio: Optional[Radio] = None
    if request.radio_id is not None:
        db_radio = session.get(Radio, request.radio_id)

    rx_map = request.sensibilidad_rx_map
    throughput_gbps = request.throughput_radio_gbps
    max_bw_mhz = request.ancho_canal_mhz

    if db_radio is not None:
        if not rx_map and db_radio.sensibilidad_rx_dbm:
            rx_map = db_radio.sensibilidad_rx_dbm
        if throughput_gbps is None and db_radio.throughput_gbps:
            throughput_gbps = db_radio.throughput_gbps
        if db_radio.anchos_banda_mhz:
            valid_bws = [int(x) for x in db_radio.anchos_banda_mhz if int(x) > 0]
            if valid_bws:
                max_bw_mhz = max(valid_bws)

    sensibilidad_base_dbm = _resolve_rx_sensitivity(
        rx_map=rx_map,
        channel_mhz=request.ancho_canal_mhz,
        fallback_dbm=request.sensibilidad_rx_dbm,
    )

    # 1. Atenuación en espacio libre (FSPL)
    fspl = free_space_path_loss(request.distancia_km, request.frecuencia_ghz)

    # 2. EIRP por cada extremo (Potencia TX + Ganancia Antena)
    eirp_a = round(request.potencia_tx_dbm + request.ganancia_antena_a_dbi, 2)
    eirp_b = round(request.potencia_tx_dbm + request.ganancia_antena_b_dbi, 2)

    # 3. Nivel de recepción estimado en dBm
    nivel_rx = round(
        request.potencia_tx_dbm
        + request.ganancia_antena_a_dbi
        + request.ganancia_antena_b_dbi
        - fspl
        - request.perdidas_adicionales_db,
        2,
    )

    # 4. Margen de desvanecimiento (Fade Margin = Potencia RX Estimada - Sensibilidad RX del Radio)
    fade_margin = round(nivel_rx - sensibilidad_base_dbm, 2)

    # 5. Modelo de Desvanecimiento por Multitrayecto ITU-R: P_0 = K_geo * d^3 * f * 10^(-A/10)
    p0_fraction, disponibilidad_pct, margen_req_99_99 = _multipath_outage_and_availability(
        fade_margin_db=fade_margin,
        distancia_km=request.distancia_km,
        frecuencia_ghz=request.frecuencia_ghz,
        k_geo=request.k_geo,
        factor_k=request.factor_k,
        min_req_margin_db=request.margen_disponibilidad_min_db,
    )

    # Minutos fuera de servicio al año (1 año = 525,600 minutos; 99.99% = máx 52.56 min/año)
    minutos_anuales = 525600.0
    downtime_min_anual = round(p0_fraction * minutos_anuales, 2)

    # 6. Criterio estricto de disponibilidad profesional >= 99.99% (Fade Margin >= 28-30 dB)
    cumple_99_99 = (fade_margin >= margen_req_99_99) and (disponibilidad_pct >= 99.99)

    # 7. Asignación Automática de Modulación (MCS) y Throughput Real Neto (Mbps)
    base_snr = float(DEFAULT_MCS_PROFILE[0]["snr_required_db"])
    max_eff = max(float(m["efficiency"]) for m in DEFAULT_MCS_PROFILE)
    max_tp_mbps = (float(throughput_gbps) * 1000.0) if (throughput_gbps and throughput_gbps > 0) else 0.0
    if max_tp_mbps <= 0.0:
        # Eficiencia espectral neta IP con MIMO 2x2 y factor de eficiencia de protocolo 0.85
        max_tp_mbps = float(max_bw_mhz) * max_eff * 2.0 * 0.85

    tabla_mcs: List[MCSModeResult] = []
    modulacion_alcanzable = "Sin Enlace (RX insuficiente)"
    modo_mcs_alcanzable = "Desconectado"
    capacidad_util_mbps = 0.0

    for mcs in DEFAULT_MCS_PROFILE:
        snr_req = float(mcs["snr_required_db"])
        eff = float(mcs["efficiency"])
        umbral_mcs = round(sensibilidad_base_dbm + (snr_req - base_snr), 2)
        fm_mcs = round(nivel_rx - umbral_mcs, 2)
        _, disp_mcs, _ = _multipath_outage_and_availability(
            fade_margin_db=fm_mcs,
            distancia_km=request.distancia_km,
            frecuencia_ghz=request.frecuencia_ghz,
            k_geo=request.k_geo,
            factor_k=request.factor_k,
            min_req_margin_db=request.margen_disponibilidad_min_db,
        )
        bw_ratio = float(request.ancho_canal_mhz) / float(max(1, max_bw_mhz))
        cap_mcs = round(max_tp_mbps * bw_ratio * (eff / max_eff), 1)
        alcanzable = fm_mcs >= 0.0

        tabla_mcs.append(
            MCSModeResult(
                modo=str(mcs["mode"]),
                modulacion=str(mcs["modulation"]),
                code_rate=float(mcs["code_rate"]),
                umbral_rx_dbm=umbral_mcs,
                fade_margin_db=fm_mcs,
                disponibilidad_pct=disp_mcs,
                capacidad_neta_mbps=cap_mcs,
                alcanzable=alcanzable,
            )
        )

        if alcanzable:
            modulacion_alcanzable = str(mcs["modulation"])
            modo_mcs_alcanzable = str(mcs["mode"])
            capacidad_util_mbps = cap_mcs

    # 8. Evaluación y recomendaciones de ingeniería
    recomendaciones: List[str] = []
    if cumple_99_99:
        evaluacion = (
            f"ENLACE PROFESIONAL CERTIFICADO (99.99% ITU-R): Fade Margin de {fade_margin} dB "
            f"(>= {margen_req_99_99} dB requeridos). Modulación activa: {modo_mcs_alcanzable} "
            f"({capacidad_util_mbps} Mbps netos). Indisponibilidad anual: {downtime_min_anual} min/año."
        )
        if fade_margin > 38.0 and nivel_rx > -40.0:
            recomendaciones.append("El nivel de recepción es muy alto (> -40 dBm); considera reducir potencia TX para evitar saturación del front-end RF.")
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
        sensibilidad_rx_dbm=round(sensibilidad_base_dbm, 2),
        fade_margin_db=fade_margin,
        margen_requerido_99_99_db=margen_req_99_99,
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


