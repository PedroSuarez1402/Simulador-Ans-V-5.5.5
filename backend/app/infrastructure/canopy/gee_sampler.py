"""Muestreo satelital en Google Earth Engine (ETH 10m, Google Open Buildings 2.5D y respaldo GEDI)."""

import logging
import os
import threading
from typing import Dict, List, Optional, Tuple

from app.core.config import settings
from app.domain.constants import ETH_CANOPY_ASSET, GEDI_MONTHLY_ASSET
from app.infrastructure.canopy.cache import _BUILDINGS_CACHE, _CANOPY_CACHE
from app.infrastructure.canopy.osm_client import (
    classify_structure_type,
    query_osm_corridor_structures,
)

logger = logging.getLogger(__name__)
_CANOPY_INFLIGHT_LOCK = threading.Lock()
_CANOPY_INFLIGHT: Dict[
    str,
    Tuple[
        threading.Event,
        Optional[Tuple[List[float], List[float], List[float], List[Optional[str]]]],
    ],
] = {}

OPEN_BUILDINGS_25D_ASSET = "GOOGLE/Research/open-buildings-temporal/v1"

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
        creds_path = (os.environ.get("GOOGLE_APPLICATION_CREDENTIALS") or "").strip()
        if creds_path and os.path.isfile(creds_path):
            import google.auth

            creds, _ = google.auth.default(
                scopes=["https://www.googleapis.com/auth/earthengine"]
            )
            if proj:
                ee.Initialize(credentials=creds, project=proj)
            else:
                ee.Initialize(credentials=creds)
        elif proj:
            ee.Initialize(project=proj)
        else:
            ee.Initialize()
        return True, "Google Earth Engine autenticado correctamente."
    except Exception as exc:
        return False, f"Fallo al autenticar Earth Engine: {exc}"


def sample_canopy_and_buildings_gee(
    latitudes: List[float],
    longitudes: List[float],
    project_id: Optional[str] = None,
) -> Tuple[List[float], List[float], List[float], List[Optional[str]]]:
    """Consulta ETH 10m + Open Buildings 2.5D en GEE y cruza con OpenStreetMap Overpass."""
    n = len(latitudes)
    if n == 0:
        return [], [], [], []

    proj = (project_id or settings.EE_PROJECT or "proyecto-radio-enlace").strip()
    cache_key = (
        f"{round(latitudes[0], 5)},{round(longitudes[0], 5)}_"
        f"{round(latitudes[-1], 5)},{round(longitudes[-1], 5)}_"
        f"{n}_{proj}"
    )

    cached_canopy = _CANOPY_CACHE.get(cache_key)
    cached_buildings = _BUILDINGS_CACHE.get(cache_key)
    if cached_canopy is not None and cached_buildings is not None:
        b_h, b_p, b_t = cached_buildings
        return list(cached_canopy), list(b_h), list(b_p), list(b_t)
    if cached_canopy is None and cached_buildings is not None:
        _BUILDINGS_CACHE.invalidate(cache_key)
    elif cached_canopy is not None and cached_buildings is None:
        _CANOPY_CACHE.invalidate(cache_key)

    leader_event: Optional[threading.Event] = None
    wait_event: Optional[threading.Event] = None
    with _CANOPY_INFLIGHT_LOCK:
        cached_canopy = _CANOPY_CACHE.get(cache_key)
        cached_buildings = _BUILDINGS_CACHE.get(cache_key)
        if cached_canopy is not None and cached_buildings is not None:
            b_h, b_p, b_t = cached_buildings
            return list(cached_canopy), list(b_h), list(b_p), list(b_t)
        inflight = _CANOPY_INFLIGHT.get(cache_key)
        if inflight is not None:
            wait_event = inflight[0]
        else:
            leader_event = threading.Event()
            _CANOPY_INFLIGHT[cache_key] = (leader_event, None)

    if wait_event is not None:
        wait_event.wait(timeout=35.0)
        cached_canopy = _CANOPY_CACHE.get(cache_key)
        cached_buildings = _BUILDINGS_CACHE.get(cache_key)
        if cached_canopy is not None and cached_buildings is not None:
            b_h, b_p, b_t = cached_buildings
            return list(cached_canopy), list(b_h), list(b_p), list(b_t)
        with _CANOPY_INFLIGHT_LOCK:
            done_holder = _CANOPY_INFLIGHT.get(cache_key)
            if done_holder and done_holder[1] is not None:
                c_res, bh_res, bp_res, bt_res = done_holder[1]
                return list(c_res), list(bh_res), list(bp_res), list(bt_res)

    own_event = leader_event or threading.Event()
    if leader_event is None:
        with _CANOPY_INFLIGHT_LOCK:
            _CANOPY_INFLIGHT[cache_key] = (own_event, None)

    try:
        result = _sample_canopy_and_buildings_uncached(latitudes, longitudes, proj, cache_key, n)
        with _CANOPY_INFLIGHT_LOCK:
            _CANOPY_INFLIGHT[cache_key] = (own_event, result)
        return result
    finally:
        own_event.set()
        with _CANOPY_INFLIGHT_LOCK:
            if _CANOPY_INFLIGHT.get(cache_key, (None,))[0] is own_event:
                _CANOPY_INFLIGHT.pop(cache_key, None)


