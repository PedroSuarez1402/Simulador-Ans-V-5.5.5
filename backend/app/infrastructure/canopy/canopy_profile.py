"""Cálculo de perfil combinado de obstáculos (dosel, edificios, exclusiones y despeje RF)."""

from typing import Any, Dict, List, Optional
import numpy as np

from app.domain.constants import EARTH_RADIUS_KM
from app.infrastructure.canopy.gee_sampler import sample_canopy_and_buildings_gee
from app.infrastructure.canopy.osm_client import classify_structure_type


def apply_exclusions_and_overrides(
    distances_km: List[float],
    heights: List[float],
    exclusions: Optional[List[Dict[str, Any]]] = None,
    overrides: Optional[List[Dict[str, Any]]] = None,
    point_overrides: Optional[Dict[int, float]] = None,
    sample_indices: Optional[List[int]] = None,
) -> List[float]:
    """Aplica exclusiones por tramos kilométricos y sobreescrituras manuales de altura."""
    x = np.array(distances_km, dtype=float)
    h = np.array(heights, dtype=float)

    if exclusions:
        for ex in exclusions:
            try:
                a = float(ex.get("inicio_km", 0.0))
                b = float(ex.get("fin_km", 0.0))
                if b < a:
                    a, b = b, a
                h[(x >= a) & (x <= b)] = 0.0
            except Exception:
                continue

    if overrides:
        for ov in overrides:
            try:
                if not ov.get("activo", True):
                    continue
                a = float(ov.get("inicio_km", 0.0))
                b = float(ov.get("fin_km", 0.0))
                new_h = max(0.0, float(ov.get("altura_m", 0.0)))
                if b < a:
                    a, b = b, a
                h[(x >= a) & (x <= b)] = new_h
            except Exception:
                continue

    if point_overrides:
        idx_list = sample_indices if sample_indices is not None else list(range(len(h)))
        for pos, s_idx in enumerate(idx_list):
            if int(s_idx) in point_overrides:
                h[pos] = max(0.0, float(point_overrides[int(s_idx)]))
            elif str(s_idx) in point_overrides:
                h[pos] = max(0.0, float(point_overrides[str(s_idx)]))  # type: ignore

    return [round(float(val), 2) for val in h]


def _apply_manual_obstacles(
    x_arr: np.ndarray,
    bldg_arr: np.ndarray,
    b_types: List[Optional[str]],
    manual_obstacles: Optional[List[Dict[str, Any]]],
) -> None:
    """Superpone estructuras manuales sobre el arreglo de edificaciones."""
    if not manual_obstacles:
        return
    for obs in manual_obstacles:
        try:
            if not obs.get("activo", True):
                continue
            d_center = float(obs.get("distancia_km", 0.0))
            h_obs = max(0.0, float(obs.get("altura_m", 0.0)))
            w_obs = max(0.005, float(obs.get("ancho_m", 15.0)) / 1000.0)
            obs_name = str(obs.get("nombre") or "Estructura Manual").strip()
            mask = (x_arr >= d_center - (w_obs / 2.0)) & (x_arr <= d_center + (w_obs / 2.0))
            if not mask.any():
                mask[int(np.argmin(np.abs(x_arr - d_center)))] = True

            for m_idx in np.where(mask)[0]:
                if h_obs >= bldg_arr[m_idx]:
                    bldg_arr[m_idx] = h_obs
                    b_types[m_idx] = obs_name
        except Exception:
            continue


