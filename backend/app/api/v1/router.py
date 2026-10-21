"""Enrutador central de la API v1.

Agrupa todos los sub-enrutadores de endpoints modulares:
catálogos, topografía, arborización y presupuesto RF.
"""

from fastapi import APIRouter
from app.api.v1.endpoints import antennas, canopy, catalog, elevation, radios, report, rf

api_router = APIRouter()

# Registro de rutas de equipos y catálogos
api_router.include_router(radios.router, prefix="/radios", tags=["Radios"])
api_router.include_router(antennas.router, prefix="/antennas", tags=["Antenas"])
api_router.include_router(catalog.router, prefix="/catalog", tags=["Catálogo"])

# Registro de rutas de cálculo de ingeniería de enlace y reportes ejecutivos
api_router.include_router(elevation.router, prefix="/elevation", tags=["Topografía y Elevación"])
api_router.include_router(canopy.router, prefix="/canopy", tags=["Arborización y Obstáculos"])
api_router.include_router(rf.router, prefix="/rf", tags=["Presupuesto RF y Disponibilidad"])
api_router.include_router(report.router, prefix="/report", tags=["Reporte Ejecutivo PDF y BOM"])
