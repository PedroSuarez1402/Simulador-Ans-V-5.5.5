"""Fachada del proveedor de Dosel Vegetal y Edificaciones (GEE + OpenStreetMap Overpass).

Re-exporta los módulos separados por responsabilidad en `app.infrastructure.canopy`:
- `cache`: `BoundedTTLCache`, métricas y limpieza/invalidación de caché.
- `osm_client`: consulta Overpass API y clasificación de estructuras físicas.
- `gee_sampler`: inicialización GEE y muestreo satelital ETH / Open Buildings 2.5D / GEDI.
- `canopy_profile`: exclusiones, overrides manuales y cálculo combinado de despeje RF.
"""

from app.infrastructure.canopy.cache import (
    BoundedTTLCache,
    _BUILDINGS_CACHE,
    _CANOPY_CACHE,
    _clone_cached_data,
    clear_canopy_and_buildings_cache,
    get_canopy_cache_diagnostics,
    invalidate_canopy_and_buildings,
)
from app.infrastructure.canopy.canopy_profile import (
    apply_exclusions_and_overrides,
    compute_combined_canopy_profile,
)
from app.infrastructure.canopy.gee_sampler import (
    EE_AVAILABLE,
    OPEN_BUILDINGS_25D_ASSET,
    ee_initialize,
    sample_canopy_and_buildings_gee,
    sample_canopy_eth,
    sample_canopy_gedi,
)
from app.infrastructure.canopy.osm_client import (
    classify_structure_type,
    classify_structure_type as _classify_structure_type,
    query_osm_corridor_structures,
    query_osm_corridor_structures as _query_osm_corridor_structures,
)

__all__ = [
    "BoundedTTLCache",
    "EE_AVAILABLE",
    "OPEN_BUILDINGS_25D_ASSET",
    "_BUILDINGS_CACHE",
    "_CANOPY_CACHE",
    "_classify_structure_type",
    "_clone_cached_data",
    "_query_osm_corridor_structures",
    "apply_exclusions_and_overrides",
    "classify_structure_type",
    "clear_canopy_and_buildings_cache",
    "compute_combined_canopy_profile",
    "ee_initialize",
    "get_canopy_cache_diagnostics",
    "invalidate_canopy_and_buildings",
    "query_osm_corridor_structures",
    "sample_canopy_and_buildings_gee",
    "sample_canopy_eth",
    "sample_canopy_gedi",
]
