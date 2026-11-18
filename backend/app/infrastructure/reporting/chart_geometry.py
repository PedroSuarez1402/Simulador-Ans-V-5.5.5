"""Sincronización de geometría de perfil topográfico y generación de puntos faltantes por salto."""

from typing import List

from app.api.v1.schemas.profile import ProfilePoint
from app.api.v1.schemas.report import ChainHopReportConfig
from app.domain.constants import DEFAULT_K_FACTOR
from app.domain.rf_math import calculate_profile_geometry
from app.infrastructure.canopy.gee_provider import compute_combined_canopy_profile
from app.infrastructure.elevation.dem_provider import get_elevation_profile


def _sync_points_geometry(
    pts: List[ProfilePoint],
    height_a_m: float,
    height_b_m: float,
    freq_ghz: float,
    factor_k: float = DEFAULT_K_FACTOR,
) -> List[ProfilePoint]:
    """Recalcula y sincroniza la geometría LOS y Fresnel con las alturas reales de antena A y B."""
    if not pts or len(pts) < 2:
        return pts

    elevations = [float(p.elevacion_terreno_m) for p in pts]
    distances = [float(p.distancia_km) for p in pts]
    geom = calculate_profile_geometry(
        elevations=elevations,
        distances_km=distances,
        height_a_m=height_a_m,
        height_b_m=height_b_m,
        freq_ghz=freq_ghz,
        k_factor=factor_k,
    )

    synced: List[ProfilePoint] = []
    for idx, p in enumerate(pts):
        terr_curved = float(geom["terrain_curved_m"][idx])
        cota_los = round(float(geom["los_m"][idx]), 2)
        cota_los_worst = round(float(geom["los_worst_m"][idx]), 2)
        fresnel_up = round(float(geom["fresnel_upper_m"][idx]), 2)
        fresnel_low = round(float(geom["fresnel_lower_m"][idx]), 2)

        tree_h = max(0.0, float(p.altura_arbol_m or 0.0))
        bldg_h = max(0.0, float(getattr(p, "altura_edificio_m", 0.0) or 0.0))
        obs_top = round(terr_curved + max(tree_h, bldg_h), 2)

        margen_los = round(cota_los - obs_top, 2)
        margen_fresnel = round(fresnel_low - obs_top, 2)
        clearance = round(min(margen_los, margen_fresnel), 2)

        if margen_los < 0:
            status_str = "🔴 Obstruye LOS"
        elif margen_fresnel < 0:
            status_str = "🟠 Invade Fresnel 60%"
        else:
            status_str = "🟢 Despejado"

        synced.append(
            p.model_copy(
                update={
                    "cota_los_m": cota_los,
                    "cota_los_worst_m": cota_los_worst,
                    "fresnel_superior_m": fresnel_up,
                    "fresnel_inferior_m": fresnel_low,
                    "cota_obstruccion_m": obs_top,
                    "margen_los_m": margen_los,
                    "margen_fresnel_m": margen_fresnel,
                    "margen_despeje_m": clearance,
                    "status": status_str,
                }
            )
        )
    return synced


def _ensure_hop_profile_points(h: ChainHopReportConfig) -> List[ProfilePoint]:
    """Garantiza que un salto cuente con su perfil topográfico completo (terreno + dosel + edificaciones)."""
    pts: List[ProfilePoint] = list(h.puntos) if h.puntos else []

    if len(pts) < 2:
        try:
            elev_points = get_elevation_profile(
                lat_a=h.lat_a,
                lon_a=h.lon_a,
                lat_b=h.lat_b,
                lon_b=h.lon_b,
                samples=100,
                smooth=True,
            )
            elevations = [p["elevacion_m"] for p in elev_points]
            distances = [p["distancia_km"] for p in elev_points]
            geom = calculate_profile_geometry(
                elevations=elevations,
                distances_km=distances,
                height_a_m=h.height_a_m,
                height_b_m=h.height_b_m,
                freq_ghz=h.frecuencia_ghz,
                k_factor=h.factor_k,
            )
            pts = []
            for idx, pt in enumerate(elev_points):
                clearance = round(float(geom["clearance_terrain_m"][idx]), 2)
                terr_curved = round(float(geom["terrain_curved_m"][idx]), 2)
                fresnel_low = round(float(geom["fresnel_lower_m"][idx]), 2)
                cota_los = round(float(geom["los_m"][idx]), 2)
                status_str = (
                    "🔴 Obstruye LOS"
                    if clearance < 0
                    else ("🟠 Invade Fresnel 60%" if (fresnel_low < terr_curved) else "🟢 Despejado")
                )
                pts.append(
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
        except Exception:
            return pts

    if len(pts) >= 2:
        has_canopy_or_bldg = any(
            (p.altura_arbol_auto_m or 0.0) > 0.0
            or (p.altura_edificio_auto_m or 0.0) > 0.0
            or (p.altura_arbol_m or 0.0) > 0.0
            or (getattr(p, "altura_edificio_m", 0.0) or 0.0) > 0.0
            for p in pts
        )
        if not has_canopy_or_bldg:
            try:
                combined = compute_combined_canopy_profile(
                    points=[p.model_dump() for p in pts],
                    exclusions=[],
                    overrides=[],
                    point_overrides={},
                    point_building_overrides={},
                    manual_obstacles=[],
                    project_id=None,
                )
                pts = [
                    ProfilePoint(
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
                    for pt in combined
                ]
            except Exception:
                pass

        pts = _sync_points_geometry(
            pts=pts,
            height_a_m=h.height_a_m,
            height_b_m=h.height_b_m,
            freq_ghz=h.frecuencia_ghz,
            factor_k=h.factor_k,
        )

    return pts
