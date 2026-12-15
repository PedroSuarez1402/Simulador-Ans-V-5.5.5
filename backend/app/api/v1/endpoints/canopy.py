"""Endpoints REST para superposición de dosel arbóreo (Google Earth Engine) y obstáculos."""

from typing import Any, Dict, List
from fastapi import APIRouter, Depends, HTTPException, status
from app.core.security import require_permission
from app.domain.permissions import RADIO_MODULE_ACCESS
from app.api.v1.schemas.profile import CanopyProfileRequest, CanopyProfileResponse, ProfilePoint
from app.infrastructure.canopy.gee_provider import (
    clear_canopy_and_buildings_cache,
    compute_combined_canopy_profile,
    get_canopy_cache_diagnostics,
)
from app.infrastructure.elevation.dem_provider import (
    ELEVATION_PROVIDER_UNAVAILABLE_CODE,
    ElevationProviderUnavailableError,
    GISConcurrencyTimeoutError,
    run_gis_job_sync,
)

router = APIRouter()


@router.get(
    "/cache/stats",
    status_code=status.HTTP_200_OK,
    summary="Obtener métricas y estado de la caché de dosel y edificios",
    description="Devuelve estadísticas de hits, misses, expulsiones LRU y tamaño actual de la caché en memoria.",
    dependencies=[Depends(require_permission(RADIO_MODULE_ACCESS))],
)
def get_cache_stats() -> Dict[str, Any]:
    """Retorna las métricas de diagnóstico de la caché en memoria."""
    return get_canopy_cache_diagnostics()


@router.post(
    "/cache/clear",
    status_code=status.HTTP_200_OK,
    summary="Limpiar caché de dosel vegetal y edificaciones",
    description="Purga de forma inmediata y controlada las entradas en memoria de ambas cachés.",
    dependencies=[Depends(require_permission(RADIO_MODULE_ACCESS))],
)
def clear_cache() -> Dict[str, str]:
    """Invalida y vacía las cachés en memoria de dosel y edificaciones."""
    clear_canopy_and_buildings_cache()
    return {"status": "ok", "message": "Cachés de dosel y edificios vaciadas exitosamente."}


@router.post(
    "/profile",
    response_model=CanopyProfileResponse,
    status_code=status.HTTP_200_OK,
    summary="Superponer arborización y obstáculos en el perfil",
    description=(
        "Agrega los datos de altura de árboles (dataset ETH 2020 / GEDI de Google Earth Engine), "
        "aplica exclusiones, sobreescrituras manuales y estructuras artificiales, "
        "recalculando las cotas máximas de obstrucción y los márgenes de despeje."
    ),
    dependencies=[Depends(require_permission(RADIO_MODULE_ACCESS))],
)
def compute_canopy_profile(request: CanopyProfileRequest) -> CanopyProfileResponse:
    """Calcula el perfil combinado con arbolización y obstáculos en threadpool acotado sin bloquear el event loop."""
    try:
        raw_points = [p.model_dump() for p in request.puntos]

        combined = run_gis_job_sync(
            compute_combined_canopy_profile,
            points=raw_points,
            exclusions=request.exclusiones,
            overrides=request.sobreescrituras,
            point_overrides=request.sobreescrituras_puntuales,
            point_building_overrides=request.sobreescrituras_edificios_puntuales,
            manual_obstacles=request.obstaculos_manuales,
            project_id=request.ee_project,
            timeout_s=35.0,
        )

        puntos_res: List[ProfilePoint] = []
        obs_los = 0
        int_fresnel = 0

        for pt in combined:
            p_obj = ProfilePoint(
                sample_index=pt["sample_index"],
                distancia_km=pt["distancia_km"],
                lat=pt["lat"],
                lon=pt["lon"],
                elevacion_terreno_m=pt["elevacion_terreno_m"],
                cota_los_m=pt["cota_los_m"],
                cota_los_worst_m=pt.get("cota_los_worst_m"),
                fresnel_superior_m=pt["fresnel_superior_m"],
                fresnel_inferior_m=pt["fresnel_inferior_m"],
                altura_arbol_auto_m=pt.get("altura_arbol_auto_m", 0.0),
                altura_arbol_m=pt.get("altura_arbol_m", 0.0),
                altura_edificio_auto_m=pt.get("altura_edificio_auto_m", 0.0),
                altura_edificio_m=pt.get("altura_edificio_m", 0.0),
                presencia_edificio=pt.get("presencia_edificio", 0.0),
                tipo_estructura=pt.get("tipo_estructura"),
                cota_obstruccion_m=pt.get("cota_obstruccion_m"),
                margen_los_m=pt.get("margen_los_m"),
                margen_fresnel_m=pt.get("margen_fresnel_m"),
                margen_despeje_m=pt.get("margen_despeje_m"),
                status=pt.get("status", "🟢 Despejado"),
            )
            puntos_res.append(p_obj)

            if "🔴" in p_obj.status:
                obs_los += 1
            elif "🟠" in p_obj.status:
                int_fresnel += 1

        estado_general = "VIABLE (DESPEJADO)"
        if obs_los > 0:
            estado_general = f"NO VIABLE: {obs_los} obstrucciones en Línea de Vista (LOS)"
        elif int_fresnel > 0:
            estado_general = f"PRECAUCIÓN: {int_fresnel} invasiones a la 1.ª zona de Fresnel (60%)"

        return CanopyProfileResponse(
            puntos=puntos_res,
            total_obstrucciones_los=obs_los,
            total_intrusiones_fresnel=int_fresnel,
            estado_general=estado_general,
        )

    except (ElevationProviderUnavailableError, GISConcurrencyTimeoutError) as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
            headers={"X-Error-Code": ELEVATION_PROVIDER_UNAVAILABLE_CODE, "Retry-After": "3"},
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error al procesar dosel y obstáculos: {exc}",
        ) from exc
