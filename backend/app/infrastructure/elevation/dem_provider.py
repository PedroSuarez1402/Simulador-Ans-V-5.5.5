"""Servicio de Perfiles Topográficos y Muestreo de Elevación.

Integra proveedores DEM reales (Google Maps Elevation, Open-Meteo Copernicus DEM 30m,
Google Earth Engine SRTM/Copernicus 30m, Open-Topo-Data SRTM 30m y Open-Elevation)
con reintentos de backoff corto ante timeout/429, control de concurrencia GIS y
fallo explícito 503 (`ELEVATION_PROVIDER_UNAVAILABLE`) sin curvas sintéticas falsas.
"""

import asyncio
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeoutError
import functools
import logging
from functools import lru_cache
from pathlib import Path
import threading
import time
from typing import Any, Callable, Dict, List, Optional, Tuple, TypeVar
import weakref
import numpy as np
import requests
from app.core.config import settings
from app.domain.rf_math import haversine_distance

logger = logging.getLogger(__name__)

T = TypeVar("T")

ELEVATION_PROVIDER_UNAVAILABLE_CODE = "ELEVATION_PROVIDER_UNAVAILABLE"
GIS_MAX_CONCURRENT_JOBS = 2

_GIS_THREAD_POOL = ThreadPoolExecutor(
    max_workers=GIS_MAX_CONCURRENT_JOBS,
    thread_name_prefix="ans-gis-worker",
)
_GIS_SYNC_SEMAPHORE = threading.BoundedSemaphore(GIS_MAX_CONCURRENT_JOBS)
_LOOP_SEMAPHORES: "weakref.WeakKeyDictionary[asyncio.AbstractEventLoop, asyncio.Semaphore]" = (
    weakref.WeakKeyDictionary()
)
_LOOP_SEM_LOCK = threading.Lock()


class ElevationProviderUnavailableError(RuntimeError):
    """Excepción lanzada cuando todos los proveedores topográficos reales fallan o expiran."""

    def __init__(self, message: Optional[str] = None) -> None:
        detail = message or (
            f"{ELEVATION_PROVIDER_UNAVAILABLE_CODE}: Todos los proveedores topográficos reales "
            "excedieron el tiempo de espera o límite de tasa (429). Reintenta en unos segundos."
        )
        if ELEVATION_PROVIDER_UNAVAILABLE_CODE not in detail:
            detail = f"{ELEVATION_PROVIDER_UNAVAILABLE_CODE}: {detail}"
        super().__init__(detail)
        self.code = ELEVATION_PROVIDER_UNAVAILABLE_CODE


class GISConcurrencyTimeoutError(ElevationProviderUnavailableError):
    """Excepción lanzada cuando un cálculo GIS/GEE excede el timeout controlado del pool."""


def _get_gis_async_semaphore(loop: asyncio.AbstractEventLoop) -> asyncio.Semaphore:
    """Obtiene o crea el semáforo asíncrono (máx. 2 trabajos GIS simultáneos) para el event loop activo."""
    with _LOOP_SEM_LOCK:
        sem = _LOOP_SEMAPHORES.get(loop)
        if sem is None:
            sem = asyncio.Semaphore(GIS_MAX_CONCURRENT_JOBS)
            _LOOP_SEMAPHORES[loop] = sem
        return sem


async def run_gis_job_async(
    fn: Callable[..., T],
    *args: Any,
    timeout_s: float = 35.0,
    **kwargs: Any,
) -> T:
    """Ejecuta una tarea GIS/GEE pesada en threadpool dedicado sin bloquear el event loop de FastAPI.

    Limita la concurrencia máxima en backend a 2 cálculos GIS simultáneos y aplica timeout controlado.
    """
    loop = asyncio.get_running_loop()
    sem = _get_gis_async_semaphore(loop)
    started = time.monotonic()

    try:
        await asyncio.wait_for(sem.acquire(), timeout=timeout_s)
    except asyncio.TimeoutError as exc:
        raise GISConcurrencyTimeoutError(
            "Cola GIS ocupada temporalmente por otros cálculos topográficos. Reintenta en unos segundos."
        ) from exc

    try:
        elapsed = time.monotonic() - started
        remaining = max(5.0, timeout_s - elapsed)
        bound_call = functools.partial(fn, *args, **kwargs)
        return await asyncio.wait_for(
            loop.run_in_executor(_GIS_THREAD_POOL, bound_call),
            timeout=remaining,
        )
    except asyncio.TimeoutError as exc:
        raise GISConcurrencyTimeoutError(
            "Tiempo de espera agotado consultando proveedores GIS/GEE. Reintenta en unos segundos."
        ) from exc
    finally:
        sem.release()


