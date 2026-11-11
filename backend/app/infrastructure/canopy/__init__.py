"""Subcapa de infraestructura para detección de dosel vegetal (ETH 10m / GEDI) y edificaciones 2.5D/OSM."""

from app.infrastructure.canopy.gee_adapter import GEECanopyAdapter
from app.infrastructure.canopy.gee_provider import (
    BoundedTTLCache,
    EE_AVAILABLE,
    OPEN_BUILDINGS_25D_ASSET,
    clear_canopy_and_buildings_cache,
    compute_combined_canopy_profile,
    ee_initialize,
    get_canopy_cache_diagnostics,
)

__all__ = [
    "BoundedTTLCache",
    "EE_AVAILABLE",
    "GEECanopyAdapter",
    "OPEN_BUILDINGS_25D_ASSET",
    "clear_canopy_and_buildings_cache",
    "compute_combined_canopy_profile",
    "ee_initialize",
    "get_canopy_cache_diagnostics",
]
