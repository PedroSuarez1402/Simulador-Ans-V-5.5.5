"""Contratos e Interfaces Abstractas del Dominio (Principio de Inversión de Dependencias - DIP).

Define:
- `ReportStrategy`: Interfaz base del Patrón Strategy para generación de reportes PDF.
- `ElevationProviderPort`: Puerto de infraestructura para consulta de elevaciones DEM.
- `CanopyProviderPort`: Puerto de infraestructura para dosel arbóreo y edificaciones.
- `EquipmentRepositoryPort`: Puerto de repositorio para consulta de radios y antenas.
"""

from abc import ABC, abstractmethod
from typing import Any, Dict, List, Optional, Tuple
from app.domain.entities import TopologyKind


class ReportStrategy(ABC):
    """Interfaz abstracta del Patrón Strategy para generación de reportes técnicos en PDF.

    Cada topología (`PTP`, `MULTIHOP`, `PMP`) implementa su propia estrategia concreta
    sin contaminar otras topologías con condicionales anidados.
    """

    @property
    @abstractmethod
    def topology_kind(self) -> TopologyKind:
        """Retorna el tipo de topología que atiende esta estrategia."""
        raise NotImplementedError

    @abstractmethod
    def generate(self, request: Any, **kwargs: Any) -> bytes:
        """Genera y retorna el binario PDF correspondiente a la estrategia seleccionada."""
        raise NotImplementedError


class ElevationProviderPort(ABC):
    """Puerto abstracto para obtención de perfiles de elevación topográfica."""

    @abstractmethod
    def fetch_profile(
        self,
        lat_a: float,
        lon_a: float,
        lat_b: float,
        lon_b: float,
        samples: int = 100,
        smooth: bool = True,
    ) -> List[Dict[str, float]]:
        """Retorna la lista de muestras con lat, lon, distancia_km y elevacion_m."""
        raise NotImplementedError


class CanopyProviderPort(ABC):
    """Puerto abstracto para enriquecimiento de perfiles con arborización y edificios 2.5D."""

    @abstractmethod
    def enrich_profile(
        self,
        points: List[Dict[str, Any]],
        project_id: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """Superpone alturas de árboles (ETH 10m) y edificaciones (2.5D/OSM) sobre el perfil."""
        raise NotImplementedError


class EquipmentRepositoryPort(ABC):
    """Puerto abstracto para acceso a catálogo de radios y antenas sin acoplar SQLModel al caso de uso."""

    @abstractmethod
    def get_radio(self, radio_id: Optional[int]) -> Optional[Any]:
        """Recupera un radio transceptor por su ID."""
        raise NotImplementedError

    @abstractmethod
    def get_antenna(self, antenna_id: Optional[int]) -> Optional[Any]:
        """Recupera una antena directiva por su ID."""
        raise NotImplementedError

    @abstractmethod
    def resolve_pair(
        self,
        radio_a_id: Optional[int],
        radio_b_id: Optional[int],
        antenna_a_id: Optional[int],
        antenna_b_id: Optional[int],
        symmetric: bool = True,
    ) -> Tuple[Optional[Any], Optional[Any], Optional[Any], Optional[Any]]:
        """Resuelve `(radio_a, radio_b, antenna_a, antenna_b)` respetando simetría de enlace."""
        raise NotImplementedError
