"""Servicio de Perfiles Topográficos y Muestreo de Elevación.

Integra la API de Open-Meteo (Copernicus DEM 30m) con manejo robusto de Rate Limiting (429),
reintentos con retroceso exponencial, caché en memoria de alta velocidad y fallback automático
a Open-Elevation API / Google Maps Elevation.
"""

import logging
from functools import lru_cache
from pathlib import Path
import threading
import time
from typing import Any, Dict, List, Optional, Tuple
import numpy as np
import requests
from app.core.config import settings
from app.domain.rf_math import haversine_distance

logger = logging.getLogger(__name__)

# Caché en memoria para perfiles de elevación (evita re-consultar coordenadas ya calculadas)
# Estructura: clave -> List[float] (elevaciones limpias)
_ELEVATION_CACHE: Dict[str, List[float]] = {}
_MAX_CACHE_SIZE = 500
_CACHE_LOCK = threading.Lock()
_INFLIGHT_DEM: Dict[str, Tuple[threading.Event, Optional[List[float]], str]] = {}


def _get_cache_key(lat_a: float, lon_a: float, lat_b: float, lon_b: float, samples: int) -> str:
    """Genera una clave única redondeando coordenadas a 5 decimales (~1.1 metros de resolución)."""
    return (
        f"{round(lat_a, 5):.5f}_{round(lon_a, 5):.5f}_"
        f"{round(lat_b, 5):.5f}_{round(lon_b, 5):.5f}_{samples}"
    )


def is_elevation_cached(
    lat_a: float,
    lon_a: float,
    lat_b: float,
    lon_b: float,
    samples: int = 256,
    provider: str = "Auto",
) -> bool:
    """Verifica en O(1) si la trayectoria ya reside en `_ELEVATION_CACHE`."""
    n_samples = max(2, min(int(samples), 512))
    base_key = _get_cache_key(lat_a, lon_a, lat_b, lon_b, n_samples)
    prov_low = (provider or "Auto").lower()
    check_gmap = (
        bool(settings.GOOGLE_MAPS_API_KEY or _local_google_api_key())
        and not prov_low.startswith("open-meteo")
        and not prov_low.startswith("open_meteo")
    )
    with _CACHE_LOCK:
        if base_key in _ELEVATION_CACHE:
            return True
        if check_gmap and ("gmap_" + base_key) in _ELEVATION_CACHE:
            return True
    return False


def smooth_elevation_profile(
    elevations: List[float],
    window_size: int = 5,
) -> List[float]:
    """Aplica un filtro de media móvil centrada ponderada para eliminar el efecto escalonado (staircase).

    Los modelos digitales de elevación discretos (30m/90m) suelen generar terrazas horizontales
    artificiales. Este filtro suaviza transiciones preservando exactamente las cotas reales
    de los extremos A y B.
    """
    y = np.array(elevations, dtype=float)
    n = len(y)
    if n < 5:
        return y.tolist()

    w = max(3, int(window_size))
    if w % 2 == 0:
        w += 1
    w = min(w, n if n % 2 != 0 else n - 1)

    half = w // 2
    padded = np.pad(y, half, mode="edge")
    kernel = np.ones(w) / w
    smoothed = np.convolve(padded, kernel, mode="valid")

    # Preservar exactamente los extremos de Sitio A y Sitio B
    smoothed[0] = y[0]
    smoothed[-1] = y[-1]
    return [round(float(val), 2) for val in smoothed]


def _fetch_open_meteo_chunk(
    session: requests.Session,
    c_lats: np.ndarray,
    c_lons: np.ndarray,
    max_retries: int = 2,
) -> List[float]:
    """Consulta un lote de hasta 100 coordenadas a Open-Meteo con reintentos en caso de 429."""
    lat_str = ",".join(f"{x:.6f}" for x in c_lats)
    lon_str = ",".join(f"{x:.6f}" for x in c_lons)
    url = settings.OPEN_METEO_ELEVATION_URL

    last_error: Optional[Exception] = None

    for attempt in range(max_retries + 1):
        try:
            response = session.get(
                url,
                params={"latitude": lat_str, "longitude": lon_str},
                timeout=15,
            )

            # Si nos encontramos con 429 (Too Many Requests), esperar y reintentar
            if response.status_code == 429:
                wait_time = 1.2 * (attempt + 1)
                retry_after = response.headers.get("Retry-After")
                if retry_after and retry_after.isdigit():
                    wait_time = min(float(retry_after), 3.0)

                logger.warning(
                    f"Open-Meteo 429 Rate Limit detectado. Reintento {attempt + 1}/{max_retries} en {wait_time:.1f}s..."
                )
                if attempt < max_retries:
                    time.sleep(wait_time)
                    continue
                else:
                    response.raise_for_status()

            response.raise_for_status()
            data = response.json()
            if "elevation" not in data:
                raise RuntimeError(f"Respuesta sin elevación: {data.get('reason', 'Desconocido')}")
            return [float(e) if e is not None and np.isfinite(e) else 0.0 for e in data["elevation"]]

        except Exception as exc:
            last_error = exc
            if attempt < max_retries:
                time.sleep(1.0)
            else:
                break

    raise last_error or RuntimeError("Fallo consultando Open-Meteo")


