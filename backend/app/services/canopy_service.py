"""Servicio de Vegetación y Arborización con Google Earth Engine (ETH 10m y GEDI).
Maneja la extracción satelital, zonas de exclusión, overrides manuales y obstáculos de torre/edificio.
"""

from typing import List, Dict, Any, Optional
import numpy as np
import pandas as pd

try:
    import ee
    EE_AVAILABLE = True
except ImportError:
    ee = None
    EE_AVAILABLE = False

from app.core.constants import ETH_CANOPY_ASSET, ETH_SD_ASSET, GEDI_MONTHLY_ASSET


def ee_initialize(project_id: Optional[str] = None):
    """Inicializa la sesión de Google Earth Engine."""
    if not EE_AVAILABLE:
        return False, "La librería earthengine-api no está instalada."
    try:
        if project_id:
            ee.Initialize(project=project_id)
        else:
            ee.Initialize()
        return True, "Google Earth Engine inicializado correctamente."
    except Exception as exc:
        return False, str(exc)


def sample_image_along_points(image, latitudes: List[float], longitudes: List[float], scale: int = 10) -> Dict[int, Any]:
    """Muestrea una imagen ráster de Earth Engine a lo largo de coordenadas geográficas."""
    points = [
        ee.Feature(ee.Geometry.Point([float(lon), float(lat)]), {"idx": int(i)})
        for i, (lat, lon) in enumerate(zip(latitudes, longitudes))
    ]
    fc = ee.FeatureCollection(points)
    sampled = image.sampleRegions(collection=fc, scale=scale, geometries=False)
    info = sampled.getInfo()
    values = {}
    for f in info.get("features", []):
        props = f.get("properties", {})
        idx = props.get("idx")
        if idx is not None:
            values[int(idx)] = props
    return values


def eth_canopy_profile(
    latitudes: List[float],
    longitudes: List[float],
    project_id: Optional[str] = None,
    include_uncertainty: bool = True,
) -> pd.DataFrame:
    """Extrae el perfil denso de altura de copas (10 m) del modelo ETH 2020 Sentinel-2 + GEDI."""
    ok, msg = ee_initialize(project_id)
    if not ok:
        raise RuntimeError(
            "No fue posible inicializar Google Earth Engine. "
            "Verifica earthengine authenticate y el proyecto configurado. "
            f"Detalle: {msg}"
        )

    canopy = ee.Image(ETH_CANOPY_ASSET).select([0], ["canopy_height_m"])
    values = sample_image_along_points(canopy, latitudes, longitudes, scale=10)

    sd_values = {}
    if include_uncertainty:
        try:
            sd = ee.Image(ETH_SD_ASSET).select([0], ["canopy_sd_m"])
            sd_values = sample_image_along_points(sd, latitudes, longitudes, scale=10)
        except Exception:
            sd_values = {}

    rows = []
    for i in range(len(latitudes)):
        p = values.get(i, {})
        raw_h = p.get("canopy_height_m")
        raw_sd = sd_values.get(i, {}).get("canopy_sd_m")
        try:
            h = float(raw_h) if raw_h is not None else np.nan
        except Exception:
            h = np.nan
        try:
            sdv = float(raw_sd) if raw_sd is not None else np.nan
        except Exception:
            sdv = np.nan

        # ETH usa 255 como sentinel de no-data
        if np.isfinite(h) and h >= 250:
            h = np.nan
        if np.isfinite(sdv) and sdv >= 250:
            sdv = np.nan

        rows.append({
            "canopy_height_m": h,
            "canopy_sd_m": sdv,
            "vegetation_detected": bool(np.isfinite(h) and h >= 1.0),
        })

    return pd.DataFrame(rows)


def gedi_fallback_profile(latitudes: List[float], longitudes: List[float], project_id: Optional[str] = None) -> pd.DataFrame:
    """Fallback usando muestras sparse GEDI RH98 si el activo ETH no está accesible."""
    ok, msg = ee_initialize(project_id)
    if not ok:
        raise RuntimeError(msg)

    points = [
        ee.Feature(ee.Geometry.Point([float(lon), float(lat)]), {"idx": int(i)})
        for i, (lat, lon) in enumerate(zip(latitudes, longitudes))
    ]
    fc = ee.FeatureCollection(points)

    def quality_mask(im):
        return im.updateMask(im.select("quality_flag").eq(1)).updateMask(im.select("degrade_flag").eq(0))

    dataset = (
        ee.ImageCollection(GEDI_MONTHLY_ASSET)
        .filterDate("2019-03-25", "2025-07-01")
        .map(quality_mask)
        .select("rh98")
    )
    image = dataset.median().select([0], ["canopy_height_m"])
    sampled = image.sampleRegions(collection=fc, scale=25, geometries=False).getInfo()
    values = {}
    for f in sampled.get("features", []):
        props = f.get("properties", {})
        if props.get("idx") is not None:
            values[int(props["idx"])] = props.get("canopy_height_m")

    rows = []
    for i in range(len(latitudes)):
        h = values.get(i)
        try:
            h = float(h) if h is not None else np.nan
        except Exception:
            h = np.nan
        rows.append({
            "canopy_height_m": h,
            "canopy_sd_m": np.nan,
            "vegetation_detected": bool(np.isfinite(h) and h >= 2.0),
        })
    return pd.DataFrame(rows)