def run_gis_job_sync(
    fn: Callable[..., T],
    *args: Any,
    timeout_s: float = 35.0,
    **kwargs: Any,
) -> T:
    """Ejecuta una tarea GIS/GEE en threadpool dedicado con semáforo (máx. 2) y timeout controlado.

    Compatible con endpoints `def` de FastAPI (que FastAPI despacha fuera del event loop en threadpool)
    y con invocaciones directas síncronas desde pruebas unitarias.
    """
    started = time.monotonic()
    acquired = _GIS_SYNC_SEMAPHORE.acquire(timeout=timeout_s)
    if not acquired:
        raise GISConcurrencyTimeoutError(
            "Cola GIS ocupada temporalmente por otros cálculos topográficos. Reintenta en unos segundos."
        )

    try:
        elapsed = time.monotonic() - started
        remaining = max(5.0, timeout_s - elapsed)
        future = _GIS_THREAD_POOL.submit(fn, *args, **kwargs)
        return future.result(timeout=remaining)
    except FuturesTimeoutError as exc:
        raise GISConcurrencyTimeoutError(
            "Tiempo de espera agotado consultando proveedores GIS/GEE. Reintenta en unos segundos."
        ) from exc
    finally:
        _GIS_SYNC_SEMAPHORE.release()


# Caché en memoria para perfiles de elevación (evita re-consultar coordenadas ya calculadas)
# Estructura: clave -> List[float] (elevaciones limpias reales)
_ELEVATION_CACHE: Dict[str, List[float]] = {}
_MAX_CACHE_SIZE = 500
_CACHE_LOCK = threading.Lock()
_INFLIGHT_DEM: Dict[
    str,
    Tuple[threading.Event, Optional[List[float]], str, Optional[Exception]],
] = {}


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


def _compute_short_backoff(response: Optional[requests.Response], attempt: int, base_s: float = 0.4) -> float:
    """Calcula una espera corta acotada ante HTTP 429 / timeouts transitorios."""
    wait_time = base_s * (attempt + 1)
    if response is not None:
        retry_after = response.headers.get("Retry-After")
        if retry_after and retry_after.isdigit():
            wait_time = min(float(retry_after), 1.5)
    return min(wait_time, 1.5)


def _validate_complete_elevations(values: List[Any], expected_count: int, provider_name: str) -> List[float]:
    """Verifica que un lote DEM contenga exactamente `expected_count` elevaciones reales finitas."""
    if len(values) != expected_count:
        raise RuntimeError(
            f"{provider_name} devolvió {len(values)}/{expected_count} muestras (lote incompleto)."
        )
    cleaned: List[float] = []
    for raw in values:
        if raw is None:
            raise RuntimeError(f"{provider_name} devolvió una cota nula (None).")
        val = float(raw)
        if not np.isfinite(val):
            raise RuntimeError(f"{provider_name} devolvió una cota no finita ({raw}).")
        cleaned.append(val)
    return cleaned


def _fetch_open_meteo_chunk(
    session: requests.Session,
    c_lats: np.ndarray,
    c_lons: np.ndarray,
    max_retries: int = 1,
) -> List[float]:
    """Consulta un lote de hasta 100 coordenadas a Open-Meteo con backoff corto en caso de 429/timeout."""
    lat_str = ",".join(f"{x:.6f}" for x in c_lats)
    lon_str = ",".join(f"{x:.6f}" for x in c_lons)
    url = settings.OPEN_METEO_ELEVATION_URL

    last_error: Optional[Exception] = None

    for attempt in range(max_retries + 1):
        try:
            response = session.get(
                url,
                params={"latitude": lat_str, "longitude": lon_str},
                timeout=(3.5, 8.0),
            )

            if response.status_code in (429, 502, 503, 504):
                wait_time = _compute_short_backoff(response, attempt, base_s=0.4)
                logger.warning(
                    f"Open-Meteo HTTP {response.status_code}. Reintento {attempt + 1}/{max_retries} en {wait_time:.2f}s..."
                )
                if attempt < max_retries:
                    time.sleep(wait_time)
                    continue
                response.raise_for_status()

            response.raise_for_status()
            data = response.json()
            if "elevation" not in data or not isinstance(data["elevation"], list):
                raise RuntimeError(f"Respuesta sin elevación: {data.get('reason', 'Desconocido')}")
            return _validate_complete_elevations(data["elevation"], len(c_lats), "Open-Meteo")

        except Exception as exc:
            last_error = exc
            if attempt < max_retries:
                time.sleep(0.4 * (attempt + 1))
            else:
                break

    raise last_error or RuntimeError("Fallo consultando Open-Meteo")


