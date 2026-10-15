"""Enrutador central de la API v1.

Agrupa todos los sub-enrutadores de endpoints modulares.
"""

from fastapi import APIRouter
from app.api.v1.endpoints import antennas, catalog, radios

api_router = APIRouter()

# Registro de rutas de equipos y catálogos
api_router.include_router(radios.router, prefix="/radios", tags=["Radios"])
api_router.include_router(antennas.router, prefix="/antennas", tags=["Antenas"])
api_router.include_router(catalog.router, prefix="/catalog", tags=["Catálogo"])
