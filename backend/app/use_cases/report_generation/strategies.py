"""Patrón Strategy (Estrategia) para la Generación de Reportes PDF.

Implementaciones concretas de `ReportStrategy` (definida en `app/domain/interfaces.py`):
- `PTPReportStrategy`: Reporte Ejecutivo de Instalación punto a punto (1 salto, formato LINKPlanner).
- `MultiHopReportStrategy`: Reporte Ejecutivo de cadena multisalto consecutiva (A -> B -> C...).
- `PMPReportStrategy`: Reporte Ejecutivo de sector Punto a Multipunto radial (1 AP -> N CPEs).
- `ReportGeneratorContext` y `resolve_report_strategy`: Seleccionan y ejecutan la estrategia según la topología.
"""

from __future__ import annotations

from typing import Optional, Union

from sqlmodel import Session

from app.api.v1.schemas.report import ChainInstallationReportRequest, InstallationReportRequest
from app.api.v1.schemas.rf import RFBudgetRequest
from app.domain.entities import TopologyKind
from app.domain.interfaces import ReportStrategy
from app.domain.rf_math import (
    default_rx_sensitivity_for_bw,
    evaluate_rf_budget,
    haversine_distance,
    resolve_antenna_gain_dbi,
)
from app.infrastructure.reporting.pdf_canvas import (
    generate_chain_installation_report_pdf,
    generate_installation_report_pdf,
)
from app.infrastructure.repositories.equipment_repository import SQLModelEquipmentRepository


class PTPReportStrategy(ReportStrategy):
    """Estrategia concreta para generar el reporte PDF de un radioenlace Punto a Punto (PTP)."""

    def __init__(self, session: Optional[Session] = None) -> None:
        self.session = session
        self.equipment_repo = SQLModelEquipmentRepository(session)

    @property
    def topology_kind(self) -> TopologyKind:
        return TopologyKind.PTP

    def generate(self, request: InstallationReportRequest, **kwargs) -> bytes:
        """Resuelve los equipos en BD, evalúa el presupuesto RF y genera el PDF PTP."""
        radio_a, radio_b, antenna_a, antenna_b = self.equipment_repo.resolve_pair(
            radio_a_id=request.radio_a_id,
            radio_b_id=request.radio_b_id,
            antenna_a_id=request.antenna_a_id,
            antenna_b_id=request.antenna_b_id,
            symmetric=request.symmetric,
        )

        dist_km = haversine_distance(request.lat_a, request.lon_a, request.lat_b, request.lon_b)
        if dist_km <= 0.001 and request.puntos and len(request.puntos) > 1:
            dist_km = float(request.puntos[-1].distancia_km)

        gain_a = resolve_antenna_gain_dbi(antenna_a, request.frecuencia_ghz, fallback_gain_dbi=28.0)
        gain_b = (
            resolve_antenna_gain_dbi(antenna_b, request.frecuencia_ghz, fallback_gain_dbi=gain_a)
            if antenna_b
            else gain_a
        )

        elev_a_m = float(request.puntos[0].elevacion_terreno_m) if request.puntos else 632.0
        elev_b_m = float(request.puntos[-1].elevacion_terreno_m) if request.puntos else 265.0

        rf_req = RFBudgetRequest(
            distancia_km=max(0.1, dist_km),
            frecuencia_ghz=request.frecuencia_ghz,
            ancho_canal_mhz=request.ancho_canal_mhz,
            potencia_tx_dbm=request.potencia_tx_dbm,
            ganancia_antena_a_dbi=gain_a,
            ganancia_antena_b_dbi=gain_b,
            perdidas_adicionales_db=request.perdidas_adicionales_db,
            altitud_a_m=elev_a_m + float(request.height_a_m),
            altitud_b_m=elev_b_m + float(request.height_b_m),
            sensibilidad_rx_dbm=default_rx_sensitivity_for_bw(request.ancho_canal_mhz),
            margen_disponibilidad_min_db=request.margen_disponibilidad_min_db,
            factor_k=request.factor_k,
            radio_id=request.radio_a_id,
        )
        budget_res = evaluate_rf_budget(request=rf_req, db_radio=radio_a)
        budget_data = budget_res.model_dump() if hasattr(budget_res, "model_dump") else dict(budget_res)

        return generate_installation_report_pdf(
            request=request,
            radio_a=radio_a,
            radio_b=radio_b,
            antenna_a=antenna_a,
            antenna_b=antenna_b,
            budget_data=budget_data,
        )


class MultiHopReportStrategy(ReportStrategy):
    """Estrategia concreta para generar el reporte PDF de una red Multisalto Lineal (A -> B -> C...)."""

    def __init__(self, session: Optional[Session] = None) -> None:
        self.session = session

    @property
    def topology_kind(self) -> TopologyKind:
        return TopologyKind.MULTIHOP

    def generate(self, request: ChainInstallationReportRequest, **kwargs) -> bytes:
        """Genera el reporte PDF consolidado para una cadena multisalto consecutiva."""
        return generate_chain_installation_report_pdf(request=request, session=self.session)


class PMPReportStrategy(ReportStrategy):
    """Estrategia concreta para generar el reporte PDF de una topología Punto a Multipunto (PMP Radial)."""

    def __init__(self, session: Optional[Session] = None) -> None:
        self.session = session

    @property
    def topology_kind(self) -> TopologyKind:
        return TopologyKind.PMP

    def generate(self, request: ChainInstallationReportRequest, **kwargs) -> bytes:
        """Asegura el contexto semántico PMP y genera el reporte PDF radial multipunto."""
        proj_lower = (request.project_name or "").lower()
        if "pmp" not in proj_lower and "sector" not in proj_lower and "multipunto" not in proj_lower:
            request = request.model_copy(
                update={"project_name": f"{request.project_name.strip()} (Sector PMP)"}
            )
        return generate_chain_installation_report_pdf(request=request, session=self.session)


class ReportGeneratorContext:
    """Contexto ejecutor del Patrón Strategy para la generación de reportes PDF."""

    def __init__(self, strategy: ReportStrategy) -> None:
        self.strategy = strategy

    def set_strategy(self, strategy: ReportStrategy) -> None:
        self.strategy = strategy

    def execute_generation(
        self,
        request: Union[InstallationReportRequest, ChainInstallationReportRequest],
    ) -> bytes:
        return self.strategy.generate(request)


def resolve_report_strategy(
    request: Union[InstallationReportRequest, ChainInstallationReportRequest],
    session: Optional[Session] = None,
) -> ReportStrategy:
    """Infiere y retorna la estrategia concreta (`PTPReportStrategy`, `MultiHopReportStrategy` o `PMPReportStrategy`)."""
    if isinstance(request, InstallationReportRequest):
        return PTPReportStrategy(session=session)

    is_pmp = (
        any(h.site_from_name == request.hops[0].site_from_name for h in request.hops[1:])
        if len(request.hops) > 1
        else False
    )
    proj_lower = (request.project_name or "").lower()
    if "pmp" in proj_lower or "sector" in proj_lower or "multipunto" in proj_lower:
        is_pmp = True

    if is_pmp:
        return PMPReportStrategy(session=session)
    return MultiHopReportStrategy(session=session)


class ReportStrategyFactory:
    """Fábrica selectora de estrategia de reporte PDF según el tipo de solicitud y topología."""

    @staticmethod
    def resolve(
        request: Union[InstallationReportRequest, ChainInstallationReportRequest],
        session: Optional[Session] = None,
    ) -> ReportStrategy:
        return resolve_report_strategy(request=request, session=session)
