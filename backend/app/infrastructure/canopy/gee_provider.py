"""Servicio de Detección de Dosel Vegetal (Arborización) y Polígonos/Alturas Reales de Edificaciones.

Consulta modelos satelitales reales de Google Earth Engine:
1. Dosel arbóreo: ETH Zurich 10m (`users/nlang/ETH_GlobalCanopyHeight_2020_10m_v1`) y respaldo GEDI.
2. Edificaciones y estructuras 2.5D: Google Research Open Buildings 2.5D Temporal (`GOOGLE/Research/open-buildings-temporal/v1`, 4m)
   combinado con OpenStreetMap Overpass API para clasificación de torres, bodegas, edificios y casas.
"""

import copy
from collections import OrderedDict
import logging
import threading
import time
from typing import Any, Dict, List, Optional, Tuple
import httpx
import numpy as np
from app.core.config import settings
from app.domain.constants import DEFAULT_K_FACTOR, EARTH_RADIUS_KM, ETH_CANOPY_ASSET, GEDI_MONTHLY_ASSET

logger = logging.getLogger(__name__)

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
        if proj:
            ee.Initialize(project=proj)
        else:
            ee.Initialize()
        return True, "Google Earth Engine autenticado correctamente."
    except Exception as exc:
        return False, f"Fallo al autenticar Earth Engine: {exc}"


def _clone_cached_data(data: Any) -> Any:
    """Clonación defensiva eficiente sin la sobrecarga de deepcopy."""
    if isinstance(data, list):
        return [float(x) if isinstance(x, (int, float)) else x for x in data]
    if isinstance(data, tuple):
        return tuple(_clone_cached_data(x) for x in data)
    return copy.deepcopy(data)


class BoundedTTLCache:
    """Caché LRU en memoria con expiración temporal (TTL) y límite máximo acotado.

    Garantiza:
    - Límite máximo de elementos configurable para prevenir fugas de RAM.
    - Política de desalojo LRU (Least Recently Used) basada en OrderedDict.
    - Expiración determinista por tiempo de vida (TTL).
    - Protección contra condiciones de carrera mediante threading.Lock sin retención de bloqueos durante clonaciones.
    - Copias defensivas eficientes para evitar mutaciones externas en memoria.
    - Métricas de diagnóstico en tiempo real (hits, misses, evictions, expirations).
    """

    def __init__(self, maxsize: int = 500, ttl_seconds: float = 86400.0, name: str = "cache"):
        self.maxsize = max(1, int(maxsize))
        self.ttl_seconds = max(0.0, float(ttl_seconds))
        self.name = name
        self._store: OrderedDict[str, Tuple[float, Any]] = OrderedDict()
        self._lock = threading.Lock()
        self._hits = 0
        self._misses = 0
        self._evictions = 0
        self._expirations = 0

    def get(self, key: str, default: Any = None) -> Any:
        with self._lock:
            if key not in self._store:
                self._misses += 1
                return default
            inserted_at, val = self._store[key]
            if self.ttl_seconds > 0 and (time.time() - inserted_at) > self.ttl_seconds:
                del self._store[key]
                self._expirations += 1
                self._misses += 1
                return default
            self._store.move_to_end(key)
            self._hits += 1

        # Clonar fuera del bloqueo crítico para maximizar rendimiento multihilo
        return _clone_cached_data(val)

    def set(self, key: str, val: Any) -> None:
        # Clonar defensivamente antes de adquirir el bloqueo
        cloned = _clone_cached_data(val)
        with self._lock:
            if key in self._store:
                self._store.move_to_end(key)
            self._store[key] = (time.time(), cloned)
            if len(self._store) > self.maxsize:
                self._store.popitem(last=False)
                self._evictions += 1

    def __contains__(self, key: str) -> bool:
        with self._lock:
            if key not in self._store:
                return False
            inserted_at, _ = self._store[key]
            if self.ttl_seconds > 0 and (time.time() - inserted_at) > self.ttl_seconds:
                del self._store[key]
                self._expirations += 1
                return False
            return True

    def __getitem__(self, key: str) -> Any:
        res = self.get(key)
        if res is None:
            raise KeyError(key)
        return res

    def __setitem__(self, key: str, val: Any) -> None:
        self.set(key, val)

    def __len__(self) -> int:
        with self._lock:
            return len(self._store)

    def invalidate(self, key: str) -> bool:
        with self._lock:
            if key in self._store:
                del self._store[key]
                return True
            return False

    def clear(self, reset_stats: bool = False) -> None:
        with self._lock:
            self._store.clear()
            if reset_stats:
                self._hits = 0
                self._misses = 0
                self._evictions = 0
                self._expirations = 0

    def get_stats(self) -> Dict[str, Any]:
        with self._lock:
            total_queries = self._hits + self._misses
            hit_ratio = round((self._hits / total_queries) * 100, 2) if total_queries > 0 else 0.0
            return {
                "name": self.name,
                "current_size": len(self._store),
                "maxsize": self.maxsize,
                "ttl_seconds": self.ttl_seconds,
                "hits": self._hits,
                "misses": self._misses,
                "evictions": self._evictions,
                "expirations": self._expirations,
                "hit_ratio_pct": hit_ratio,
            }