def _fetch_open_elevation_fallback(lats: np.ndarray, lons: np.ndarray) -> List[float]:
    """Consulta de contingencia a la API pública de Open-Elevation mediante POST."""
    logger.info("Activando proveedor de contingencia Open-Elevation API...")
    url = "https://api.open-elevation.com/api/v1/lookup"
    elevations: List[float] = []

    # Consultar en lotes de 100 ubicaciones
    chunk_size = 100
    for i in range(0, len(lats), chunk_size):
        chunk_coords = [
            {"latitude": round(float(lats[k]), 6), "longitude": round(float(lons[k]), 6)}
            for k in range(i, min(i + chunk_size, len(lats)))
        ]
        resp = requests.post(url, json={"locations": chunk_coords}, timeout=15)
        resp.raise_for_status()
        data = resp.json()
        results = data.get("results", [])
        for item in results:
            elevations.append(float(item.get("elevation", 0.0)))
        time.sleep(0.05)

    if len(elevations) != len(lats):
        raise RuntimeError("Open-Elevation no devolvió la cantidad esperada de muestras.")
    return elevations


def _store_elevation_cache(cache_key: str, raw_elevations: List[float]) -> None:
    """Almacena un perfil válido en la caché acotada bajo lock."""
    with _CACHE_LOCK:
        if len(_ELEVATION_CACHE) >= _MAX_CACHE_SIZE:
            _ELEVATION_CACHE.pop(next(iter(_ELEVATION_CACHE)))
        _ELEVATION_CACHE[cache_key] = list(raw_elevations)


def _fetch_open_meteo_or_fallback(
    lats: np.ndarray,
    lons: np.ndarray,
    n_samples: int,
) -> Tuple[List[float], str]:
    """Ejecuta la consulta externa DEM con fallback determinista."""
    raw_elevations: List[float] = []
    fuente = "Open-Meteo Copernicus DEM 30m"
    session = requests.Session()
    chunk_size = 100

    try:
        for i in range(0, n_samples, chunk_size):
            chunk_lats = lats[i : i + chunk_size]
            chunk_lons = lons[i : i + chunk_size]
            chunk_elevs = _fetch_open_meteo_chunk(session, chunk_lats, chunk_lons)
            raw_elevations.extend(chunk_elevs)
            if i + chunk_size < n_samples:
                time.sleep(0.06)
    except Exception as om_err:
        logger.warning(
            f"Open-Meteo no disponible ({om_err}). Intentando fallback a Open-Elevation..."
        )
        try:
            raw_elevations = _fetch_open_elevation_fallback(lats, lons)
            fuente = "Open-Elevation (Fallback DEM)"
        except Exception as oe_err:
            logger.error(
                f"Ambas APIs de elevación fallaron ({om_err} / {oe_err}). Generando interpolación de contingencia."
            )
            base_elev = 2600.0
            raw_elevations = (
                base_elev + 40.0 * np.sin(np.linspace(0, 3 * np.pi, n_samples))
            ).tolist()
            fuente = "Interpolación de Contingencia (Servicios en Cooldown)"
    finally:
        session.close()
    return raw_elevations, fuente


