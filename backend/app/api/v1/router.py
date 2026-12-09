"""Enrutador central de la API v1.

Agrupa todos los sub-enrutadores de endpoints modulares:
autenticación híbrida corporativa, catálogos, topografía, arborización, importación KMZ y presupuesto RF.
"""

from fastapi import APIRouter
from app.api.v1.endpoints import (
    antennas,
    auth,
    canopy,
    catalog,
    elevation,
    geo,
    import_export,
    projects,
    radios,
    report,
    rf,
)

api_router = APIRouter()

# Rutas de sesión/identidad SSO y configuración pública
api_router.include_router(auth.router, prefix="/auth", tags=["Autenticación Corporativa"])

# Registro de rutas de equipos y catálogos (permisos granulares por endpoint)
api_router.include_router(
    radios.router,
    prefix="/radios",
    tags=["Radios"],
)
api_router.include_router(
    antennas.router,
    prefix="/antennas",
    tags=["Antenas"],
)
api_router.include_router(
    catalog.router,
    prefix="/catalog",
    tags=["Catálogo"],
)
api_router.include_router(
    projects.router,
    prefix="/projects",
    tags=["Proyectos"],
)

# Registro de rutas de cálculo de ingeniería de enlace, interoperabilidad y reportes ejecutivos
api_router.include_router(
    elevation.router,
    prefix="/elevation",
    tags=["Topografía y Elevación"],
)
api_router.include_router(
    geo.router,
    prefix="/geo",
    tags=["Geodesia y Extensión de Terreno"],
)

api_router.include_router(
    canopy.router,
    prefix="/canopy",
    tags=["Arborización y Obstáculos"],
)
api_router.include_router(
    rf.router,
    prefix="/rf",
    tags=["Presupuesto RF y Disponibilidad"],
)
api_router.include_router(
    report.router,
    prefix="/report",
    tags=["Reporte Ejecutivo PDF y BOM"],
)
api_router.include_router(
    import_export.router,
    prefix="/import",
    tags=["Importación e Interoperabilidad"],
)
