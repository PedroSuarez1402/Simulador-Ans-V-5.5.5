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
from app.infrastructure.elevation.dem_provider import (
    ELEVATION_PROVIDER_UNAVAILABLE_CODE,
    ElevationProviderUnavailableError,
    GISConcurrencyTimeoutError,
    get_elevation_profile,  # Compatibilidad Flyweight/tests
    run_gis_job_sync,
)
from app.use_cases.elevation_profile import ElevationProfileFacade

router = APIRouter()
_elevation_facade = ElevationProfileFacade()

_UNAVAILABLE_HEADERS = {
    "X-Error-Code": ELEVATION_PROVIDER_UNAVAILABLE_CODE,
    "Retry-After": "3",
}


@router.post(
    "/profile",
    response_model=ProfileResponse,
    status_code=status.HTTP_200_OK,
    summary="Generar perfil topográfico y zonas de Fresnel",
    dependencies=[Depends(require_permission(RADIO_MODULE_ACCESS))],
)
def compute_elevation_profile(request: ProfileRequest) -> ProfileResponse:
    """Delega el cálculo de perfil topográfico simple a `ElevationProfileFacade` en threadpool acotado."""
    try:
        return run_gis_job_sync(
            _elevation_facade.execute_profile,
            request,
            timeout_s=32.0,
        )
    except (ElevationProviderUnavailableError, GISConcurrencyTimeoutError) as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
            headers=_UNAVAILABLE_HEADERS,
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error al calcular perfil de elevación: {exc}",
        ) from exc


@router.post(
    "/chain-profile",
    response_model=ChainProfileResponse,
    status_code=status.HTTP_200_OK,
    summary="Generar perfil topográfico para red multi-salto (consecutiva o ramificada)",
    dependencies=[Depends(require_permission(RADIO_MODULE_ACCESS))],
)
def compute_chain_profile(request: ChainProfileRequest) -> ChainProfileResponse:
    """Delega el cálculo de perfil de cadena o árbol multi-salto a `ElevationProfileFacade` en threadpool acotado."""
    try:
        return run_gis_job_sync(
            _elevation_facade.execute_chain_profile,
            request,
            timeout_s=55.0,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except (ElevationProviderUnavailableError, GISConcurrencyTimeoutError) as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
            headers=_UNAVAILABLE_HEADERS,
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error al calcular perfil multi-salto: {exc}",
        ) from exc