def _fetch_earth_engine_dem_fallback(
    lats: np.ndarray,
    lons: np.ndarray,
    max_retries: int = 1,
) -> List[float]:
    """Consulta elevaciones reales SRTM 30m / Copernicus GLO-30 en Google Earth Engine."""
    from app.infrastructure.canopy.gee_sampler import EE_AVAILABLE, ee_initialize

    if not EE_AVAILABLE:
        raise RuntimeError("earthengine-api no disponible en el entorno.")

    ok, msg = ee_initialize(settings.EE_PROJECT)
    if not ok:
        raise RuntimeError(msg)

    import ee

    n = len(lats)
    last_error: Optional[Exception] = None

    for attempt in range(max_retries + 1):
        try:
            points = [
                ee.Feature(ee.Geometry.Point([float(lon), float(lat)]), {"idx": int(i)})
                for i, (lat, lon) in enumerate(zip(lats, lons))
            ]
            fc = ee.FeatureCollection(points)
            srtm = ee.Image("USGS/SRTMGL1_003").select([0], ["elevation"])
            glo30 = (
                ee.ImageCollection("COPERNICUS/DEM/GLO30")
                .select(["DEM"], ["elevation"])
                .mosaic()
            )
            dem_img = srtm.unmask(glo30)
            sampled = dem_img.reduceRegions(
                collection=fc,
                reducer=ee.Reducer.first(),
                scale=30,
            ).getInfo()

            by_idx: Dict[int, Any] = {}
            for feat in sampled.get("features", []):
                props = feat.get("properties", {})
                idx = props.get("idx")
                if idx is not None:
                    by_idx[int(idx)] = props.get("elevation", props.get("first"))

            ordered = [by_idx.get(i) for i in range(n)]
            return _validate_complete_elevations(ordered, n, "Google Earth Engine SRTM/GLO-30")
        except Exception as exc:
            last_error = exc
            if attempt < max_retries:
                time.sleep(0.45 * (attempt + 1))
            else:
                break

    raise last_error or RuntimeError("Fallo consultando DEM en Google Earth Engine")


def _fetch_open_topo_data_fallback(
    lats: np.ndarray,
    lons: np.ndarray,
    max_retries: int = 1,
) -> List[float]:
    """Consulta de respaldo a Open-Topo-Data (SRTM 30m) con backoff corto ante 429/timeout."""
    logger.info("Activando proveedor real de respaldo Open-Topo-Data (SRTM 30m)...")
    url = "https://api.opentopodata.org/v1/srtm30m"
    elevations: List[float] = []
    chunk_size = 100
    session = requests.Session()

    try:
        for i in range(0, len(lats), chunk_size):
            end_i = min(i + chunk_size, len(lats))
            loc_param = "|".join(
                f"{float(lats[k]):.6f},{float(lons[k]):.6f}" for k in range(i, end_i)
            )
            chunk_len = end_i - i
            last_err: Optional[Exception] = None
            chunk_vals: Optional[List[float]] = None

            for attempt in range(max_retries + 1):
                try:
                    resp = session.get(
                        url,
                        params={"locations": loc_param},
                        timeout=(3.5, 8.0),
                    )
                    if resp.status_code in (429, 502, 503, 504):
                        if attempt < max_retries:
                            time.sleep(_compute_short_backoff(resp, attempt, base_s=0.5))
                            continue
                        resp.raise_for_status()

                    resp.raise_for_status()
                    data = resp.json()
                    if data.get("status") != "OK":
                        raise RuntimeError(
                            f"Open-Topo-Data error: {data.get('status')} {data.get('error', '')}"
                        )
                    results = data.get("results", [])
                    raw_chunk = [item.get("elevation") for item in results]
                    chunk_vals = _validate_complete_elevations(
                        raw_chunk, chunk_len, "Open-Topo-Data"
                    )
                    break
                except Exception as exc:
                    last_err = exc
                    if attempt < max_retries:
                        time.sleep(0.5 * (attempt + 1))

            if chunk_vals is None:
                raise last_err or RuntimeError("Fallo consultando lote en Open-Topo-Data")
            elevations.extend(chunk_vals)
            if end_i < len(lats):
                time.sleep(0.15)
    finally:
        session.close()

    return _validate_complete_elevations(elevations, len(lats), "Open-Topo-Data")


