"""Endpoints REST para el cálculo de presupuesto RF (Link Budget), multitrayecto ITU-R, Multi-Salto y Multipunto (PMP)."""

from concurrent.futures import ThreadPoolExecutor
from typing import Any, Dict, List, Optional, Tuple
from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import Session

from app.api.v1.endpoints.elevation import compute_elevation_profile
from app.core.database import get_session
from app.core.security import require_permission
from app.domain.permissions import RADIO_MODULE_ACCESS
from app.infrastructure.database.models.antenna import Antenna
from app.infrastructure.database.models.radio import Radio
from app.api.v1.schemas.profile import ProfileRequest, ProfileResponse
from app.api.v1.schemas.rf import (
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
from app.domain.rf_math import (
    DEFAULT_MCS_PROFILE,
    EXTENDED_MCS_PROFILE_4096QAM,
    calculate_eirp_and_rx,
    calculate_itu_p530_multipath,
    evaluate_rf_budget,
    extract_entry_thresholds as _extract_entry_thresholds,
    resolve_rx_sensitivity_details as _resolve_rx_sensitivity_details,
)
from app.use_cases.rf_calculation.link_budget_facade import LinkBudgetFacade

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
    dependencies=[Depends(require_permission(RADIO_MODULE_ACCESS))],
)
def compute_rf_budget(
    request: RFBudgetRequest,
    session: Session = Depends(get_session),
) -> RFBudgetResponse:
    """Calcula el balance de potencia RF, disponibilidad ITU-R P.530-17 99.99% y modulación/throughput automático."""
    facade = LinkBudgetFacade(session=session)
    return facade.execute(request=request)


@router.post(
    "/chain-budget",
    response_model=ChainRFBudgetResponse,
    status_code=status.HTTP_200_OK,
    summary="Calcular balance RF y disponibilidad acumulada para cadena multi-salto",
    description=(
        "Evalúa cada salto individual y calcula la disponibilidad en serie extremo a extremo (producto "
        "de disponibilidades), tiempo fuera de servicio anual total y throughput cuello de botella."
    ),
    dependencies=[Depends(require_permission(RADIO_MODULE_ACCESS))],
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

    facade = LinkBudgetFacade(session=session)
    return facade.execute_chain(request=request)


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
    dependencies=[Depends(require_permission(RADIO_MODULE_ACCESS))],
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

    facade = LinkBudgetFacade(session=session)
    return facade.execute_pmp(request=request)
