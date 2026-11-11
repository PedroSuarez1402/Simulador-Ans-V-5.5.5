"""Capa de Casos de Uso / Aplicación (Clean Architecture / DDD).

Orquesta los flujos de aplicación combinando entidades de dominio e infraestructura:
- `auth`: Autenticación híbrida corporativa (Google OIDC + contraseña local).
- `rf_calculation`: Patrón Facade (`LinkBudgetFacade`) para cálculo de enlaces y perfiles.
- `report_generation`: Patrón Strategy (`PTPReportStrategy`, `MultiHopReportStrategy`, `PMPReportStrategy`) para reportes PDF.
"""

from app.use_cases.report_generation import (
    MultiHopReportStrategy,
    PMPReportStrategy,
    PTPReportStrategy,
    ReportGeneratorContext,
    ReportStrategyFactory,
    resolve_report_strategy,
)
from app.use_cases.rf_calculation import LinkBudgetFacade

__all__ = [
    "LinkBudgetFacade",
    "MultiHopReportStrategy",
    "PMPReportStrategy",
    "PTPReportStrategy",
    "ReportGeneratorContext",
    "ReportStrategyFactory",
    "resolve_report_strategy",
]
