"""Worker Uvicorn en modo producción con cachés DEM/Canopy precalentadas sin red externa."""

from __future__ import annotations

import math
import os
from pathlib import Path
import sys

import uvicorn

BACKEND_DIR = Path(__file__).resolve().parents[2]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.infrastructure.canopy.cache import _BUILDINGS_CACHE, _CANOPY_CACHE
from app.infrastructure.elevation import dem_provider
from app.main import app


def _preseed_deterministic_profiles() -> None:
    """Precalienta 20 trayectorias de 500 pts en DEM/Canopy para aislar pruebas HTTP sin tocar Google/OSM."""
    for idx in range(20):
        lat_a = round(1.20000 + idx * 0.002, 5)
        lon_a = round(-77.26700 - idx * 0.002, 5)
        lat_b = round(1.43000 + idx * 0.002, 5)
        lon_b = round(-77.52000 - idx * 0.002, 5)
        samples = 500

        raw_elevs = [
            round(2150.0 + 180.0 * math.sin(i * 0.08 + idx) + (i % 5) * 2.5, 2)
            for i in range(samples)
        ]
        key = dem_provider._get_cache_key(lat_a, lon_a, lat_b, lon_b, samples)
        dem_provider._ELEVATION_CACHE[key] = list(raw_elevs)
        dem_provider._ELEVATION_CACHE[f"gmap_{key}"] = list(raw_elevs)

        c_key = f"{lat_a},{lon_a}_{lat_b},{lon_b}_{samples}_proyecto-radio-enlace"
        trees = [10.0 if i % 4 == 0 else 0.0 for i in range(samples)]
        b_h = [8.5 if i % 10 == 0 else 0.0 for i in range(samples)]
        b_p = [0.8 if i % 10 == 0 else 0.0 for i in range(samples)]
        b_t = ["Edificación" if i % 10 == 0 else None for i in range(samples)]
        _CANOPY_CACHE[c_key] = trees
        _BUILDINGS_CACHE[c_key] = (b_h, b_p, b_t)


def main() -> None:
    _preseed_deterministic_profiles()
    port = int(os.environ.get("BENCH_API_PORT", "8010"))
    uvicorn.run(
        app,
        host="127.0.0.1",
        port=port,
        log_level="warning",
        access_log=False,
    )


if __name__ == "__main__":
    main()
