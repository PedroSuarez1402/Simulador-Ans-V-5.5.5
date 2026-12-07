"""Endpoints REST delgados para el cálculo de perfiles topográficos y geometría de enlace."""

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.security import require_permission
from app.domain.permissions import RADIO_MODULE_ACCESS

from app.api.v1.schemas.profile import (
    ChainProfileRequest,
    ChainProfileResponse,
    ProfileRequest,
    ProfileResponse,
)
from app.infrastructure.elevation.dem_provider import get_elevation_profile  # Compatibilidad Flyweight/tests
from app.use_cases.elevation_profile import ElevationProfileFacade

router = APIRouter()
_elevation_facade = ElevationProfileFacade()


@router.post(
    "/profile",
    response_model=ProfileResponse,
    status_code=status.HTTP_200_OK,
    summary="Generar perfil topográfico y zonas de Fresnel",
    dependencies=[Depends(require_permission(RADIO_MODULE_ACCESS))],
)
def compute_elevation_profile(request: ProfileRequest) -> ProfileResponse:
    """Delega el cálculo de perfil topográfico simple a `ElevationProfileFacade`."""
    try:
        return _elevation_facade.execute_profile(request)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error al calcular perfil de elevación: {exc}",
        )


@router.post(
    "/chain-profile",
    response_model=ChainProfileResponse,
    status_code=status.HTTP_200_OK,
    summary="Generar perfil topográfico para red multi-salto (consecutiva o ramificada)",
    dependencies=[Depends(require_permission(RADIO_MODULE_ACCESS))],
)
def compute_chain_profile(request: ChainProfileRequest) -> ChainProfileResponse:
    """Delega el cálculo de perfil de cadena o árbol multi-salto a `ElevationProfileFacade`."""
    try:
        return _elevation_facade.execute_chain_profile(request)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error al calcular perfil multi-salto: {exc}",
        )