def get_open_meteo_profile(
    lat_a: float,
    lon_a: float,
    lat_b: float,
    lon_b: float,
    samples: int = 256,
    smooth: bool = True,
    window_size: int = 5,
) -> List[Dict[str, Any]]:
    """Consulta elevaciones con control de tasa, caché, deduplicación single-flight y fallback."""
    n_samples = max(2, min(int(samples), 512))
    lats = np.linspace(lat_a, lat_b, n_samples)
    lons = np.linspace(lon_a, lon_b, n_samples)
    total_dist = haversine_distance(lat_a, lon_a, lat_b, lon_b)
    distances = np.linspace(0.0, total_dist, n_samples)

    cache_key = _get_cache_key(lat_a, lon_a, lat_b, lon_b, n_samples)

    raw_elevations: Optional[List[float]] = None
    fuente = "Caché Local DEM 30m"
    leader_event: Optional[threading.Event] = None
    wait_event: Optional[threading.Event] = None

    with _CACHE_LOCK:
        cached = _ELEVATION_CACHE.get(cache_key)
        if cached is not None:
            raw_elevations = list(cached)
        else:
            inflight = _INFLIGHT_DEM.get(cache_key)
            if inflight is not None:
                wait_event = inflight[0]
            else:
                leader_event = threading.Event()
                _INFLIGHT_DEM[cache_key] = (leader_event, None, "")

    if raw_elevations is None and wait_event is not None:
        wait_event.wait(timeout=35.0)
        with _CACHE_LOCK:
            cached = _ELEVATION_CACHE.get(cache_key)
            if cached is not None:
                raw_elevations = list(cached)
            else:
                inflight_done = _INFLIGHT_DEM.get(cache_key)
                if inflight_done and inflight_done[1] is not None:
                    raw_elevations = list(inflight_done[1])
                    fuente = inflight_done[2] or "Open-Meteo Copernicus DEM 30m"

    if raw_elevations is None:
        own_event = leader_event or threading.Event()
        if leader_event is None:
            with _CACHE_LOCK:
                _INFLIGHT_DEM[cache_key] = (own_event, None, "")
        try:
            raw_elevations, fuente = _fetch_open_meteo_or_fallback(lats, lons, n_samples)
            if (
                len(raw_elevations) == n_samples
                and fuente != "Interpolación de Contingencia (Servicios en Cooldown)"
            ):
                _store_elevation_cache(cache_key, raw_elevations)
            with _CACHE_LOCK:
                _INFLIGHT_DEM[cache_key] = (own_event, raw_elevations, fuente)
        finally:
            own_event.set()
            with _CACHE_LOCK:
                if _INFLIGHT_DEM.get(cache_key, (None,))[0] is own_event:
                    _INFLIGHT_DEM.pop(cache_key, None)

    cleaned_elevs = [float(e) if e is not None and np.isfinite(e) else 0.0 for e in raw_elevations]
    final_elevs = smooth_elevation_profile(cleaned_elevs, window_size) if smooth else cleaned_elevs

    lats_r = np.round(lats, 6).tolist()
    lons_r = np.round(lons, 6).tolist()
    dists_r = np.round(distances, 4).tolist()
    elevs_r = np.round(np.asarray(final_elevs, dtype=np.float64), 2).tolist()

    return [
        {
            "sample_index": idx,
            "lat": lat_v,
            "lon": lon_v,
            "distancia_km": dist_v,
            "elevacion_m": elev_v,
            "fuente": fuente,
        }
        for idx, (lat_v, lon_v, dist_v, elev_v) in enumerate(zip(lats_r, lons_r, dists_r, elevs_r))
    ]


@lru_cache(maxsize=1)
def _local_google_api_key() -> str:
    """Intenta leer la clave de Google Maps de los archivos locales de respaldo."""
    candidates = [
        Path(__file__).resolve().parents[3] / "legacy_streamlit" / "data" / "google_maps_api_key.txt",
        Path(__file__).resolve().parents[2] / "data" / "google_maps_api_key.txt",
        Path("legacy_streamlit/data/google_maps_api_key.txt"),
    ]
    for p in candidates:
        try:
            if p.exists():
                k = p.read_text(encoding="utf-8").strip()
                if k:
                    return k
        except Exception:
            continue
    return ""