def _sample_canopy_and_buildings_uncached(
    latitudes: List[float],
    longitudes: List[float],
    proj: str,
    cache_key: str,
    n: int,
) -> Tuple[List[float], List[float], List[float], List[Optional[str]]]:
    ok, msg = ee_initialize(proj)
    if not ok:
        logger.warning(f"No se pudo inicializar GEE con proyecto '{proj}': {msg}")
        return [0.0] * n, [0.0] * n, [0.0] * n, [None] * n

    osm_hits = query_osm_corridor_structures(latitudes, longitudes)

    try:
        points = [
            ee.Feature(ee.Geometry.Point([float(lon), float(lat)]).buffer(6), {"idx": int(i)})
            for i, (lat, lon) in enumerate(zip(latitudes, longitudes))
        ]
        fc = ee.FeatureCollection(points)

        canopy_img = ee.Image(ETH_CANOPY_ASSET).select([0], ["canopy_height_m"]).unmask(0)
        b_col = ee.ImageCollection(OPEN_BUILDINGS_25D_ASSET).filterBounds(fc.geometry())
        b_img = (
            b_col.qualityMosaic("building_presence")
            .select(["building_presence", "building_height"])
            .unmask(0)
        )

        sampled = ee.Image.cat([canopy_img, b_img]).reduceRegions(
            collection=fc,
            reducer=ee.Reducer.max(),
            scale=4,
        ).getInfo()

        canopy_vals: Dict[int, float] = {}
        b_height_vals: Dict[int, float] = {}
        b_pres_vals: Dict[int, float] = {}

        for feat in sampled.get("features", []):
            props = feat.get("properties", {})
            idx = props.get("idx")
            if idx is None:
                continue
            i_idx = int(idx)

            c_h = props.get("canopy_height_m")
            if c_h is not None:
                val_c = float(c_h)
                canopy_vals[i_idx] = val_c if 0.0 < val_c < 250.0 else 0.0

            b_p = float(props.get("building_presence") or 0.0)
            b_h = float(props.get("building_height") or 0.0)
            b_pres_vals[i_idx] = round(b_p, 3)
            b_height_vals[i_idx] = round(b_h, 2) if (b_p >= 0.25 and b_h >= 2.2) else 0.0

        out_canopy: List[float] = []
        out_b_height: List[float] = []
        out_b_pres: List[float] = []
        out_b_type: List[Optional[str]] = []

        for i in range(n):
            c_val = canopy_vals.get(i, 0.0)
            bh_val = b_height_vals.get(i, 0.0)
            bp_val = b_pres_vals.get(i, 0.0)
            osm_info = osm_hits.get(i)

            if osm_info is not None:
                osm_h, osm_label = osm_info
                if bh_val < 2.5:
                    bh_val = round(osm_h, 2)
                    bp_val = max(bp_val, 0.85)
                s_type = classify_structure_type(bh_val, bp_val, osm_tag=osm_label)
            else:
                s_type = classify_structure_type(bh_val, bp_val)

            if bp_val >= 0.45 and bh_val >= 3.0 and c_val > 0.0 and bh_val >= c_val * 0.65:
                c_val = 0.0

            out_canopy.append(round(c_val, 2))
            out_b_height.append(round(bh_val, 2))
            out_b_pres.append(round(bp_val, 3))
            out_b_type.append(s_type)

        if any(v > 0 for v in out_canopy) or any(v > 0 for v in out_b_height):
            _CANOPY_CACHE[cache_key] = list(out_canopy)
            _BUILDINGS_CACHE[cache_key] = (list(out_b_height), list(out_b_pres), list(out_b_type))

        return out_canopy, out_b_height, out_b_pres, out_b_type

    except Exception as gee_err:
        logger.warning(f"Consulta combinada GEE falló ({gee_err}). Intentando respaldo ETH/GEDI...")
        fallback_c = sample_canopy_gedi(latitudes, longitudes, project_id=proj)
        return fallback_c, [0.0] * n, [0.0] * n, [None] * n


def sample_canopy_eth(
    latitudes: List[float],
    longitudes: List[float],
    project_id: Optional[str] = None,
) -> List[float]:
    """Envoltorio compatible que retorna la lista de alturas de dosel arbóreo."""
    c_heights, _, _, _ = sample_canopy_and_buildings_gee(latitudes, longitudes, project_id=project_id)
    return c_heights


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