def apply_exclusions(vdf: pd.DataFrame, exclusions: Optional[pd.DataFrame] = None) -> pd.DataFrame:
    """Aplica zonas de exclusión por tramos kilométricos [inicio_km, fin_km]."""
    out = vdf.copy()
    if exclusions is None or (isinstance(exclusions, pd.DataFrame) and exclusions.empty):
        return out

    ex_df = exclusions if isinstance(exclusions, pd.DataFrame) else pd.DataFrame(exclusions)
    mask = np.ones(len(out), dtype=bool)
    for row in ex_df.itertuples(index=False):
        try:
            a = float(getattr(row, "inicio_km", row[0]))
            b = float(getattr(row, "fin_km", row[1]))
        except Exception:
            continue
        if b < a:
            a, b = b, a
        mask &= ~out["distance_km"].between(a, b)

    out["auto_excluded"] = ~mask
    out.loc[~mask, "vegetation_detected"] = False
    out.loc[~mask, "canopy_height_m"] = np.nan
    if "canopy_sd_m" in out.columns:
        out.loc[~mask, "canopy_sd_m"] = np.nan
    return out


def apply_canopy_height_overrides(vdf: pd.DataFrame, overrides: Optional[pd.DataFrame] = None) -> pd.DataFrame:
    """Aplica alturas manuales de dosel por rangos kilométricos."""
    out = vdf.copy()
    if overrides is None or (isinstance(overrides, pd.DataFrame) and overrides.empty):
        return out

    ov_df = overrides if isinstance(overrides, pd.DataFrame) else pd.DataFrame(overrides)
    x = out["distance_km"].to_numpy(dtype=float)
    for row in ov_df.itertuples(index=False):
        try:
            a = float(getattr(row, "inicio_km", row[0]))
            b = float(getattr(row, "fin_km", row[1]))
            h = max(0.0, float(getattr(row, "altura_m", row[2])))
            enabled = bool(getattr(row, "activo", True))
        except Exception:
            continue
        if not enabled:
            continue
        if b < a:
            a, b = b, a
        hit = (x >= a) & (x <= b)
        if not hit.any():
            continue
        out.loc[hit, "canopy_height_m"] = h
        out.loc[hit, "vegetation_detected"] = h >= 1.0
        if "canopy_sd_m" in out.columns:
            out.loc[hit, "canopy_sd_m"] = np.nan

    out["canopy_top_m"] = out["elevation_m"] + out["canopy_height_m"].clip(lower=0)
    out.loc[~out["vegetation_detected"].fillna(False), "canopy_top_m"] = np.nan
    return out


def apply_canopy_point_overrides(vdf: pd.DataFrame, overrides: Optional[Any] = None) -> pd.DataFrame:
    """Aplica alturas manuales editadas puntualmente en tabla de vegetación."""
    out = vdf.copy()
    if overrides is None or (isinstance(overrides, pd.DataFrame) and overrides.empty) or "distance_km" not in out.columns:
        return out
    ov_df = overrides if isinstance(overrides, pd.DataFrame) else pd.DataFrame(overrides)
    x = out["distance_km"].to_numpy(dtype=float)
    for row in ov_df.itertuples(index=False):
        try:
            d = float(getattr(row, "distance_km", row[0]))
            h = max(0.0, float(getattr(row, "altura_m", row[1])))
            active = bool(getattr(row, "activo", True))
        except Exception:
            continue
        if not active:
            continue
        step = float(np.nanmedian(np.diff(x))) if len(x) > 1 else 0.01
        hit = np.abs(x - d) <= max(step * 1.5, 0.005)
        out.loc[hit, "canopy_height_m"] = h
        out.loc[hit, "vegetation_detected"] = h >= 1.0
        if "canopy_sd_m" in out.columns:
            out.loc[hit, "canopy_sd_m"] = np.nan
    out["canopy_top_m"] = out["elevation_m"] + out["canopy_height_m"].clip(lower=0)
    out.loc[~out["vegetation_detected"].fillna(False), "canopy_top_m"] = np.nan
    return out


def contiguous_segments(mask):
    """Devuelve los rangos [inicio, fin] de segmentos contiguos verdaderos en una máscara booleana."""
    mask = np.asarray(mask, dtype=bool)
    if len(mask) == 0:
        return []
    changes = np.diff(mask.astype(int))
    starts = list(np.where(changes == 1)[0] + 1)
    ends = list(np.where(changes == -1)[0] + 1)
    if mask[0]:
        starts.insert(0, 0)
    if mask[-1]:
        ends.append(len(mask))
    return list(zip(starts, ends))


