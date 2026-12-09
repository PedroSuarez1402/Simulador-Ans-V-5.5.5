"""Repositorio de Equipos RF (Radios y Antenas) sobre SQLModel.

Desacopla las consultas de base de datos (`session.get`) de los controladores FastAPI
y de los casos de uso de cálculo RF y generación de reportes.
"""

from typing import Optional, Tuple
from sqlmodel import Session

from app.domain.interfaces import EquipmentRepositoryPort
from app.infrastructure.database.models.antenna import Antenna
from app.infrastructure.database.models.radio import Radio
from app.infrastructure.repositories.catalog_cache import (
    get_cached_antenna_by_id,
    get_cached_radio_by_id,
)


class SQLModelEquipmentRepository(EquipmentRepositoryPort):
    """Implementación concreta del repositorio de equipamiento RF con SQLModel y caché."""

    def __init__(self, session: Optional[Session]) -> None:
        self.session = session

    def get_radio(self, radio_id: Optional[int]) -> Optional[Radio]:
        """Obtiene una entidad `Radio` por ID desde caché o DB."""
        return get_cached_radio_by_id(self.session, radio_id)

    def get_antenna(self, antenna_id: Optional[int]) -> Optional[Antenna]:
        """Obtiene una entidad `Antenna` por ID desde caché o DB."""
        return get_cached_antenna_by_id(self.session, antenna_id)

    def resolve_pair(
        self,
        radio_a_id: Optional[int],
        radio_b_id: Optional[int],
        antenna_a_id: Optional[int],
        antenna_b_id: Optional[int],
        symmetric: bool = True,
    ) -> Tuple[Optional[Radio], Optional[Radio], Optional[Antenna], Optional[Antenna]]:
        """Resuelve el par `(radio_a, radio_b, antenna_a, antenna_b)` respetando la bandera `symmetric`."""
        radio_a = self.get_radio(radio_a_id)
        radio_b = self.get_radio(radio_b_id) if (not symmetric and radio_b_id) else radio_a
        antenna_a = self.get_antenna(antenna_a_id)
        antenna_b = self.get_antenna(antenna_b_id) if (not symmetric and antenna_b_id) else antenna_a
        return radio_a, radio_b, antenna_a, antenna_b


EquipmentRepository = SQLModelEquipmentRepository