def _fetch_open_elevation_fallback(
    lats: np.ndarray,
    lons: np.ndarray,
    max_retries: int = 1,
) -> List[float]:
    """Consulta de contingencia real a Open-Elevation API mediante POST con backoff corto."""
    logger.info("Activando proveedor real de contingencia Open-Elevation API...")
    url = "https://api.open-elevation.com/api/v1/lookup"
    elevations: List[float] = []
    chunk_size = 100

    for i in range(0, len(lats), chunk_size):
        end_i = min(i + chunk_size, len(lats))
        chunk_coords = [
            {"latitude": round(float(lats[k]), 6), "longitude": round(float(lons[k]), 6)}
            for k in range(i, end_i)
        ]
        chunk_len = end_i - i
        last_err: Optional[Exception] = None
        chunk_vals: Optional[List[float]] = None

        for attempt in range(max_retries + 1):
            try:
                resp = requests.post(
                    url,
                    json={"locations": chunk_coords},
                    timeout=(3.5, 8.0),
                )
                if resp.status_code in (429, 502, 503, 504):
                    if attempt < max_retries:
                        time.sleep(_compute_short_backoff(resp, attempt, base_s=0.5))
                        continue
                    resp.raise_for_status()

                resp.raise_for_status()
                data = resp.json()
                results = data.get("results", [])
                raw_chunk = [item.get("elevation") for item in results]
                chunk_vals = _validate_complete_elevations(
                    raw_chunk, chunk_len, "Open-Elevation"
                )
                break
            except Exception as exc:
                last_err = exc
                if attempt < max_retries:
                    time.sleep(0.5 * (attempt + 1))

        if chunk_vals is None:
            raise last_err or RuntimeError("Fallo consultando lote en Open-Elevation")
        elevations.extend(chunk_vals)
        if end_i < len(lats):
            time.sleep(0.05)

    return _validate_complete_elevations(elevations, len(lats), "Open-Elevation")


def _store_elevation_cache(cache_key: str, raw_elevations: List[float]) -> None:
    """Almacena únicamente un perfil topográfico real y completo en la caché acotada bajo lock."""
    if not raw_elevations:
        return
    with _CACHE_LOCK:
        if len(_ELEVATION_CACHE) >= _MAX_CACHE_SIZE:
            _ELEVATION_CACHE.pop(next(iter(_ELEVATION_CACHE)))
        _ELEVATION_CACHE[cache_key] = list(raw_elevations)


def _fetch_open_meteo_full(lats: np.ndarray, lons: np.ndarray, n_samples: int) -> List[float]:
    """Obtiene de forma atómica todas las muestras de Open-Meteo sin mezclar lotes fallidos."""
    elevations: List[float] = []
    chunk_size = 100
    session = requests.Session()
    try:
        for i in range(0, n_samples, chunk_size):
            chunk_lats = lats[i : i + chunk_size]
            chunk_lons = lons[i : i + chunk_size]
            chunk_elevs = _fetch_open_meteo_chunk(session, chunk_lats, chunk_lons)
            elevations.extend(chunk_elevs)
            if i + chunk_size < n_samples:
                time.sleep(0.05)
    finally:
        session.close()
    return _validate_complete_elevations(elevations, n_samples, "Open-Meteo")


