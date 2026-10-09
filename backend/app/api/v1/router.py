"""Enrutador Central de la API V1."""

from fastapi import APIRouter
from app.api.v1.endpoints import catalog, projects, elevation

api_router = APIRouter()

# Endpoint directo /api/v1/profile (Puntos 1.2 y 1.3 de la Fase 1)
api_router.add_api_route(
    "/profile",
    elevation.calculate_profile,
    methods=["POST"],
    response_model=elevation.ProfileResponse,
    tags=["Perfil de Enlace (/api/v1/profile)"],
    summary="Generar Perfil Topográfico, Despeje y Presupuesto RF",
)

api_router.include_router(catalog.router, prefix="/catalog", tags=["Catálogo de Equipos"])
api_router.include_router(projects.router, prefix="/projects", tags=["Proyectos"])
api_router.include_router(elevation.router, prefix="/elevation", tags=["Elevación y Terreno"])
