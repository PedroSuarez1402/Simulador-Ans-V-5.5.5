"""Endpoints REST para el cálculo de presupuesto RF (Link Budget), multitrayecto ITU-R, Multi-Salto y Multipunto (PMP)."""

from concurrent.futures import ThreadPoolExecutor
from typing import Any, Dict, List, Optional, Tuple
from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import Session

from app.api.v1.endpoints.elevation import compute_elevation_profile
from app.core.database import get_session
from app.models.antenna import Antenna
from app.models.radio import Radio
from app.schemas.profile import ProfileRequest, ProfileResponse
from app.schemas.rf import (
    ChainRFBudgetRequest,
    ChainRFBudgetResponse,
    HopRFBudgetInput,
    HopRFBudgetResult,
    PmpBudgetRequest,
    PmpBudgetResponse,
    PmpCpeBudgetResult,
    PmpCpeInput,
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


@router.post(
    "/pmp-budget",
    response_model=PmpBudgetResponse,
    status_code=status.HTTP_200_OK,
    summary="Calcular simultáneamente perfiles topográficos, FSPL, Fade Margin y disponibilidad ITU-R para modo Multipunto (PMP)",
    description=(
        "Evalúa en paralelo todos los enlaces radiales entre una Estación Base (AP) y múltiples Suscriptores (CPEs), "
        "calculando para cada CPE su perfil topográfico DEM, despeje de Fresnel, FSPL, nivel RX, margen de "
        "desvanecimiento y disponibilidad ITU-R P.530-17."
    ),
)
def compute_pmp_rf_budget(
    request: PmpBudgetRequest,
    session: Session = Depends(get_session),
) -> PmpBudgetResponse:
    """Procesa simultáneamente una topología Multipunto Radial (AP -> múltiples CPEs)."""
    if not request.cpes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Debe suministrar al menos un suscriptor CPE para evaluar el sector Multipunto.",
        )

    ap = request.ap

    # 1. Resolver equipamiento del AP desde catálogo (si se indicaron IDs)
    db_ap_radio: Optional[Radio] = (
        session.get(Radio, ap.radio_id) if (session is not None and ap.radio_id is not None) else None
    )
    db_ap_antenna: Optional[Antenna] = (
        session.get(Antenna, ap.antenna_id) if (session is not None and ap.antenna_id is not None) else None
    )

    ap_gain_dbi = float(db_ap_antenna.ganancia_dbi) if db_ap_antenna is not None else float(ap.antenna_gain_dbi)

    # Pre-resolver equipamiento de CPEs en el hilo principal (evita compartir Session en hilos paralelos)
    cpe_radios: Dict[str, Optional[Radio]] = {}
    cpe_antennas: Dict[str, Optional[Antenna]] = {}
    for cpe in request.cpes:
        r_id = cpe.radio_id if cpe.radio_id is not None else ap.radio_id
        cpe_radios[cpe.cpe_id] = (
            session.get(Radio, r_id) if (session is not None and r_id is not None) else db_ap_radio
        )
        cpe_antennas[cpe.cpe_id] = (
            session.get(Antenna, cpe.antenna_id)
            if (session is not None and cpe.antenna_id is not None)
            else None
        )

    # 2. Calcular simultáneamente el perfil topográfico DEM + Fresnel para cada CPE
    def _build_cpe_profile(cpe_item: PmpCpeInput) -> ProfileResponse:
        prof_req = ProfileRequest(
            lat_a=ap.lat,
            lon_a=ap.lon,
            altura_a_m=ap.height_m,
            lat_b=cpe_item.lat,
            lon_b=cpe_item.lon,
            altura_b_m=cpe_item.height_m,
            frecuencia_ghz=ap.frecuencia_ghz,
            factor_k=ap.factor_k,
            samples=request.samples_per_cpe,
            provider=request.provider,
            suavizado=request.suavizado,
        )
        return compute_elevation_profile(prof_req)

    max_workers = min(8, max(1, len(request.cpes)))
    with ThreadPoolExecutor(max_workers=max_workers) as pool:
        profiles_list: List[ProfileResponse] = list(pool.map(_build_cpe_profile, request.cpes))

    # 3. Evaluar balance de potencia RF, margen de desvanecimiento e ITU-R P.530-17 para cada CPE
    cpe_results: List[PmpCpeBudgetResult] = []
    los_clear_count = 0
    comply_99_99_count = 0
    min_avail_pct = 100.0
    sum_capacity_mbps = 0.0

    for cpe, prof in zip(request.cpes, profiles_list):
        pts = prof.puntos or []
        elev_ap = float(pts[0].elevacion_terreno_m) if pts else 0.0
        elev_cpe = float(pts[-1].elevacion_terreno_m) if pts else 0.0

        alt_ap_amsl = elev_ap + float(ap.height_m)
        alt_cpe_amsl = elev_cpe + float(cpe.height_m)

        db_cpe_radio = cpe_radios.get(cpe.cpe_id)
        db_cpe_ant = cpe_antennas.get(cpe.cpe_id)

        cpe_gain_dbi = (
            float(db_cpe_ant.ganancia_dbi)
            if db_cpe_ant is not None
            else float(cpe.antenna_gain_dbi)
        )

        # Seleccionar mapa de sensibilidad y capacidad efectiva entre AP y CPE
        rx_map = (
            (db_cpe_radio.sensibilidad_rx_dbm if db_cpe_radio and db_cpe_radio.sensibilidad_rx_dbm else None)
            or (db_ap_radio.sensibilidad_rx_dbm if db_ap_radio and db_ap_radio.sensibilidad_rx_dbm else None)
        )

        tp_ap = float(db_ap_radio.throughput_gbps) if (db_ap_radio and db_ap_radio.throughput_gbps) else None
        tp_cpe = float(db_cpe_radio.throughput_gbps) if (db_cpe_radio and db_cpe_radio.throughput_gbps) else None
        eff_tp_gbps = (
            min(tp_ap, tp_cpe)
            if (tp_ap is not None and tp_cpe is not None)
            else (tp_cpe or tp_ap)
        )

        eff_dist_km = max(0.01, float(prof.distancia_total_km))
        sens_fallback = (
            float(cpe.sensibilidad_rx_dbm)
            if cpe.sensibilidad_rx_dbm is not None
            else float(ap.sensibilidad_rx_dbm)
        )

        rf_req = RFBudgetRequest(
            distancia_km=eff_dist_km,
            frecuencia_ghz=ap.frecuencia_ghz,
            potencia_tx_dbm=ap.potencia_tx_dbm,
            ganancia_antena_a_dbi=ap_gain_dbi,
            ganancia_antena_b_dbi=cpe_gain_dbi,
            perdidas_adicionales_db=ap.perdidas_adicionales_db,
            altitud_a_m=alt_ap_amsl,
            altitud_b_m=alt_cpe_amsl,
            sensibilidad_rx_dbm=sens_fallback,
            margen_disponibilidad_min_db=ap.margen_disponibilidad_min_db,
            ancho_canal_mhz=ap.ancho_canal_mhz,
            factor_k=ap.factor_k,
            radio_id=cpe.radio_id if cpe.radio_id is not None else ap.radio_id,
            sensibilidad_rx_map=rx_map,
            throughput_radio_gbps=eff_tp_gbps,
        )

        rf_res = evaluate_rf_budget(request=rf_req, session=session)

        obs_pts = int(prof.resumen_despeje.get("puntos_con_obstruccion", 0))
        min_clr = float(prof.resumen_despeje.get("despeje_minimo_terreno_m", 0.0))
        has_fresnel_warn = any(
            isinstance(p.status, str) and ("Fresnel" in p.status or p.status == "FRESNEL_WARNING")
            for p in pts
        )

        if obs_pts > 0:
            estado_los = "OBSTRUIDO"
        elif has_fresnel_warn:
            estado_los = "ADVERTENCIA_FRESNEL"
        else:
            estado_los = "DESPEJADO"
            los_clear_count += 1

        if rf_res.cumple_99_99 and obs_pts == 0:
            comply_99_99_count += 1

        if rf_res.disponibilidad_estimada_pct < min_avail_pct:
            min_avail_pct = rf_res.disponibilidad_estimada_pct

        sum_capacity_mbps += rf_res.capacidad_util_mbps

        cpe_results.append(
            PmpCpeBudgetResult(
                cpe_id=cpe.cpe_id,
                cpe_name=cpe.name.strip() or "CPE Suscriptor",
                ap_name=ap.name.strip() or "Estación Base (AP)",
                lat=cpe.lat,
                lon=cpe.lon,
                height_m=cpe.height_m,
                distancia_km=prof.distancia_total_km,
                azimut_ap_cpe_deg=prof.azimut_ab_deg,
                azimut_cpe_ap_deg=prof.azimut_ba_deg,
                despeje_minimo_m=round(min_clr, 2),
                puntos_obstruidos=obs_pts,
                estado_los=estado_los,
                fspl_db=rf_res.fspl_db,
                eirp_ap_dbm=rf_res.eirp_a_dbm,
                nivel_rx_dbm=rf_res.nivel_rx_dbm,
                sensibilidad_rx_dbm=rf_res.sensibilidad_rx_dbm,
                fade_margin_db=rf_res.fade_margin_db,
                margen_requerido_99_99_db=rf_res.margen_requerido_99_99_db,
                disponibilidad_itu_pct=rf_res.disponibilidad_estimada_pct,
                tiempo_fuera_servicio_min_anual=rf_res.tiempo_fuera_servicio_min_anual,
                cumple_99_99=rf_res.cumple_99_99,
                modulacion_alcanzable=rf_res.modulacion_alcanzable,
                modo_mcs_alcanzable=rf_res.modo_mcs_alcanzable,
                capacidad_util_mbps=rf_res.capacidad_util_mbps,
                profile=prof,
                budget=rf_res,
            )
        )

    total_cpes = len(cpe_results)
    avg_cap = round(sum_capacity_mbps / total_cpes, 1) if total_cpes > 0 else 0.0
    eff_min_avail = round(min_avail_pct, 4) if total_cpes > 0 else 0.0

    if comply_99_99_count == total_cpes and los_clear_count == total_cpes:
        eval_sector = (
            f"SECTOR PMP CERTIFICADO: {total_cpes}/{total_cpes} suscriptores con línea de vista despejada "
            f"y disponibilidad >= 99.99% ITU-R P.530-17. Capacidad media por CPE: {avg_cap} Mbps."
        )
    else:
        eval_sector = (
            f"SECTOR PMP PARCIAL: {comply_99_99_count}/{total_cpes} CPEs cumplen 99.99% ITU-R "
            f"y {los_clear_count}/{total_cpes} presentan LOS despejada. Disponibilidad mínima en el sector: {eff_min_avail:.4f}%."
        )

    return PmpBudgetResponse(
        ap_name=ap.name.strip() or "Estación Base (AP)",
        total_cpes=total_cpes,
        cpes_despejados_los=los_clear_count,
        cpes_cumplen_99_99=comply_99_99_count,
        disponibilidad_minima_pct=eff_min_avail,
        capacidad_promedio_mbps=avg_cap,
        evaluacion_sector=eval_sector,
        results=cpe_results,
    )