def add_manual_obstacles(vdf: pd.DataFrame, obstacles: Optional[pd.DataFrame] = None) -> pd.DataFrame:
    """Superpone obstáculos manuales (torres, edificios, árboles individuales)."""
    out = vdf.copy()
    out["manual_obstacle_top_m"] = np.nan
    out["manual_obstacle_name"] = ""

    if obstacles is None or (isinstance(obstacles, pd.DataFrame) and obstacles.empty):
        out["final_obstruction_top_m"] = out.get("canopy_top_m", np.nan)
        return out

    obs_df = obstacles if isinstance(obstacles, pd.DataFrame) else pd.DataFrame(obstacles)
    x = out["distance_km"].to_numpy(dtype=float)
    terrain = out["elevation_m"].to_numpy(dtype=float)
    manual_top = np.full(len(out), np.nan)
    names = np.array([""] * len(out), dtype=object)

    for row in obs_df.itertuples(index=False):
        try:
            center = float(getattr(row, "distancia_km", getattr(row, "dist_km", 0.0)))
            width = max(0.01, float(getattr(row, "ancho_m", 10.0)))
            height = max(0.0, float(getattr(row, "altura_m", getattr(row, "height_m", 0.0))))
            enabled = bool(getattr(row, "activo", True))
            nombre = str(getattr(row, "nombre", "Obstáculo"))
        except Exception:
            continue
        if not enabled:
            continue
        left = center - width / 2000.0
        right = center + width / 2000.0
        hit = (x >= left) & (x <= right)
        if not hit.any():
            idx = int(np.argmin(np.abs(x - center)))
            hit[idx] = True

        tops = np.interp(x[hit], x, terrain) + height
        replace = np.isnan(manual_top[hit]) | (tops > manual_top[hit])
        idxs = np.where(hit)[0]
        manual_top[idxs[replace]] = tops[replace]
        names[idxs[replace]] = nombre

    out["manual_obstacle_top_m"] = manual_top
    out["manual_obstacle_name"] = names
    
    canopy_top = out["canopy_top_m"].to_numpy(dtype=float) if "canopy_top_m" in out.columns else np.full(len(out), np.nan)
    out["final_obstruction_top_m"] = np.nanmax(np.vstack([canopy_top, manual_top]), axis=0)
    return out


def build_complete_profile(
    elevation_df: pd.DataFrame,
    canopy_df: Optional[pd.DataFrame],
    geometry_df: pd.DataFrame,
    exclusions: Optional[Any] = None,
    overrides: Optional[Any] = None,
    obstacles: Optional[Any] = None,
) -> pd.DataFrame:
    """Construye y fusiona la envolvente completa de terreno, dosel vegetal y obstáculos."""
    out = elevation_df.copy().reset_index(drop=True)

    if canopy_df is not None and not canopy_df.empty:
        c_cols = ["canopy_height_m", "canopy_sd_m", "vegetation_detected"]
        for c in c_cols:
            if c in canopy_df.columns:
                out[c] = canopy_df[c].reset_index(drop=True)
    else:
        out["canopy_height_m"] = np.nan
        out["canopy_sd_m"] = np.nan
        out["vegetation_detected"] = False

    # Incorporar columnas geométricas
    for col in ["los_m", "los_worst_m", "f1_radius_m", "fresnel_60_m", "fresnel_upper_m", "fresnel_lower_m", "clearance_terrain_m"]:
        if col in geometry_df.columns:
            out[col] = geometry_df[col].reset_index(drop=True)

    out["canopy_top_m"] = out["elevation_m"] + out["canopy_height_m"].clip(lower=0)
    out.loc[~out["vegetation_detected"].fillna(False), "canopy_top_m"] = np.nan

    out = apply_exclusions(out, exclusions)
    out = apply_canopy_height_overrides(out, overrides)
    out = add_manual_obstacles(out, obstacles)

    # Calcular holguras contra la obstrucción final (árbol o estructura manual)
    obstruction = out["final_obstruction_top_m"].to_numpy(dtype=float)
    has_obs = np.isfinite(obstruction)

    out["los_clearance_m"] = np.where(has_obs, out["los_worst_m"] - obstruction, out["clearance_terrain_m"])
    out["fresnel_clearance_m"] = np.where(has_obs, out["fresnel_lower_m"] - obstruction, out["clearance_terrain_m"])

    # Asignar estados de advertencia
    conditions = [
        out["los_clearance_m"] < 0,
        out["fresnel_clearance_m"] < 0,
        ~has_obs,
    ]
    choices = [
        "🔴 Obstruye LOS",
        "🟠 Invade Fresnel 60%",
        "🟢 Despejado (Sin vegetación)",
    ]
    out["status"] = np.select(conditions, choices, default="🟢 Despejado")

    return out
