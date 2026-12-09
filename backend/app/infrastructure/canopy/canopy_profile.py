"""Cálculo de perfil combinado de obstáculos (dosel, edificios, exclusiones y despeje RF)."""

from typing import Any, Dict, List, Optional
import numpy as np

from app.domain.constants import EARTH_RADIUS_KM
from app.infrastructure.canopy.gee_sampler import sample_canopy_and_buildings_gee
from app.infrastructure.canopy.osm_client import classify_structure_type


def _apply_exclusions_array(
    x: np.ndarray,
    heights: List[float],
    exclusions: Optional[List[Dict[str, Any]]] = None,
    overrides: Optional[List[Dict[str, Any]]] = None,
    point_overrides: Optional[Dict[int, float]] = None,
    sample_indices: Optional[List[int]] = None,
) -> np.ndarray:
    """Versión vectorizada interna que retorna arreglo numpy sin redondeos por elemento."""
    h = np.asarray(heights, dtype=np.float64).copy()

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
        idx_list = sample_indices if sample_indices is not None else range(len(h))
        for pos, s_idx in enumerate(idx_list):
            if int(s_idx) in point_overrides:
                h[pos] = max(0.0, float(point_overrides[int(s_idx)]))
            elif str(s_idx) in point_overrides:
                h[pos] = max(0.0, float(point_overrides[str(s_idx)]))  # type: ignore

    return np.round(h, 2)


def apply_exclusions_and_overrides(
    distances_km: List[float],
    heights: List[float],
    exclusions: Optional[List[Dict[str, Any]]] = None,
    overrides: Optional[List[Dict[str, Any]]] = None,
    point_overrides: Optional[Dict[int, float]] = None,
    sample_indices: Optional[List[int]] = None,
) -> List[float]:
    """Aplica exclusiones por tramos kilométricos y sobreescrituras manuales de altura."""
    x = np.asarray(distances_km, dtype=np.float64)
    return _apply_exclusions_array(
        x,
        heights,
        exclusions=exclusions,
        overrides=overrides,
        point_overrides=point_overrides,
        sample_indices=sample_indices,
    ).tolist()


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

    x_arr = np.asarray(dists, dtype=np.float64)
    tree_arr = _apply_exclusions_array(
        x_arr,
        auto_canopy,
        exclusions=exclusions,
        overrides=overrides,
        point_overrides=point_overrides,
        sample_indices=s_indices,
    )
    bldg_arr = _apply_exclusions_array(
        x_arr,
        auto_buildings,
        exclusions=exclusions,
        overrides=None,
        point_overrides=point_building_overrides,
        sample_indices=s_indices,
    )

    elev_raw = [p.get("elevacion_terreno_m", p.get("elevacion_m", 0.0)) for p in points]
    elev_arr = np.asarray(elev_raw, dtype=np.float64)
    _apply_manual_obstacles(x_arr, bldg_arr, b_types, manual_obstacles)

    total_dist = float(x_arr[-1]) if len(x_arr) > 0 else 0.0
    d1_d2 = x_arr * np.maximum(total_dist - x_arr, 0.0)
    bulge_k = d1_d2 / (2.0 * EARTH_RADIUS_KM * 1.333) * 1000.0
    bulge_worst = d1_d2 / (2.0 * EARTH_RADIUS_KM * 0.667) * 1000.0
    max_obs = np.maximum(tree_arr, bldg_arr)

    combined_obs_top = elev_arr + bulge_k + max_obs
    combined_obs_worst = elev_arr + bulge_worst + max_obs

    los_arr = np.asarray([p.get("cota_los_m", 0.0) for p in points], dtype=np.float64)
    fresnel_arr = np.asarray([p.get("fresnel_inferior_m", 0.0) for p in points], dtype=np.float64)

    cota_top_r = np.round(combined_obs_top, 2)
    cota_worst_r = np.round(combined_obs_worst, 2)
    margen_los_r = np.round(los_arr - combined_obs_worst, 2)
    margen_fresnel_r = np.round(fresnel_arr - cota_top_r, 2)
    margen_despeje_r = np.minimum(margen_los_r, margen_fresnel_r)

    cota_top_list = cota_top_r.tolist()
    cota_worst_list = cota_worst_r.tolist()
    margen_los_list = margen_los_r.tolist()
    margen_fresnel_list = margen_fresnel_r.tolist()
    margen_despeje_list = margen_despeje_r.tolist()
    tree_r = np.round(tree_arr, 2).tolist()
    bldg_r = np.round(bldg_arr, 2).tolist()
    auto_c_r = np.round(np.asarray(auto_canopy, dtype=np.float64), 2).tolist()
    auto_b_r = np.round(np.asarray(auto_buildings, dtype=np.float64), 2).tolist()
    b_pres_r = np.round(np.asarray(b_presences, dtype=np.float64), 3).tolist()

    out_points = []
    for idx, p in enumerate(points):
        pt = dict(p)
        pt["elevacion_terreno_m"] = elev_raw[idx]
        cota_top = cota_top_list[idx]
        tree_h = tree_r[idx]
        bldg_h = bldg_r[idx]
        b_p = b_pres_r[idx]
        margen_los = margen_los_list[idx]
        margen_fresnel = margen_fresnel_list[idx]

        pt["altura_arbol_auto_m"] = auto_c_r[idx]
        pt["altura_arbol_m"] = tree_h
        pt["altura_edificio_auto_m"] = auto_b_r[idx]
        pt["altura_edificio_m"] = bldg_h
        pt["presencia_edificio"] = b_p
        pt["tipo_estructura"] = (
            b_types[idx]
            or (classify_structure_type(bldg_h, max(0.5, b_p)) if bldg_h > 0.5 else None)
        )
        pt["cota_obstruccion_m"] = cota_top
        pt["cota_los_worst_m"] = cota_worst_list[idx]
        pt["margen_los_m"] = margen_los
        pt["margen_fresnel_m"] = margen_fresnel
        pt["margen_despeje_m"] = margen_despeje_list[idx]
        pt["status"] = (
            "🔴 Obstruye LOS"
            if margen_los < 0
            else ("🟠 Invade Fresnel 60%" if margen_fresnel < 0 else "🟢 Despejado")
        )
        out_points.append(pt)

    return out_points
