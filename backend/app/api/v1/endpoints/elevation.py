"""Endpoints REST para cálculo de perfil topográfico, vegetación y despeje de enlace."""

from fastapi import APIRouter, HTTPException, Depends
import numpy as np

from app.schemas.link_request import ProfileRequest
from app.schemas.profile_response import ProfileResponse, ProfileSummaryData, ProfilePointResponse
from app.services.geo_service import (
    haversine,
    bearing,
    fspl_km_ghz,
    calculate_link_geometry,
)
from app.services.elevation_service import get_elevation_profile
from app.services.canopy_service import (
    eth_canopy_profile,
    build_complete_profile,
)
from app.core.config import settings

router = APIRouter()


@router.post("/profile", response_model=ProfileResponse, summary="Generar perfil topográfico completo y despeje")
def calculate_profile(req: ProfileRequest):
    """Calcula el perfil geodésico, topográfico, dosel de vegetación y holgura de Fresnel."""
    try:
        # 1. Distancia geodésica y azimuts
        dist_km = haversine(req.lat_a, req.lon_a, req.lat_b, req.lon_b)
        az_ab = bearing(req.lat_a, req.lon_a, req.lat_b, req.lon_b)
        az_ba = bearing(req.lat_b, req.lon_b, req.lat_a, req.lon_a)
        fspl = fspl_km_ghz(dist_km, req.frequency_ghz)

        # 2. Consultar elevación topográfica (Open-Meteo con suavizado sub-píxel o Google)
        api_key = req.google_api_key or settings.GOOGLE_MAPS_API_KEY
        elev_df = get_elevation_profile(
            lat_a=req.lat_a,
            lon_a=req.lon_a,
            lat_b=req.lat_b,
            lon_b=req.lon_b,
            samples=req.samples,
            provider=req.elevation_provider,
            smooth=req.apply_smoothing,
            google_api_key=api_key,
        )

        # 3. Geometría del enlace (LOS, curvatura con factor K, radio Fresnel F1 y 60% F1)
        geom_df = calculate_link_geometry(
            df=elev_df,
            height_a=req.height_a,
            height_b=req.height_b,
            distance_km=dist_km,
            freq_ghz=req.frequency_ghz,
            k_factor=req.k_factor,
        )

        # 4. Consultar Google Earth Engine (ETH 10m) si fue solicitado
        canopy_df = None
        canopy_loaded = False
        if req.include_canopy:
            try:
                ee_proj = req.ee_project or settings.EE_PROJECT
                canopy_df = eth_canopy_profile(
                    latitudes=elev_df["lat"].tolist(),
                    longitudes=elev_df["lon"].tolist(),
                    project_id=ee_proj,
                    include_uncertainty=True,
                )
                canopy_loaded = True
            except Exception as e:
                # Si falla Earth Engine (ej. falta de autenticación temporal), continuamos sin bloquear el perfil
                canopy_df = None
                canopy_loaded = False

        # 5. Fusionar terreno, copas de árboles, exclusiones y obstáculos manuales
        full_df = build_complete_profile(
            elevation_df=elev_df,
            canopy_df=canopy_df,
            geometry_df=geom_df,
            exclusions=req.exclusions,
            overrides=req.canopy_overrides,
            obstacles=req.manual_obstacles,
        )

        # 6. Presupuesto de potencia RF
        eirp = req.tx_power_dbm + req.antenna_a_gain_dbi - req.cable_losses_db
        rsl = eirp - fspl + req.antenna_b_gain_dbi - req.cable_losses_db
        fade_margin = rsl - req.rx_sensitivity_dbm

        # 7. Evaluación de despejes críticos
        min_los = float(np.nanmin(full_df["los_clearance_m"])) if "los_clearance_m" in full_df.columns else None
        min_fresnel = float(np.nanmin(full_df["fresnel_clearance_m"])) if "fresnel_clearance_m" in full_df.columns else None

        is_los_clear = bool(min_los is not None and min_los >= 0)
        is_fresnel_clear = bool(min_fresnel is not None and min_fresnel >= 0)

        if not is_los_clear:
            worst_status = "🔴 Obstruye LOS"
        elif not is_fresnel_clear:
            worst_status = "🟠 Invade Fresnel 60%"
        else:
            worst_status = "🟢 Despejado"

        # 8. Mapear puntos a la respuesta tipada
        points = []
        for row in full_df.itertuples(index=False):
            p_dict = {
                "sample": int(row.sample),
                "lat": float(row.lat),
                "lon": float(row.lon),
                "distance_km": float(row.distance_km),
                "elevation_m": float(row.elevation_m),
                "los_m": float(row.los_m) if np.isfinite(getattr(row, "los_m", np.nan)) else None,
                "los_worst_m": float(row.los_worst_m) if np.isfinite(getattr(row, "los_worst_m", np.nan)) else None,
                "f1_radius_m": float(row.f1_radius_m) if np.isfinite(getattr(row, "f1_radius_m", np.nan)) else None,
                "fresnel_60_m": float(row.fresnel_60_m) if np.isfinite(getattr(row, "fresnel_60_m", np.nan)) else None,
                "fresnel_upper_m": float(row.fresnel_upper_m) if np.isfinite(getattr(row, "fresnel_upper_m", np.nan)) else None,
                "fresnel_lower_m": float(row.fresnel_lower_m) if np.isfinite(getattr(row, "fresnel_lower_m", np.nan)) else None,
                "canopy_height_m": float(row.canopy_height_m) if np.isfinite(getattr(row, "canopy_height_m", np.nan)) else None,
                "canopy_top_m": float(row.canopy_top_m) if np.isfinite(getattr(row, "canopy_top_m", np.nan)) else None,
                "final_obstruction_top_m": float(row.final_obstruction_top_m) if np.isfinite(getattr(row, "final_obstruction_top_m", np.nan)) else None,
                "los_clearance_m": float(row.los_clearance_m) if np.isfinite(getattr(row, "los_clearance_m", np.nan)) else None,
                "fresnel_clearance_m": float(row.fresnel_clearance_m) if np.isfinite(getattr(row, "fresnel_clearance_m", np.nan)) else None,
                "vegetation_detected": bool(getattr(row, "vegetation_detected", False)),
                "status": str(getattr(row, "status", "🟢 Despejado")),
            }
            points.append(ProfilePointResponse(**p_dict))

        elev_a = float(elev_df["elevation_m"].iloc[0])
        elev_b = float(elev_df["elevation_m"].iloc[-1])

        summary = ProfileSummaryData(
            distance_km=round(dist_km, 3),
            azimuth_ab_deg=round(az_ab, 2),
            azimuth_ba_deg=round(az_ba, 2),
            elevation_a_m=round(elev_a, 2),
            elevation_b_m=round(elev_b, 2),
            fspl_db=round(fspl, 2),
            eirp_dbm=round(eirp, 2),
            rsl_dbm=round(rsl, 2),
            fade_margin_db=round(fade_margin, 2),
            min_clearance_los_m=round(min_los, 2) if min_los is not None else None,
            min_clearance_fresnel_m=round(min_fresnel, 2) if min_fresnel is not None else None,
            is_los_clear=is_los_clear,
            is_fresnel_clear=is_fresnel_clear,
            worst_status=worst_status,
            total_samples=len(points),
            elevation_provider=req.elevation_provider,
            canopy_loaded=canopy_loaded,
        )

        return ProfileResponse(
            success=True,
            summary=summary,
            points=points,
        )

    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Error procesando perfil del enlace: {str(exc)}")
