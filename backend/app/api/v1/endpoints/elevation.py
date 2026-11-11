"""Endpoints REST para el cálculo de perfiles topográficos y geometría de enlace."""

from typing import Any, Dict, List
from fastapi import APIRouter, HTTPException, status
from app.api.v1.schemas.profile import (
    ChainHopProfileResponse,
    ChainProfileRequest,
    ChainProfileResponse,
    ProfilePoint,
    ProfileRequest,
    ProfileResponse,
)
from app.infrastructure.elevation.dem_provider import get_elevation_profile
from app.domain.rf_math import calculate_bearing, calculate_profile_geometry, haversine_distance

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
            terr_curved = round(float(geom["terrain_curved_m"][idx]), 2)
            fresnel_low = round(float(geom["fresnel_lower_m"][idx]), 2)
            cota_los = round(float(geom["los_m"][idx]), 2)

            if clearance < min_clearance:
                min_clearance = clearance
            if clearance < 0:
                obstructed_count += 1

            status_str = "🔴 Obstruye LOS" if clearance < 0 else (
                "🟠 Invade Fresnel 60%" if (fresnel_low < terr_curved) else "🟢 Despejado"
            )

            puntos.append(
                ProfilePoint(
                    sample_index=idx,
                    distancia_km=pt["distancia_km"],
                    lat=pt["lat"],
                    lon=pt["lon"],
                    elevacion_terreno_m=pt["elevacion_m"],
                    cota_los_m=cota_los,
                    cota_los_worst_m=round(float(geom["los_worst_m"][idx]), 2),
                    fresnel_superior_m=round(float(geom["fresnel_upper_m"][idx]), 2),
                    fresnel_inferior_m=fresnel_low,
                    altura_arbol_m=0.0,
                    cota_obstruccion_m=terr_curved,
                    margen_los_m=round(cota_los - terr_curved, 2),
                    margen_fresnel_m=round(fresnel_low - terr_curved, 2),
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


@router.post(
    "/chain-profile",
    response_model=ChainProfileResponse,
    status_code=status.HTTP_200_OK,
    summary="Generar perfil topográfico para enlace encadenado multi-salto (A -> B -> C ...)",
    description=(
        "Calcula la topografía, Fresnel y geometría para cada salto consecutivo de una cadena "
        "de sitios repetidores, consolidando distancias acumuladas y estado global de despeje."
    ),
)
def compute_chain_profile(request: ChainProfileRequest) -> ChainProfileResponse:
    """Calcula el perfil para cada vano consecutivo de una cadena de radioenlaces."""
    sites = request.sites
    if len(sites) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Una cadena multi-salto requiere al menos 2 sitios (origen y destino).",
        )

    total_dist_km = 0.0
    min_global_clearance = float("inf")
    any_obstructed = False
    any_fresnel_warn = False
    hop_responses: List[ChainHopProfileResponse] = []

    for i in range(len(sites) - 1):
        site_from = sites[i]
        site_to = sites[i + 1]

        hop_req = ProfileRequest(
            lat_a=site_from.lat,
            lon_a=site_from.lon,
            altura_a_m=site_from.height_m,
            lat_b=site_to.lat,
            lon_b=site_to.lon,
            altura_b_m=site_to.height_m,
            frecuencia_ghz=request.frecuencia_ghz,
            factor_k=request.factor_k,
            samples=request.samples_per_hop,
            provider=request.provider,
            suavizado=request.suavizado,
        )

        hop_profile = compute_elevation_profile(hop_req)
        total_dist_km += hop_profile.distancia_total_km

        clearance = hop_profile.resumen_despeje.get("despeje_minimo_terreno_m", 0.0)
        if clearance < min_global_clearance:
            min_global_clearance = clearance

        obs_count = hop_profile.resumen_despeje.get("puntos_con_obstruccion", 0)
        if obs_count > 0:
            any_obstructed = True
        elif any(p.status.startswith("🟠") for p in hop_profile.puntos):
            any_fresnel_warn = True

        hop_responses.append(
            ChainHopProfileResponse(
                hop_index=i,
                site_from=site_from,
                site_to=site_to,
                profile=hop_profile,
            )
        )

    if any_obstructed:
        estado_global = "OBSTRUIDO POR TERRENO"
    elif any_fresnel_warn:
        estado_global = "INTRUSIÓN EN PRIMERA ZONA DE FRESNEL"
    else:
        estado_global = "DESPEJADO EN TODA LA CADENA"

    return ChainProfileResponse(
        total_sites=len(sites),
        total_hops=len(sites) - 1,
        distancia_total_cadena_km=round(total_dist_km, 3),
        hops=hop_responses,
        despeje_minimo_global_m=round(min_global_clearance, 2) if min_global_clearance != float("inf") else 0.0,
        estado_global=estado_global,
    )

