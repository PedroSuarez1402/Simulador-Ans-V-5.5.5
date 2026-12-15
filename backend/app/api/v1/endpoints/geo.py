"""Endpoints REST para operaciones geodésicas avanzadas y extensión periférica de terreno."""

import logging
from typing import List
from fastapi import APIRouter, Depends, HTTPException, Query, status
from app.core.security import require_permission
from app.domain.constants import DEFAULT_K_FACTOR, EARTH_RADIUS_KM
from app.domain.permissions import RADIO_MODULE_ACCESS
from app.api.v1.schemas.profile import TerrainExtensionPoint, TerrainExtensionResponse
from app.infrastructure.elevation.dem_provider import (
    ELEVATION_PROVIDER_UNAVAILABLE_CODE,
    ElevationProviderUnavailableError,
    GISConcurrencyTimeoutError,
    get_elevation_profile,
)
from app.domain.rf_math import geodesic_wgs84_direct

logger = logging.getLogger(__name__)

router = APIRouter()


@router.get(
    "/terrain-extension",
    response_model=TerrainExtensionResponse,
    status_code=status.HTTP_200_OK,
    summary="Extensión quirúrgica de terreno fuera de los límites del enlace",
    description=(
        "Calcula el perfil de elevación DEM a lo largo del azimut de proyección detrás de Node A "
        "o más allá de Node B. Aplica el abombamiento terrestre respecto a la LOS del enlace original, "
        "permitiendo visualizar elevaciones o colinas periféricas al hacer zoom out o paneo."
    ),
    dependencies=[Depends(require_permission(RADIO_MODULE_ACCESS))],
)
def get_terrain_extension(
    lat_base: float = Query(..., ge=-90.0, le=90.0, description="Latitud del nodo base de proyección"),
    lon_base: float = Query(..., ge=-180.0, le=180.0, description="Longitud del nodo base de proyección"),
    azimuth: float = Query(..., description="Azimut verdadero de proyección en grados decimales [0, 360)"),
    start_dist_km: float = Query(0.0, ge=0.0, description="Distancia inicial desde el nodo base en km"),
    end_dist_km: float = Query(..., gt=0.0, le=50.0, description="Distancia final desde el nodo base en km"),
    distancia_total_enlace: float = Query(..., gt=0.0, description="Distancia total del enlace original en km"),
    direction: str = Query("backward", pattern="^(backward|forward)$", description="Dirección: 'backward' o 'forward'"),
    k_factor: float = Query(DEFAULT_K_FACTOR, gt=0.1, description="Factor refractivo K"),
    samples: int = Query(50, ge=5, le=512, description="Número de muestras de elevación"),
    provider: str = Query("Auto", description="Proveedor de elevación: 'Auto', 'Google' o 'Open-Meteo'"),
) -> TerrainExtensionResponse:
    """Calcula y devuelve un segmento de terreno fuera de los límites del radioenlace."""
    # Desempaquetar valores por si la función es invocada directamente en tests unitarios
    k_factor_val = float(getattr(k_factor, "default", k_factor))
    samples_val = int(getattr(samples, "default", samples))
    provider_val = str(getattr(provider, "default", provider))
    direction_val = str(getattr(direction, "default", direction))
    start_dist_km_val = float(getattr(start_dist_km, "default", start_dist_km))
    end_dist_km_val = float(getattr(end_dist_km, "default", end_dist_km))

    if end_dist_km_val <= start_dist_km_val:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="end_dist_km debe ser estrictamente mayor que start_dist_km.",
        )

    try:
        # 1. Proyectar geodésicamente sobre el elipsoide WGS-84 los extremos del segmento
        p1_lat, p1_lon = geodesic_wgs84_direct(lat_base, lon_base, azimuth, start_dist_km_val)
        p2_lat, p2_lon = geodesic_wgs84_direct(lat_base, lon_base, azimuth, end_dist_km_val)

        # 2. Consultar elevaciones DEM para el segmento
        elev_data = get_elevation_profile(
            lat_a=p1_lat,
            lon_a=p1_lon,
            lat_b=p2_lat,
            lon_b=p2_lon,
            samples=samples_val,
            provider=provider_val,
            smooth=True,
        )

        n = len(elev_data)
        if n == 0:
            return TerrainExtensionResponse(
                direction=direction_val,
                azimuth_deg=round(azimuth, 4),
                start_dist_km=round(start_dist_km_val, 4),
                end_dist_km=round(end_dist_km_val, 4),
                distancia_total_enlace=round(distancia_total_enlace, 4),
                k_factor=round(k_factor_val, 4),
                puntos=[],
            )

        k_eff = max(k_factor_val, 0.1)
        r_eff = EARTH_RADIUS_KM * k_eff
        total_d = distancia_total_enlace
        seg_span = end_dist_km_val - start_dist_km_val

        points: List[TerrainExtensionPoint] = []
        for i, item in enumerate(elev_data):
            t = i / (n - 1) if n > 1 else 0.0
            dist_from_node = start_dist_km_val + t * seg_span

            # Coordenada en el eje del enlace
            if direction_val == "backward":
                d_axis = -dist_from_node
            else:
                d_axis = total_d + dist_from_node

            # Abombamiento respecto a la recta LOS: h_bulge(d) = (d * (D - d)) / (2 * R_eff) * 1000
            # Al ser d < 0 o d > D, d * (D - d) < 0, haciendo caer naturalmente el terreno
            bulge = (d_axis * (total_d - d_axis)) / (2.0 * r_eff) * 1000.0
            elev = float(item["elevacion_m"])
            y_curved = elev + bulge

            points.append(
                TerrainExtensionPoint(
                    distancia_km=round(float(d_axis), 4),
                    distancia_desde_nodo_km=round(float(dist_from_node), 4),
                    lat=round(float(item["lat"]), 6),
                    lon=round(float(item["lon"]), 6),
                    elevacion_m=round(elev, 2),
                    bulge_m=round(float(bulge), 2),
                    y_curved_m=round(float(y_curved), 2),
                )
            )

        # Ordenar siempre en sentido creciente de distancia_km para concatenación directa
        points.sort(key=lambda pt: pt.distancia_km)

        return TerrainExtensionResponse(
            direction=direction_val,
            azimuth_deg=round(azimuth, 4),
            start_dist_km=round(start_dist_km_val, 4),
            end_dist_km=round(end_dist_km_val, 4),
            distancia_total_enlace=round(total_d, 4),
            k_factor=round(k_factor_val, 4),
            puntos=points,
        )

    except HTTPException:
        raise
    except (ElevationProviderUnavailableError, GISConcurrencyTimeoutError) as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
            headers={"X-Error-Code": ELEVATION_PROVIDER_UNAVAILABLE_CODE, "Retry-After": "3"},
        ) from exc
    except Exception as exc:
        logger.error(f"Error calculando extensión de terreno: {exc}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Fallo calculando extensión de terreno: {str(exc)}",
        ) from exc
