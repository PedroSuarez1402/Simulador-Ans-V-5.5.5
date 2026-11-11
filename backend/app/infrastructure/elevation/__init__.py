"""Subcapa de infraestructura para elevación SRTM/Copernicus DEM y caché Flyweight."""

from app.infrastructure.elevation.dem_provider import (
    _ELEVATION_CACHE,
    get_elevation_profile,
    smooth_elevation_profile,
)
from app.infrastructure.elevation.flyweight_cache import (
    ElevationFlyweightFactory,
    ElevationTileFlyweight,
    FlyweightElevationAdapter,
)

__all__ = [
    "_ELEVATION_CACHE",
    "ElevationFlyweightFactory",
    "ElevationTileFlyweight",
    "FlyweightElevationAdapter",
    "get_elevation_profile",
    "smooth_elevation_profile",
]
