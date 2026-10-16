"""Servicio de Detección de Dosel Vegetal (Arborización) y Obstáculos.

Consulta modelos de dosel satelital de Google Earth Engine (ETH Zurich 10m y GEDI),
aplica reglas de exclusión y sobreescritura manual, y calcula la envolvente combinada
de despeje y holguras de Fresnel.
"""

import logging
from typing import Any, Dict, List, Optional
import numpy as np
from app.core.config import settings
from app.core.constants import ETH_CANOPY_ASSET, GEDI_MONTHLY_ASSET

logger = logging.getLogger(__name__)

try:
    import ee
    EE_AVAILABLE = True
except ImportError:
    EE_AVAILABLE = False


def ee_initialize(project_id: Optional[str] = None) -> tuple[bool, str]:
    """Inicializa la sesión de Google Earth Engine si está disponible."""
    if not EE_AVAILABLE:
        return False, "La librería earthengine-api no está instalada en el entorno."
    try:
        proj = project_id or settings.EE_PROJECT
        if proj:
            ee.Initialize(project=proj)
        else:
            ee.Initialize()
        return True, "Google Earth Engine autenticado correctamente."
    except Exception as exc:
        return False, f"Fallo al autenticar Earth Engine: {exc}"


_CANOPY_CACHE: Dict[str, List[float]] = {}


def sample_canopy_eth(
    latitudes: List[float],
    longitudes: List[float],
    project_id: Optional[str] = None,
) -> List[float]:
    """Consulta la altura de árboles en metros usando el modelo denso ETH 2020 (10m).

    Args:
        latitudes: Lista de latitudes de la trayectoria.
        longitudes: Lista de longitudes de la trayectoria.
        project_id: ID de proyecto de Google Cloud con Earth Engine habilitado.

    Returns:
        List[float]: Alturas de árbol en metros o 0.0 si no hay vegetación/datos.
    """
    if not latitudes or not longitudes:
        return []

    proj = (project_id or settings.EE_PROJECT or "proyecto-radio-enlace").strip()
    cache_key = (
        f"{round(latitudes[0], 5)},{round(longitudes[0], 5)}_"
        f"{round(latitudes[-1], 5)},{round(longitudes[-1], 5)}_"
        f"{len(latitudes)}_{proj}"
    )
    if cache_key in _CANOPY_CACHE:
        return list(_CANOPY_CACHE[cache_key])

    ok, msg = ee_initialize(proj)
    if not ok:
        logger.warning(f"No se pudo inicializar GEE con proyecto '{proj}': {msg}")
        return [0.0] * len(latitudes)

    try:
        points = [
            ee.Feature(ee.Geometry.Point([float(lon), float(lat)]), {"idx": int(i)})
            for i, (lat, lon) in enumerate(zip(latitudes, longitudes))
        ]
        fc = ee.FeatureCollection(points)
        canopy = ee.Image(ETH_CANOPY_ASSET).select([0], ["canopy_height_m"])
        sampled = canopy.sampleRegions(collection=fc, scale=10, geometries=False).getInfo()

        values = {}
        for feat in sampled.get("features", []):
            props = feat.get("properties", {})
            idx = props.get("idx")
            h = props.get("canopy_height_m")
            if idx is not None and h is not None:
                # El valor 255 es no-data en uint8
                val = float(h)
                values[int(idx)] = val if val < 250 else 0.0

        result = [values.get(i, 0.0) for i in range(len(latitudes))]
        if any(v > 0 for v in result):
            _CANOPY_CACHE[cache_key] = list(result)
        return result
    except Exception as eth_err:
        logger.warning(f"ETH Canopy 10m no disponible ({eth_err}). Intentando respaldo GEDI...")
        return sample_canopy_gedi(latitudes, longitudes, project_id=proj)


def sample_canopy_gedi(
    latitudes: List[float],
    longitudes: List[float],
    project_id: Optional[str] = None,
) -> List[float]:
    """Respaldo a observaciones satelitales GEDI RH98 cuando el asset ETH no responde."""
    ok, _ = ee_initialize(project_id)
    if not ok:
        return [0.0] * len(latitudes)

    try:
        points = [
            ee.Feature(ee.Geometry.Point([float(lon), float(lat)]), {"idx": int(i)})
            for i, (lat, lon) in enumerate(zip(latitudes, longitudes))
        ]
        fc = ee.FeatureCollection(points)

        def quality_mask(im):
            return im.updateMask(im.select("quality_flag").eq(1)).updateMask(
                im.select("degrade_flag").eq(0)
            )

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
                h = props.get("canopy_height_m")
                values[int(props["idx"])] = float(h) if h is not None and float(h) > 0 else 0.0
        return [values.get(i, 0.0) for i in range(len(latitudes))]
    except Exception as gedi_err:
        logger.warning(f"GEDI tampoco disponible ({gedi_err}).")
        return [0.0] * len(latitudes)