_CANOPY_CACHE = BoundedTTLCache(
    maxsize=settings.CANOPY_CACHE_MAX_SIZE,
    ttl_seconds=settings.CANOPY_CACHE_TTL_SECONDS,
    name="canopy_cache",
)
_BUILDINGS_CACHE = BoundedTTLCache(
    maxsize=settings.BUILDINGS_CACHE_MAX_SIZE,
    ttl_seconds=settings.BUILDINGS_CACHE_TTL_SECONDS,
    name="buildings_cache",
)


def invalidate_canopy_and_buildings(cache_key: str) -> None:
    """Invalida de forma atómica y coherente la clave en ambas cachés."""
    _CANOPY_CACHE.invalidate(cache_key)
    _BUILDINGS_CACHE.invalidate(cache_key)


def get_canopy_cache_diagnostics() -> Dict[str, Any]:
    """Retorna métricas de diagnóstico sobre el uso y estado de las cachés en memoria."""
    return {
        "canopy": _CANOPY_CACHE.get_stats(),
        "buildings": _BUILDINGS_CACHE.get_stats(),
    }


def clear_canopy_and_buildings_cache(reset_stats: bool = False) -> None:
    """Limpia de forma controlada ambas cachés en memoria."""
    _CANOPY_CACHE.clear(reset_stats=reset_stats)
    _BUILDINGS_CACHE.clear(reset_stats=reset_stats)


def _classify_structure_type(height_m: float, presence: float, osm_tag: Optional[str] = None) -> Optional[str]:
    """Clasifica el tipo de estructura física según etiqueta cartográfica OSM y altura satelital 2.5D."""
    if osm_tag:
        return osm_tag
    if height_m <= 0.5 or presence < 0.22:
        return None
    if height_m >= 14.0:
        return "Edificio / Nave Alta"
    if height_m >= 7.5:
        return "Bodega / Edificio"
    return "Casa / Estructura"