def _fetch_open_meteo_or_fallback(
    lats: np.ndarray,
    lons: np.ndarray,
    n_samples: int,
    prefer_gee: bool = False,
) -> Tuple[List[float], str]:
    """Ejecuta cascada de proveedores DEM reales sin generar jamás curvas sintéticas (~2600 m)."""
    providers: List[Tuple[str, Callable[[], List[float]]]] = [
        (
            "Google Earth Engine SRTM 30m",
            lambda: _fetch_earth_engine_dem_fallback(lats, lons),
        ),
        (
            "Open-Meteo Copernicus DEM 30m",
            lambda: _fetch_open_meteo_full(lats, lons, n_samples),
        ),
        (
            "Open-Topo-Data SRTM 30m",
            lambda: _fetch_open_topo_data_fallback(lats, lons),
        ),
        (
            "Open-Elevation DEM",
            lambda: _fetch_open_elevation_fallback(lats, lons),
        ),
    ]
    if not prefer_gee:
        # Prioriza Open-Meteo (REST ligero) seguido de Earth Engine -> Open-Topo-Data -> Open-Elevation
        providers = [providers[1], providers[0], providers[2], providers[3]]

    errors: List[str] = []
    for fuente, fetcher in providers:
        try:
            elevs = fetcher()
            if len(elevs) == n_samples:
                return elevs, fuente
        except Exception as err:
            errors.append(f"{fuente}: {err}")
            logger.warning(f"Proveedor DEM '{fuente}' no disponible ({err}). Probando siguiente proveedor real...")

    summary = " | ".join(errors)
    logger.error(f"Todos los proveedores DEM reales fallaron: {summary}")
    raise ElevationProviderUnavailableError(
        "ELEVATION_PROVIDER_UNAVAILABLE: Los proveedores topográficos reales "
        "(Earth Engine, Open-Meteo, Open-Topo-Data y Open-Elevation) no están disponibles "
        "temporalmente por timeout o límite de tasa (429). Por favor reintenta en unos segundos."
    )