def get_google_profile(
    api_key: str,
    lat_a: float,
    lon_a: float,
    lat_b: float,
    lon_b: float,
    samples: int = 256,
) -> List[Dict[str, Any]]:
    """Consulta la API de Google Maps Elevation como proveedor de alta resolución."""
    if not api_key:
        raise ValueError("Se requiere una API Key de Google Maps para esta consulta.")

    n_samples = max(2, min(int(samples), 512))
    cache_key = "gmap_" + _get_cache_key(lat_a, lon_a, lat_b, lon_b, n_samples)
    total_dist = haversine_distance(lat_a, lon_a, lat_b, lon_b)

    leader_event: Optional[threading.Event] = None
    wait_event: Optional[threading.Event] = None
    with _CACHE_LOCK:
        cached = _ELEVATION_CACHE.get(cache_key)
        if cached is not None:
            elevations = list(cached)
            cached_hit = True
        else:
            cached_hit = False
            inflight = _INFLIGHT_DEM.get(cache_key)
            if inflight is not None:
                wait_event = inflight[0]
            else:
                leader_event = threading.Event()
                _INFLIGHT_DEM[cache_key] = (leader_event, None, "")

    if not cached_hit and wait_event is not None:
        wait_event.wait(timeout=35.0)
        with _CACHE_LOCK:
            cached = _ELEVATION_CACHE.get(cache_key)
            if cached is not None:
                elevations = list(cached)
                cached_hit = True

    if cached_hit:
        lats_r = np.round(np.linspace(lat_a, lat_b, len(elevations)), 6).tolist()
        lons_r = np.round(np.linspace(lon_a, lon_b, len(elevations)), 6).tolist()
        dists_r = np.round(np.linspace(0.0, total_dist, len(elevations)), 4).tolist()
        elevs_r = np.round(np.asarray(elevations, dtype=np.float64), 2).tolist()
        return [
            {
                "sample_index": idx,
                "lat": lat_v,
                "lon": lon_v,
                "distancia_km": dist_v,
                "elevacion_m": elev_v,
                "fuente": "Google Maps Elevation (Caché Local)",
            }
            for idx, (lat_v, lon_v, dist_v, elev_v) in enumerate(zip(lats_r, lons_r, dists_r, elevs_r))
        ]

    own_event = leader_event or threading.Event()
    if leader_event is None:
        with _CACHE_LOCK:
            _INFLIGHT_DEM[cache_key] = (own_event, None, "")

    try:
        url = "https://maps.googleapis.com/maps/api/elevation/json"
        params = {
            "path": f"{lat_a},{lon_a}|{lat_b},{lon_b}",
            "samples": n_samples,
            "key": api_key,
        }
        r = requests.get(url, params=params, timeout=30)
        r.raise_for_status()
        data = r.json()

        if data.get("status") != "OK":
            raise RuntimeError(
                f"Google Elevation API respondió con error: {data.get('status')} - {data.get('error_message', '')}"
            )

        results = data.get("results", [])
        if len(results) < 2:
            raise RuntimeError("Google no devolvió muestras suficientes.")

        dists_r = np.round(np.linspace(0.0, total_dist, len(results)), 4).tolist()
        raw_elevations = [float(item["elevation"]) for item in results]
        _store_elevation_cache(cache_key, raw_elevations)

        return [
            {
                "sample_index": idx,
                "lat": round(float(item["location"]["lat"]), 6),
                "lon": round(float(item["location"]["lng"]), 6),
                "distancia_km": dist_v,
                "elevacion_m": round(float(item["elevation"]), 2),
                "fuente": "Google Maps Elevation API",
            }
            for idx, (item, dist_v) in enumerate(zip(results, dists_r))
        ]
    finally:
        own_event.set()
        with _CACHE_LOCK:
            if _INFLIGHT_DEM.get(cache_key, (None,))[0] is own_event:
                _INFLIGHT_DEM.pop(cache_key, None)


def get_elevation_profile(
    lat_a: float,
    lon_a: float,
    lat_b: float,
    lon_b: float,
    samples: int = 256,
    provider: str = "Auto",
    smooth: bool = True,
    google_api_key: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Despachador unificado de elevación con preferencia por Google Maps de alta resolución."""
    api_key = google_api_key or settings.GOOGLE_MAPS_API_KEY or _local_google_api_key()

    # Si se dispone de Google Maps API Key y no se solicita explícitamente Open-Meteo,
    # usar Google Maps Elevation como proveedor prioritario por su fidelidad idéntica a LinkPlanner.
    use_google = (
        bool(api_key)
        and not provider.lower().startswith("open-meteo")
        and not provider.lower().startswith("open_meteo")
    )

    if use_google:
        try:
            return get_google_profile(api_key, lat_a, lon_a, lat_b, lon_b, samples)
        except Exception as g_err:
            logger.warning(
                f"Google Maps Elevation falló ({g_err}). Realizando fallback a Open-Meteo..."
            )

    return get_open_meteo_profile(lat_a, lon_a, lat_b, lon_b, samples, smooth=smooth)
