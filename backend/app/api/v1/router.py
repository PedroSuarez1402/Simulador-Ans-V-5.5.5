"""Enrutador central de la API v1.

Agrupa todos los sub-enrutadores de endpoints modulares:
autenticación híbrida corporativa, catálogos, topografía, arborización, importación KMZ y presupuesto RF.
"""

from fastapi import APIRouter, Depends
from app.api.v1.endpoints import (
    antennas,
    auth,
    canopy,
    catalog,
    elevation,
    geo,
    import_export,
    radios,
    report,
    rf,
)
from app.core.security import get_current_user

api_router = APIRouter()

# Rutas públicas y de gestión de sesión (OAuth 2.0 Google Workspace + Login Tradicional + JWT)
api_router.include_router(auth.router, prefix="/auth", tags=["Autenticación Corporativa"])

# Dependencia común para exigir sesión corporativa activa en la calculadora y biblioteca RF
protected_deps = [Depends(get_current_user)]

# Registro de rutas protegidas de equipos y catálogos
api_router.include_router(
    radios.router,
    prefix="/radios",
    tags=["Radios"],
    dependencies=protected_deps,
)
api_router.include_router(
    antennas.router,
    prefix="/antennas",
    tags=["Antenas"],
    dependencies=protected_deps,
)
api_router.include_router(
    catalog.router,
    prefix="/catalog",
    tags=["Catálogo"],
    dependencies=protected_deps,
)

# Registro de rutas protegidas de cálculo de ingeniería de enlace, interoperabilidad y reportes ejecutivos
api_router.include_router(
    elevation.router,
    prefix="/elevation",
    tags=["Topografía y Elevación"],
    dependencies=protected_deps,
)
api_router.include_router(
    geo.router,
    prefix="/geo",
    tags=["Geodesia y Extensión de Terreno"],
    dependencies=protected_deps,
)

api_router.include_router(
    canopy.router,
    prefix="/canopy",
    tags=["Arborización y Obstáculos"],
    dependencies=protected_deps,
)
api_router.include_router(
    rf.router,
    prefix="/rf",
    tags=["Presupuesto RF y Disponibilidad"],
    dependencies=protected_deps,
)
api_router.include_router(
    report.router,
    prefix="/report",
    tags=["Reporte Ejecutivo PDF y BOM"],
    dependencies=protected_deps,
)
api_router.include_router(
    import_export.router,
    prefix="/import",
    tags=["Importación e Interoperabilidad"],
    dependencies=protected_deps,
)
