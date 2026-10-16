"""Endpoints REST para el cálculo de perfiles topográficos y geometría de enlace."""

from typing import Any, Dict, List
from fastapi import APIRouter, HTTPException, status
from app.schemas.profile import ProfilePoint, ProfileRequest, ProfileResponse
from app.services.elevation_service import get_elevation_profile
from app.services.geo_service import calculate_bearing, calculate_profile_geometry, haversine_distance

router = APIRouter()


@router.post(
    "/profile",
    response_model=ProfileResponse,
    status_code=status.HTTP_200_OK,
    summary="Generar perfil topográfico y zonas de Fresnel",
    description=(
        "Obtiene el perfil de elevación del terreno (Open-Meteo Copernicus DEM o Google Elevation), "
        "calcula la distancia ortodrómica, azimuts, abombamiento por curvatura terrestre y "
        "envolventes del 60% de la 1.ª zona de Fresnel."
    ),
)
def compute_elevation_profile(request: ProfileRequest) -> ProfileResponse:
    """Calcula el perfil geodésico y de elevación para el enlace especificado."""
    try:
        # 1. Obtener puntos de elevación
        elev_points = get_elevation_profile(
            lat_a=request.lat_a,
            lon_a=request.lon_a,
            lat_b=request.lat_b,
            lon_b=request.lon_b,
            samples=request.samples,
            provider=request.provider,
            smooth=request.suavizado,
        )

        total_dist_km = haversine_distance(
            request.lat_a, request.lon_a, request.lat_b, request.lon_b
        )
        az_ab, az_ba = calculate_bearing(
            request.lat_a, request.lon_a, request.lat_b, request.lon_b
        )

        # 2. Calcular geometría RF del perfil
        elevations = [p["elevacion_m"] for p in elev_points]
        distances = [p["distancia_km"] for p in elev_points]

        geom = calculate_profile_geometry(
            elevations=elevations,
            distances_km=distances,
            height_a_m=request.altura_a_m,
            height_b_m=request.altura_b_m,
            freq_ghz=request.frecuencia_ghz,
            k_factor=request.factor_k,
        )

        # 3. Ensamblar puntos de respuesta
        puntos: List[ProfilePoint] = []
        min_clearance = float("inf")
        obstructed_count = 0

        for idx, pt in enumerate(elev_points):
            clearance = round(float(geom["clearance_terrain_m"][idx]), 2)
            if clearance < min_clearance:
                min_clearance = clearance
            if clearance < 0:
                obstructed_count += 1

            status_str = "🔴 Obstruye LOS" if clearance < 0 else (
                "🟠 Invade Fresnel 60%" if (geom["fresnel_lower_m"][idx] < pt["elevacion_m"]) else "🟢 Despejado"
            )

            puntos.append(
                ProfilePoint(
                    sample_index=idx,
                    distancia_km=pt["distancia_km"],
                    lat=pt["lat"],
                    lon=pt["lon"],
                    elevacion_terreno_m=pt["elevacion_m"],
                    cota_los_m=round(float(geom["los_m"][idx]), 2),
                    cota_los_worst_m=round(float(geom["los_worst_m"][idx]), 2),
                    fresnel_superior_m=round(float(geom["fresnel_upper_m"][idx]), 2),
                    fresnel_inferior_m=round(float(geom["fresnel_lower_m"][idx]), 2),
                    altura_arbol_m=0.0,
                    cota_obstruccion_m=pt["elevacion_m"],
                    margen_despeje_m=clearance,
                    status=status_str,
                )
            )

        resumen = {
            "distancia_km": round(total_dist_km, 3),
            "despeje_minimo_terreno_m": round(min_clearance, 2),
            "puntos_con_obstruccion": obstructed_count,
            "estado_linea_vista": "DESPEJADO" if obstructed_count == 0 else "OBSTRUIDO POR TERRENO",
        }

        return ProfileResponse(
            distancia_total_km=round(total_dist_km, 3),
            azimut_ab_deg=az_ab,
            azimut_ba_deg=az_ba,
            puntos=puntos,
            resumen_despeje=resumen,
        )

    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error al calcular perfil de elevación: {exc}",
        )
