"""Exportación unificada de esquemas DTO de Pydantic / SQLModel."""

from app.schemas.antenna import AntennaCreate, AntennaRead, AntennaUpdate
from app.schemas.radio import RadioCreate, RadioRead, RadioUpdate

__all__ = [
    "RadioCreate",
    "RadioUpdate",
    "RadioRead",
    "AntennaCreate",
    "AntennaUpdate",
    "AntennaRead",
]