def get_open_meteo_profile(
    lat_a: float,
    lon_a: float,
    lat_b: float,
    lon_b: float,
    samples: int = 256,
    smooth: bool = True,
    window_size: int = 5,
    prefer_gee: bool = False,
) -> List[Dict[str, Any]]:
    """Consulta elevaciones reales con control de tasa, caché limpia, single-flight y fallo 503 explícito."""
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
                _INFLIGHT_DEM[cache_key] = (leader_event, None, "", None)

    if raw_elevations is None and wait_event is not None:
        wait_event.wait(timeout=30.0)
        with _CACHE_LOCK:
            cached = _ELEVATION_CACHE.get(cache_key)
            if cached is not None:
                raw_elevations = list(cached)
            else:
                inflight_done = _INFLIGHT_DEM.get(cache_key)
                if inflight_done is not None:
                    if inflight_done[1] is not None:
                        raw_elevations = list(inflight_done[1])
                        fuente = inflight_done[2] or "Open-Meteo Copernicus DEM 30m"
                    elif inflight_done[3] is not None:
                        raise ElevationProviderUnavailableError(str(inflight_done[3]))
        if raw_elevations is None:
            raise ElevationProviderUnavailableError(
                "ELEVATION_PROVIDER_UNAVAILABLE: Consulta concurrente de elevación expiró sin datos reales."
            )

    if raw_elevations is None:
        own_event = leader_event or threading.Event()
        if leader_event is None:
            with _CACHE_LOCK:
                _INFLIGHT_DEM[cache_key] = (own_event, None, "", None)
        try:
            raw_elevations, fuente = _fetch_open_meteo_or_fallback(
                lats,
                lons,
                n_samples,
                prefer_gee=prefer_gee,
            )
            if len(raw_elevations) == n_samples:
                _store_elevation_cache(cache_key, raw_elevations)
            with _CACHE_LOCK:
                _INFLIGHT_DEM[cache_key] = (own_event, raw_elevations, fuente, None)
        except Exception as exc:
            with _CACHE_LOCK:
                _INFLIGHT_DEM[cache_key] = (own_event, None, "", exc)
            raise
        finally:
            own_event.set()
            with _CACHE_LOCK:
                if _INFLIGHT_DEM.get(cache_key, (None,))[0] is own_event:
                    _INFLIGHT_DEM.pop(cache_key, None)

    cleaned_elevs = _validate_complete_elevations(raw_elevations, n_samples, fuente)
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
    """Consulta la API de Google Maps Elevation como proveedor de alta resolución con backoff corto."""
    if not api_key:
        raise ValueError("Se requiere una API Key de Google Maps para esta consulta.")

    n_samples = max(2, min(int(samples), 512))
    cache_key = "gmap_" + _get_cache_key(lat_a, lon_a, lat_b, lon_b, n_samples)
    total_dist = haversine_distance(lat_a, lon_a, lat_b, lon_b)

    leader_event: Optional[threading.Event] = None
    wait_event: Optional[threading.Event] = None
    elevations: List[float] = []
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
                _INFLIGHT_DEM[cache_key] = (leader_event, None, "", None)

    if not cached_hit and wait_event is not None:
        wait_event.wait(timeout=25.0)
        with _CACHE_LOCK:
            cached = _ELEVATION_CACHE.get(cache_key)
            if cached is not None:
                elevations = list(cached)
                cached_hit = True
            else:
                inflight_done = _INFLIGHT_DEM.get(cache_key)
                if inflight_done and inflight_done[3] is not None:
                    raise RuntimeError(str(inflight_done[3]))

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
            _INFLIGHT_DEM[cache_key] = (own_event, None, "", None)

    try:
        url = "https://maps.googleapis.com/maps/api/elevation/json"
        params = {
            "path": f"{lat_a},{lon_a}|{lat_b},{lon_b}",
            "samples": n_samples,
            "key": api_key,
        }
        last_err: Optional[Exception] = None
        results: List[Dict[str, Any]] = []
        for attempt in range(2):
            try:
                r = requests.get(url, params=params, timeout=(3.5, 10.0))
                if r.status_code in (429, 502, 503, 504) and attempt == 0:
                    time.sleep(_compute_short_backoff(r, attempt, base_s=0.4))
                    continue
                r.raise_for_status()
                data = r.json()
                status_str = data.get("status")
                if status_str in ("OVER_QUERY_LIMIT", "UNKNOWN_ERROR") and attempt == 0:
                    time.sleep(0.5)
                    continue
                if status_str != "OK":
                    raise RuntimeError(
                        f"Google Elevation API respondió con error: {status_str} - {data.get('error_message', '')}"
                    )
                results = data.get("results", [])
                break
            except Exception as exc:
                last_err = exc
                if attempt == 0:
                    time.sleep(0.4)

        if len(results) != n_samples:
            raise last_err or RuntimeError("Google no devolvió la cantidad esperada de muestras.")

        raw_elevations = _validate_complete_elevations(
            [item.get("elevation") for item in results],
            n_samples,
            "Google Maps Elevation API",
        )
        dists_r = np.round(np.linspace(0.0, total_dist, len(results)), 4).tolist()
        _store_elevation_cache(cache_key, raw_elevations)
        with _CACHE_LOCK:
            _INFLIGHT_DEM[cache_key] = (own_event, raw_elevations, "Google Maps Elevation API", None)

        return [
            {
                "sample_index": idx,
                "lat": round(float(item["location"]["lat"]), 6),
                "lon": round(float(item["location"]["lng"]), 6),
                "distancia_km": dist_v,
                "elevacion_m": round(float(elev_v), 2),
                "fuente": "Google Maps Elevation API",
            }
            for idx, (item, dist_v, elev_v) in enumerate(zip(results, dists_r, raw_elevations))
        ]
    except Exception as exc:
        with _CACHE_LOCK:
            _INFLIGHT_DEM[cache_key] = (own_event, None, "", exc)
        raise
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
    """Despachador unificado de elevación sobre proveedores reales sin fallback sintético."""
    api_key = google_api_key or settings.GOOGLE_MAPS_API_KEY or _local_google_api_key()
    prov_low = (provider or "Auto").lower()
    prefer_gee = prov_low.startswith("gee") or prov_low.startswith("earth")

    use_google = (
        bool(api_key)
        and not prefer_gee
        and not prov_low.startswith("open-meteo")
        and not prov_low.startswith("open_meteo")
    )

    if use_google:
        try:
            return get_google_profile(api_key, lat_a, lon_a, lat_b, lon_b, samples)
        except Exception as g_err:
            logger.warning(
                f"Google Maps Elevation falló ({g_err}). Continuando con cascada DEM real..."
            )

    return get_open_meteo_profile(
        lat_a,
        lon_a,
        lat_b,
        lon_b,
        samples,
        smooth=smooth,
        prefer_gee=prefer_gee,
    )