def apply_exclusions_and_overrides(
    distances_km: List[float],
    canopy_heights: List[float],
    exclusions: Optional[List[Dict[str, Any]]] = None,
    overrides: Optional[List[Dict[str, Any]]] = None,
    point_overrides: Optional[Dict[int, float]] = None,
    sample_indices: Optional[List[int]] = None,
) -> List[float]:
    """Aplica exclusiones por tramos kilométricos y sobreescrituras manuales de altura.

    Args:
        distances_km: Distancia de cada punto a lo largo del enlace en km.
        canopy_heights: Alturas originales detectadas del árbol en metros.
        exclusions: Lista de dicts con 'inicio_km' y 'fin_km'.
        overrides: Lista de dicts con 'inicio_km', 'fin_km', 'altura_m' y 'activo'.
        point_overrides: Diccionario {sample_index: altura_m} para ediciones puntuales.
        sample_indices: Lista de sample_index correspondientes a cada punto.

    Returns:
        List[float]: Alturas de vegetación modificadas.
    """
    x = np.array(distances_km, dtype=float)
    h = np.array(canopy_heights, dtype=float)

    # 1. Aplicar exclusiones (borra vegetación en el tramo)
    if exclusions:
        for ex in exclusions:
            try:
                a = float(ex.get("inicio_km", 0.0))
                b = float(ex.get("fin_km", 0.0))
                if b < a:
                    a, b = b, a
                mask = (x >= a) & (x <= b)
                h[mask] = 0.0
            except Exception:
                continue

    # 2. Aplicar sobreescrituras manuales por rango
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
                mask = (x >= a) & (x <= b)
                h[mask] = new_h
            except Exception:
                continue

    # 3. Aplicar sobreescrituras puntuales de la tabla interactiva
    if point_overrides:
        idx_list = sample_indices if sample_indices is not None else list(range(len(h)))
        for pos, s_idx in enumerate(idx_list):
            if int(s_idx) in point_overrides:
                h[pos] = max(0.0, float(point_overrides[int(s_idx)]))
            elif str(s_idx) in point_overrides:
                h[pos] = max(0.0, float(point_overrides[str(s_idx)]))  # type: ignore

    return [round(float(val), 2) for val in h]


def compute_combined_canopy_profile(
    points: List[Dict[str, Any]],
    exclusions: Optional[List[Dict[str, Any]]] = None,
    overrides: Optional[List[Dict[str, Any]]] = None,
    point_overrides: Optional[Dict[int, float]] = None,
    manual_obstacles: Optional[List[Dict[str, Any]]] = None,
    project_id: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Combina el perfil topográfico con la altura de vegetación y obstáculos manuales.

    Calcula la cota superior del obstáculo (elevación + árbol/estructura) y los márgenes
    de despeje respecto a la línea de vista (LOS) y el primer radio de Fresnel al 60%.
    """
    if not points:
        return []

    lats = [p["lat"] for p in points]
    lons = [p["lon"] for p in points]
    dists = [p["distancia_km"] for p in points]
    s_indices = [int(p.get("sample_index", idx)) for idx, p in enumerate(points)]

    # Detección inicial satelital (altura_arbol_auto_m) o consulta a Earth Engine
    auto_canopy = [float(p.get("altura_arbol_auto_m") or 0.0) for p in points]
    if all(h == 0.0 for h in auto_canopy):
        existing_canopy = [float(p.get("altura_arbol_m") or 0.0) for p in points]
        if any(h > 0.0 for h in existing_canopy):
            auto_canopy = existing_canopy
        else:
            auto_canopy = sample_canopy_eth(lats, lons, project_id=project_id)

    # Aplicar exclusiones, overrides por rango y overrides puntuales
    adjusted_canopy = apply_exclusions_and_overrides(
        dists,
        auto_canopy,
        exclusions=exclusions,
        overrides=overrides,
        point_overrides=point_overrides,
        sample_indices=s_indices,
    )

    x_arr = np.array(dists, dtype=float)
    elev_arr = np.array(
        [p.get("elevacion_terreno_m", p.get("elevacion_m", 0.0)) for p in points],
        dtype=float,
    )
    canopy_top_arr = elev_arr + np.array(adjusted_canopy, dtype=float)

    # Superponer obstáculos manuales (edificios, postes) si existen
    if manual_obstacles:
        for obs in manual_obstacles:
            try:
                if not obs.get("activo", True):
                    continue
                d_center = float(obs.get("distancia_km", 0.0))
                h_obs = max(0.0, float(obs.get("altura_m", 0.0)))
                w_obs = max(0.005, float(obs.get("ancho_m", 10.0)) / 1000.0)  # Convertir a km
                left = d_center - (w_obs / 2.0)
                right = d_center + (w_obs / 2.0)
                mask = (x_arr >= left) & (x_arr <= right)
                if not mask.any():
                    closest_idx = int(np.argmin(np.abs(x_arr - d_center)))
                    mask[closest_idx] = True

                top_obs = elev_arr[mask] + h_obs
                canopy_top_arr[mask] = np.maximum(canopy_top_arr[mask], top_obs)
            except Exception:
                continue

    out_points = []
    for idx, p in enumerate(points):
        pt = dict(p)
        pt["elevacion_terreno_m"] = pt.get("elevacion_terreno_m", pt.get("elevacion_m", 0.0))
        cota_top = round(float(canopy_top_arr[idx]), 2)
        auto_h = round(float(auto_canopy[idx]), 2)
        tree_h = round(float(adjusted_canopy[idx]), 2)
        pt["altura_arbol_auto_m"] = auto_h
        pt["altura_arbol_m"] = tree_h
        pt["cota_obstruccion_m"] = cota_top

        # Holguras respecto a LOS (peor caso o efectivo) y Fresnel 60%
        los_ref = pt.get("cota_los_worst_m")
        if los_ref is None:
            los_ref = pt.get("cota_los_m", pt.get("los_worst_m", 0.0))
        fresnel_ref = pt.get("fresnel_inferior_m", 0.0)

        margen_los = round(float(los_ref) - cota_top, 2)
        margen_fresnel = round(float(fresnel_ref) - cota_top, 2)

        pt["margen_los_m"] = margen_los
        pt["margen_fresnel_m"] = margen_fresnel
        pt["margen_despeje_m"] = min(margen_los, margen_fresnel)

        # Clasificación visual estricta
        if margen_los < 0:
            pt["status"] = "🔴 Obstruye LOS"
        elif margen_fresnel < 0:
            pt["status"] = "🟠 Invade Fresnel 60%"
        else:
            pt["status"] = "🟢 Despejado"

        out_points.append(pt)

    return out_points