def compute_combined_canopy_profile(
    points: List[Dict[str, Any]],
    exclusions: Optional[List[Dict[str, Any]]] = None,
    overrides: Optional[List[Dict[str, Any]]] = None,
    point_overrides: Optional[Dict[int, float]] = None,
    point_building_overrides: Optional[Dict[int, float]] = None,
    manual_obstacles: Optional[List[Dict[str, Any]]] = None,
    project_id: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Combina el perfil topográfico con vegetación y edificaciones 2.5D calculando despejes RF."""
    if not points:
        return []

    lats = [p["lat"] for p in points]
    lons = [p["lon"] for p in points]
    dists = [p["distancia_km"] for p in points]
    s_indices = [int(p.get("sample_index", idx)) for idx, p in enumerate(points)]

    auto_canopy = [float(p.get("altura_arbol_auto_m") or 0.0) for p in points]
    auto_buildings = [float(p.get("altura_edificio_auto_m") or 0.0) for p in points]
    b_presences = [float(p.get("presencia_edificio") or 0.0) for p in points]
    b_types: List[Optional[str]] = [p.get("tipo_estructura") for p in points]

    if all(h == 0.0 for h in auto_canopy) and all(b == 0.0 for b in auto_buildings):
        existing_canopy = [float(p.get("altura_arbol_m") or 0.0) for p in points]
        existing_b = [float(p.get("altura_edificio_m") or 0.0) for p in points]
        if any(h > 0.0 for h in existing_canopy) or any(b > 0.0 for b in existing_b):
            auto_canopy = existing_canopy
            auto_buildings = existing_b
        else:
            auto_canopy, auto_buildings, b_presences, b_types = sample_canopy_and_buildings_gee(
                lats, lons, project_id=project_id
            )

    adjusted_canopy = apply_exclusions_and_overrides(
        dists, auto_canopy, exclusions=exclusions, overrides=overrides,
        point_overrides=point_overrides, sample_indices=s_indices,
    )
    adjusted_buildings = apply_exclusions_and_overrides(
        dists, auto_buildings, exclusions=exclusions, overrides=None,
        point_overrides=point_building_overrides, sample_indices=s_indices,
    )

    x_arr = np.array(dists, dtype=float)
    elev_arr = np.array(
        [p.get("elevacion_terreno_m", p.get("elevacion_m", 0.0)) for p in points],
        dtype=float,
    )
    tree_arr = np.array(adjusted_canopy, dtype=float)
    bldg_arr = np.array(adjusted_buildings, dtype=float)
    _apply_manual_obstacles(x_arr, bldg_arr, b_types, manual_obstacles)

    total_dist = float(x_arr[-1]) if len(x_arr) > 0 else 0.0
    d1, d2 = x_arr, np.maximum(total_dist - x_arr, 0.0)
    bulge_k = (d1 * d2) / (2.0 * EARTH_RADIUS_KM * 1.333) * 1000.0
    bulge_worst = (d1 * d2) / (2.0 * EARTH_RADIUS_KM * 0.667) * 1000.0

    combined_obs_top = elev_arr + bulge_k + np.maximum(tree_arr, bldg_arr)
    combined_obs_worst = elev_arr + bulge_worst + np.maximum(tree_arr, bldg_arr)

    out_points = []
    for idx, p in enumerate(points):
        pt = dict(p)
        pt["elevacion_terreno_m"] = pt.get("elevacion_terreno_m", pt.get("elevacion_m", 0.0))
        cota_top = round(float(combined_obs_top[idx]), 2)
        tree_h = round(float(tree_arr[idx]), 2)
        bldg_h = round(float(bldg_arr[idx]), 2)

        pt["altura_arbol_auto_m"] = round(float(auto_canopy[idx]), 2)
        pt["altura_arbol_m"] = tree_h
        pt["altura_edificio_auto_m"] = round(float(auto_buildings[idx]), 2)
        pt["altura_edificio_m"] = bldg_h
        pt["presencia_edificio"] = round(float(b_presences[idx]), 3)
        pt["tipo_estructura"] = (
            b_types[idx]
            or (classify_structure_type(bldg_h, max(0.5, float(b_presences[idx]))) if bldg_h > 0.5 else None)
        )
        pt["cota_obstruccion_m"] = cota_top

        margen_los = round(float(pt.get("cota_los_m", 0.0)) - float(combined_obs_worst[idx]), 2)
        margen_fresnel = round(float(pt.get("fresnel_inferior_m", 0.0)) - cota_top, 2)

        pt["cota_los_worst_m"] = round(float(combined_obs_worst[idx]), 2)
        pt["margen_los_m"] = margen_los
        pt["margen_fresnel_m"] = margen_fresnel
        pt["margen_despeje_m"] = min(margen_los, margen_fresnel)
        pt["status"] = (
            "🔴 Obstruye LOS"
            if margen_los < 0
            else ("🟠 Invade Fresnel 60%" if margen_fresnel < 0 else "🟢 Despejado")
        )
        out_points.append(pt)

    return out_points