def _query_osm_corridor_structures(
    latitudes: List[float],
    longitudes: List[float],
) -> Dict[int, Tuple[float, str]]:
    """
    Consulta la API pública gratuita Overpass (OpenStreetMap) en un corredor estrecho alrededor
    de la trayectoria para identificar torres de comunicaciones/energía (`man_made=tower`/`mast`),
    bodegas (`building=warehouse`/`industrial`) y edificios etiquetados.
    Retorna {sample_index: (altura_estimada_osm_m, etiqueta_tipo)}.
    """
    if not latitudes or not longitudes:
        return {}

    try:
        # Submuestrear hasta ~25 puntos a lo largo del enlace para armar un filtro Overpass rápido (around:25m)
        step = max(1, len(latitudes) // 25)
        sampled_coords = [
            f"{latitudes[i]:.5f},{longitudes[i]:.5f}"
            for i in range(0, len(latitudes), step)
        ]
        if f"{latitudes[-1]:.5f},{longitudes[-1]:.5f}" not in sampled_coords:
            sampled_coords.append(f"{latitudes[-1]:.5f},{longitudes[-1]:.5f}")

        poly_line = ",".join(sampled_coords)
        query = (
            f"[out:json][timeout:4];("
            f'way["building"](around:18,{poly_line});'
            f'node["man_made"~"tower|mast|communications_tower|water_tower"](around:25,{poly_line});'
            f'way["man_made"~"tower|mast|communications_tower|works|storage_tank"](around:20,{poly_line});'
            f");out center tags;"
        )
        with httpx.Client(timeout=4.5) as client:
            resp = client.post("https://overpass-api.de/api/interpreter", data={"data": query})
            if resp.status_code != 200:
                return {}
            data = resp.json()

        elements = data.get("elements", [])
        if not elements:
            return {}

        lats_arr = np.array(latitudes, dtype=float)
        lons_arr = np.array(longitudes, dtype=float)
        hits: Dict[int, Tuple[float, str]] = {}

        for el in elements:
            lat_el = el.get("lat") or (el.get("center") or {}).get("lat")
            lon_el = el.get("lon") or (el.get("center") or {}).get("lon")
            if lat_el is None or lon_el is None:
                continue

            # Distancia aproximada en metros a cada punto del perfil
            d_lat = (lats_arr - float(lat_el)) * 111320.0
            d_lon = (lons_arr - float(lon_el)) * 111320.0 * np.cos(np.radians(float(lat_el)))
            dist_m = np.hypot(d_lat, d_lon)
            min_idx = int(np.argmin(dist_m))
            if dist_m[min_idx] > 28.0:
                continue

            tags = el.get("tags") or {}
            man_made = str(tags.get("man_made") or "").lower()
            b_type = str(tags.get("building") or "").lower()
            name = str(tags.get("name") or "").strip()

            # Extraer altura real etiquetada en OSM si existe (tag 'height' o 'building:levels')
            osm_h = 0.0
            raw_h = str(tags.get("height") or "").replace("m", "").strip()
            try:
                if raw_h:
                    osm_h = float(raw_h)
            except ValueError:
                pass
            if osm_h <= 0.0 and tags.get("building:levels"):
                try:
                    osm_h = float(tags["building:levels"]) * 3.2
                except ValueError:
                    pass

            if man_made in ("tower", "mast", "communications_tower"):
                label = f"Torre ({name})" if name else "Torre Telecom / Estructura"
                if osm_h <= 0.0:
                    osm_h = 24.0
            elif b_type in ("warehouse", "industrial", "hangar", "manufacture"):
                label = f"Bodega ({name})" if name else "Bodega Industrial"
                if osm_h <= 0.0:
                    osm_h = 9.0
            elif b_type in ("apartments", "commercial", "office", "public", "hospital", "university"):
                label = f"Edificio ({name})" if name else "Edificio"
                if osm_h <= 0.0:
                    osm_h = 12.0
            else:
                label = f"Casa / Edif. ({name})" if name else "Casa / Edificación"
                if osm_h <= 0.0:
                    osm_h = 5.5

            prev = hits.get(min_idx)
            if not prev or osm_h > prev[0]:
                hits[min_idx] = (osm_h, label)

        return hits
    except Exception as exc:
        logger.debug(f"Overpass OSM opcional no respondió a tiempo: {exc}")
        return {}


def sample_canopy_and_buildings_gee(
    latitudes: List[float],
    longitudes: List[float],
    project_id: Optional[str] = None,
) -> Tuple[List[float], List[float], List[float], List[Optional[str]]]:
    """
    Consulta simultáneamente en Google Earth Engine:
    1) Dosel arbóreo ETH Zurich 10m (`users/nlang/ETH_GlobalCanopyHeight_2020_10m_v1`)
    2) Alturas reales de edificaciones 2.5D de Google Research (`GOOGLE/Research/open-buildings-temporal/v1` a 4m)
    y cruza con OpenStreetMap Overpass API.

    Retorna:
        (canopy_heights_m, building_heights_m, building_presences, structure_types)
    """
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
    elif cached_canopy is None and cached_buildings is not None:
        _BUILDINGS_CACHE.invalidate(cache_key)
    elif cached_canopy is not None and cached_buildings is None:
        _CANOPY_CACHE.invalidate(cache_key)

    ok, msg = ee_initialize(proj)
    if not ok:
        logger.warning(f"No se pudo inicializar GEE con proyecto '{proj}': {msg}")
        return [0.0] * n, [0.0] * n, [0.0] * n, [None] * n

    osm_hits = _query_osm_corridor_structures(latitudes, longitudes)

    try:
        # Usamos un buffer de 6 metros por punto para capturar el techo de la edificación o copa
        # que atraviesa el primer radio de Fresnel sobre la trayectoria
        points = [
            ee.Feature(ee.Geometry.Point([float(lon), float(lat)]).buffer(6), {"idx": int(i)})
            for i, (lat, lon) in enumerate(zip(latitudes, longitudes))
        ]
        fc = ee.FeatureCollection(points)

        # 1. Imagen de Dosel Vegetal ETH 10m
        canopy_img = ee.Image(ETH_CANOPY_ASSET).select([0], ["canopy_height_m"]).unmask(0)

        # 2. Imagen Satelital 2.5D de Edificaciones (Google Open Buildings Temporal v1, 4m)
        b_col = ee.ImageCollection(OPEN_BUILDINGS_25D_ASSET).filterBounds(fc.geometry())
        b_img = (
            b_col.qualityMosaic("building_presence")
            .select(["building_presence", "building_height"])
            .unmask(0)
        )

        combined_img = ee.Image.cat([canopy_img, b_img])
        sampled = combined_img.reduceRegions(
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

            # Altura de árbol ETH
            c_h = props.get("canopy_height_m")
            if c_h is not None:
                val_c = float(c_h)
                canopy_vals[i_idx] = val_c if 0.0 < val_c < 250.0 else 0.0

            # Presencia y Altura 2.5D de Edificación (Google Open Buildings)
            b_p = float(props.get("building_presence") or 0.0)
            b_h = float(props.get("building_height") or 0.0)
            b_pres_vals[i_idx] = round(b_p, 3)

            # Umbral de presencia real de estructura (>= 0.25 en Google Open Buildings 2.5D)
            if b_p >= 0.25 and b_h >= 2.2:
                b_height_vals[i_idx] = round(b_h, 2)
            else:
                b_height_vals[i_idx] = 0.0

        out_canopy: List[float] = []
        out_b_height: List[float] = []
        out_b_pres: List[float] = []
        out_b_type: List[Optional[str]] = []

        for i in range(n):
            c_val = canopy_vals.get(i, 0.0)
            bh_val = b_height_vals.get(i, 0.0)
            bp_val = b_pres_vals.get(i, 0.0)
            osm_info = osm_hits.get(i)

            # Si OpenStreetMap reporta una estructura o torre en este punto y GEE no la captó o tiene menor altura
            if osm_info is not None:
                osm_h, osm_label = osm_info
                if bh_val < 2.5:
                    bh_val = round(osm_h, 2)
                    bp_val = max(bp_val, 0.85)
                s_type = _classify_structure_type(bh_val, bp_val, osm_tag=osm_label)
            else:
                s_type = _classify_structure_type(bh_val, bp_val)

            # Desambiguación física DSM: cuando hay una edificación real de alta confianza (bp >= 0.45),
            # evitar que el techo del edificio se duplique como "árbol" en la capa verde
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

    # 1. Aplicar exclusiones (borra obstáculos en el tramo)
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
    point_building_overrides: Optional[Dict[int, float]] = None,
    manual_obstacles: Optional[List[Dict[str, Any]]] = None,
    project_id: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Combina el perfil topográfico con la altura de vegetación (verde) y edificaciones reales 2.5D (rojo).

    Calcula la cota superior del obstáculo (elevación + máx(árbol, edificio)) y los márgenes
    de despeje respecto a la línea de vista (LOS) y el primer radio de Fresnel al 60%.
    """
    if not points:
        return []

    lats = [p["lat"] for p in points]
    lons = [p["lon"] for p in points]
    dists = [p["distancia_km"] for p in points]
    s_indices = [int(p.get("sample_index", idx)) for idx, p in enumerate(points)]

    # Detección inicial satelital (árboles ETH 10m + edificaciones Google Open Buildings 2.5D 4m + OSM)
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

    # Aplicar exclusiones y sobreescrituras puntuales de árboles
    adjusted_canopy = apply_exclusions_and_overrides(
        dists,
        auto_canopy,
        exclusions=exclusions,
        overrides=overrides,
        point_overrides=point_overrides,
        sample_indices=s_indices,
    )

    # Aplicar exclusiones y sobreescrituras puntuales de edificaciones
    adjusted_buildings = apply_exclusions_and_overrides(
        dists,
        auto_buildings,
        exclusions=exclusions,
        overrides=None,
        point_overrides=point_building_overrides,
        sample_indices=s_indices,
    )

    x_arr = np.array(dists, dtype=float)
    elev_arr = np.array(
        [p.get("elevacion_terreno_m", p.get("elevacion_m", 0.0)) for p in points],
        dtype=float,
    )
    tree_arr = np.array(adjusted_canopy, dtype=float)
    bldg_arr = np.array(adjusted_buildings, dtype=float)

    # Superponer estructuras manuales (edificios, casas, bodegas, torres) en la capa roja de estructuras
    if manual_obstacles:
        for obs in manual_obstacles:
            try:
                if not obs.get("activo", True):
                    continue
                d_center = float(obs.get("distancia_km", 0.0))
                h_obs = max(0.0, float(obs.get("altura_m", 0.0)))
                w_obs = max(0.005, float(obs.get("ancho_m", 15.0)) / 1000.0)
                obs_name = str(obs.get("nombre") or "Estructura Manual").strip()
                left = d_center - (w_obs / 2.0)
                right = d_center + (w_obs / 2.0)
                mask = (x_arr >= left) & (x_arr <= right)
                if not mask.any():
                    closest_idx = int(np.argmin(np.abs(x_arr - d_center)))
                    mask[closest_idx] = True

                for m_idx in np.where(mask)[0]:
                    if h_obs >= bldg_arr[m_idx]:
                        bldg_arr[m_idx] = h_obs
                        b_types[m_idx] = obs_name
            except Exception:
                continue

    total_dist = float(x_arr[-1]) if len(x_arr) > 0 else 0.0
    d1 = x_arr
    d2 = np.maximum(total_dist - x_arr, 0.0)
    bulge_k = (d1 * d2) / (2.0 * EARTH_RADIUS_KM * 1.333) * 1000.0
    bulge_worst = (d1 * d2) / (2.0 * EARTH_RADIUS_KM * 0.667) * 1000.0

    combined_obs_top_arr = elev_arr + bulge_k + np.maximum(tree_arr, bldg_arr)
    combined_obs_worst_arr = elev_arr + bulge_worst + np.maximum(tree_arr, bldg_arr)

    out_points = []
    for idx, p in enumerate(points):
        pt = dict(p)
        pt["elevacion_terreno_m"] = pt.get("elevacion_terreno_m", pt.get("elevacion_m", 0.0))
        cota_top = round(float(combined_obs_top_arr[idx]), 2)
        auto_h = round(float(auto_canopy[idx]), 2)
        tree_h = round(float(tree_arr[idx]), 2)
        auto_b_h = round(float(auto_buildings[idx]), 2)
        bldg_h = round(float(bldg_arr[idx]), 2)

        pt["altura_arbol_auto_m"] = auto_h
        pt["altura_arbol_m"] = tree_h
        pt["altura_edificio_auto_m"] = auto_b_h
        pt["altura_edificio_m"] = bldg_h
        pt["presencia_edificio"] = round(float(b_presences[idx]), 3)
        pt["tipo_estructura"] = (
            b_types[idx]
            or (_classify_structure_type(bldg_h, max(0.5, float(b_presences[idx]))) if bldg_h > 0.5 else None)
        )
        pt["cota_obstruccion_m"] = cota_top

        # Holguras respecto a LOS recta (peor caso con K crítico) y Fresnel 60%
        los_ref = pt.get("cota_los_m", 0.0)
        fresnel_ref = pt.get("fresnel_inferior_m", 0.0)

        margen_los = round(float(los_ref) - float(combined_obs_worst_arr[idx]), 2)
        margen_fresnel = round(float(fresnel_ref) - cota_top, 2)

        pt["cota_los_worst_m"] = round(float(combined_obs_worst_arr[idx]), 2)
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

