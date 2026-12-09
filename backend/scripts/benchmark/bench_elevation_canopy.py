"""Escenario 2: Caché fría vs caliente y coalescing single-flight en Elevación y Canopy."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import math
import threading
import time
from types import SimpleNamespace
from typing import Any, Dict, List

import app.infrastructure.canopy.gee_sampler as gee_sampler
from app.infrastructure.canopy.cache import clear_canopy_and_buildings_cache
from app.infrastructure.canopy.gee_sampler import sample_canopy_and_buildings_gee
import app.infrastructure.elevation.dem_provider as dem_provider
import app.infrastructure.elevation.flyweight_cache as flyweight_cache
from app.infrastructure.elevation.flyweight_cache import (
    ElevationFlyweightFactory,
    FlyweightElevationAdapter,
)


def _make_fake_ee(n_pts: int, counter_fn: Any) -> Any:
    features = [
        {
            "properties": {
                "idx": i,
                "canopy_height_m": 11.5 if i % 3 == 0 else 0.0,
                "building_presence": 0.85 if i % 9 == 0 else 0.0,
                "building_height": 9.0 if i % 9 == 0 else 0.0,
            }
        }
        for i in range(n_pts)
    ]

    class _FakeQuery:
        def getInfo(self_inner) -> Dict[str, Any]:
            counter_fn()
            time.sleep(0.025)
            return {"features": features}

    class _FakeImg:
        def select(self_inner, *_a: Any, **_kw: Any) -> "_FakeImg":
            return self_inner

        def unmask(self_inner, *_a: Any) -> "_FakeImg":
            return self_inner

        def filterBounds(self_inner, *_a: Any) -> "_FakeImg":
            return self_inner

        def qualityMosaic(self_inner, *_a: Any) -> "_FakeImg":
            return self_inner

        def reduceRegions(self_inner, **_kw: Any) -> _FakeQuery:
            return _FakeQuery()

    class _FakeGeometry:
        def __init__(self_inner, *_a: Any) -> None:
            pass

        def buffer(self_inner, *_a: Any) -> "_FakeGeometry":
            return self_inner

    return SimpleNamespace(
        Feature=lambda geom, props: (geom, props),
        Geometry=SimpleNamespace(Point=lambda coords: _FakeGeometry(coords)),
        FeatureCollection=lambda pts: SimpleNamespace(geometry=lambda: None),
        Image=SimpleNamespace(cat=lambda imgs: _FakeImg(), __call__=lambda *a: _FakeImg()),
        ImageCollection=lambda *_a: _FakeImg(),
        Reducer=SimpleNamespace(max=lambda: "max"),
    )


def run_elevation_canopy_benchmark() -> Dict[str, Any]:
    """Mide caché fría vs caliente y deduplicación concurrente (50 hilos, upstream 25 ms)."""
    ElevationFlyweightFactory.clear()
    clear_canopy_and_buildings_cache(reset_stats=True)
    with getattr(dem_provider, "_CACHE_LOCK", threading.Lock()):
        dem_provider._ELEVATION_CACHE.clear()

    upstream_calls_dem = 0
    upstream_calls_canopy = 0
    counter_lock = threading.Lock()

    orig_get_elev = flyweight_cache.get_elevation_profile
    orig_dem_get_elev = dem_provider.get_elevation_profile
    orig_ee_init = gee_sampler.ee_initialize
    orig_osm = gee_sampler.query_osm_corridor_structures
    orig_ee = getattr(gee_sampler, "ee", None)
    orig_ee_avail = gee_sampler.EE_AVAILABLE

    def fake_elevation_upstream(
        lat_a: float,
        lon_a: float,
        lat_b: float,
        lon_b: float,
        samples: int = 256,
        provider: str = "Auto",
        smooth: bool = True,
        google_api_key: str | None = None,
    ) -> List[Dict[str, Any]]:
        nonlocal upstream_calls_dem
        with counter_lock:
            upstream_calls_dem += 1
        time.sleep(0.025)
        n = max(2, int(samples))
        return [
            {
                "sample_index": i,
                "lat": round(lat_a + (lat_b - lat_a) * i / (n - 1), 6),
                "lon": round(lon_a + (lon_b - lon_a) * i / (n - 1), 6),
                "distancia_km": round(25.0 * i / (n - 1), 4),
                "elevacion_m": round(2200.0 + 90.0 * math.sin(i * 0.2), 2),
                "fuente": "BenchStub DEM",
            }
            for i in range(n)
        ]

    def inc_canopy() -> None:
        nonlocal upstream_calls_canopy
        with counter_lock:
            upstream_calls_canopy += 1

    try:
        flyweight_cache.get_elevation_profile = fake_elevation_upstream
        dem_provider.get_elevation_profile = fake_elevation_upstream

        adapter = FlyweightElevationAdapter(provider="open_meteo")

        t0 = time.perf_counter()
        _ = adapter.fetch_profile(1.201, -77.261, 1.430, -78.330, samples=500, smooth=True)
        elev_cold_ms = round((time.perf_counter() - t0) * 1000.0, 2)

        t0 = time.perf_counter()
        for _ in range(20):
            _ = adapter.fetch_profile(1.201, -77.261, 1.430, -78.330, samples=500, smooth=True)
        elev_warm_ms = round(((time.perf_counter() - t0) * 1000.0) / 20.0, 4)

        ElevationFlyweightFactory.clear()
        upstream_calls_dem = 0

        def worker_dem(_: int) -> float:
            s = time.perf_counter()
            adapter.fetch_profile(1.311, -77.411, 1.511, -78.111, samples=300, smooth=True)
            return (time.perf_counter() - s) * 1000.0

        t_conc0 = time.perf_counter()
        with ThreadPoolExecutor(max_workers=50) as pool:
            lats_dem = list(pool.map(worker_dem, range(50)))
        dem_conc_wall_ms = round((time.perf_counter() - t_conc0) * 1000.0, 2)
        dem_conc_calls = upstream_calls_dem

        n_c = 200
        lats = [1.20 + i * 0.0005 for i in range(n_c)]
        lons = [-77.26 + i * 0.0005 for i in range(n_c)]
        fake_ee = _make_fake_ee(n_c, inc_canopy)

        # ee.Image must be callable returning _FakeImg and have .cat
        class _FakeImageFactory:
            def __call__(self_inner, *_a: Any) -> Any:
                return fake_ee.ImageCollection()

            def cat(self_inner, _imgs: Any) -> Any:
                return fake_ee.ImageCollection()

        fake_ee.Image = _FakeImageFactory()
        gee_sampler.ee = fake_ee
        gee_sampler.EE_AVAILABLE = True
        gee_sampler.ee_initialize = lambda *_a, **_kw: (True, "OK")
        gee_sampler.query_osm_corridor_structures = lambda _la, _lo: {}

        clear_canopy_and_buildings_cache(reset_stats=True)
        upstream_calls_canopy = 0
        t0 = time.perf_counter()
        _ = sample_canopy_and_buildings_gee(lats, lons, project_id="bench-proj")
        canopy_cold_ms = round((time.perf_counter() - t0) * 1000.0, 2)

        t0 = time.perf_counter()
        for _ in range(20):
            _ = sample_canopy_and_buildings_gee(lats, lons, project_id="bench-proj")
        canopy_warm_ms = round(((time.perf_counter() - t0) * 1000.0) / 20.0, 4)

        clear_canopy_and_buildings_cache(reset_stats=True)
        upstream_calls_canopy = 0

        def worker_canopy(_: int) -> float:
            s = time.perf_counter()
            sample_canopy_and_buildings_gee(lats, lons, project_id="bench-conc-proj")
            return (time.perf_counter() - s) * 1000.0

        t_can0 = time.perf_counter()
        with ThreadPoolExecutor(max_workers=50) as pool:
            lats_can = list(pool.map(worker_canopy, range(50)))
        canopy_conc_wall_ms = round((time.perf_counter() - t_can0) * 1000.0, 2)
        canopy_conc_calls = upstream_calls_canopy

        return {
            "elevation_cold_ms": elev_cold_ms,
            "elevation_warm_ms": elev_warm_ms,
            "elevation_concurrent_50_wall_ms": dem_conc_wall_ms,
            "elevation_concurrent_50_mean_ms": round(sum(lats_dem) / len(lats_dem), 2),
            "elevation_concurrent_50_upstream_calls": dem_conc_calls,
            "canopy_cold_ms": canopy_cold_ms,
            "canopy_warm_ms": canopy_warm_ms,
            "canopy_concurrent_50_wall_ms": canopy_conc_wall_ms,
            "canopy_concurrent_50_mean_ms": round(sum(lats_can) / len(lats_can), 2),
            "canopy_concurrent_50_upstream_calls": canopy_conc_calls,
            "flyweight_stats": ElevationFlyweightFactory.stats(),
        }
    finally:
        flyweight_cache.get_elevation_profile = orig_get_elev
        dem_provider.get_elevation_profile = orig_dem_get_elev
        gee_sampler.ee_initialize = orig_ee_init
        gee_sampler.query_osm_corridor_structures = orig_osm
        gee_sampler.EE_AVAILABLE = orig_ee_avail
        if orig_ee is not None:
            gee_sampler.ee = orig_ee
        ElevationFlyweightFactory.clear()
        clear_canopy_and_buildings_cache(reset_stats=True)
