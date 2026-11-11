"""Adaptador de Infraestructura para Google Earth Engine (Canopy ETH 10m + Open Buildings 2.5D)."""

from typing import Any, Dict, List, Optional
from app.domain.interfaces import CanopyProviderPort
from app.infrastructure.canopy.gee_provider import compute_combined_canopy_profile, EE_AVAILABLE


class GEECanopyAdapter(CanopyProviderPort):
    """Implementación concreta de `CanopyProviderPort` conectada a Google Earth Engine y OSM."""

    def enrich_profile(
        self,
        points: List[Dict[str, Any]],
        project_id: Optional[str] = None,
        exclusions: Optional[List[Any]] = None,
        overrides: Optional[List[Any]] = None,
        point_overrides: Optional[Dict[int, float]] = None,
        point_building_overrides: Optional[Dict[int, float]] = None,
        manual_obstacles: Optional[List[Any]] = None,
    ) -> List[Dict[str, Any]]:
        """Superpone alturas de vegetación y edificaciones sobre los puntos del perfil topográfico."""
        return compute_combined_canopy_profile(
            points=points,
            exclusions=exclusions or [],
            overrides=overrides or [],
            point_overrides=point_overrides or {},
            point_building_overrides=point_building_overrides or {},
            manual_obstacles=manual_obstacles or [],
            project_id=project_id,
        )
