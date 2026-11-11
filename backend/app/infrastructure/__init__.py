"""Capa de Infraestructura (Clean Architecture / DDD).

Centraliza todas las conexiones e integraciones con el mundo exterior:
- `database`: Modelos de base de datos SQLModel/SQLAlchemy (`Antenna`, `Project`, `Radio`, `User`).
- `elevation`: Consulta de grillas topográficas SRTM/Copernicus DEM con Patrón Flyweight.
- `canopy`: Conexiones satelitales a Google Earth Engine (ETH Zurich 10m) y Open Buildings 2.5D / OSM.
- `parsers`: Extracción de KMZ/KML y datasheets PDF/Excel.
- `reporting`: Generación modular de PDFs (ReportLab), gráficas 300 DPI (Pillow), BOM y KMZ 3D.
- `repositories`: Repositorios de persistencia SQLModel/SQLAlchemy.
"""

from app.infrastructure.canopy import GEECanopyAdapter
from app.infrastructure.elevation import (
    ElevationFlyweightFactory,
    ElevationTileFlyweight,
    FlyweightElevationAdapter,
    get_elevation_profile,
    smooth_elevation_profile,
)
from app.infrastructure.repositories import EquipmentRepository

__all__ = [
    "ElevationFlyweightFactory",
    "ElevationTileFlyweight",
    "EquipmentRepository",
    "FlyweightElevationAdapter",
    "GEECanopyAdapter",
    "get_elevation_profile",
    "smooth_elevation_profile",
]
