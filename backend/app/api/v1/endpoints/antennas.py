"""Endpoints REST para el CRUD de Antenas de Telecomunicaciones."""

from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlmodel import Session, or_, select
from app.core.database import get_session
from app.core.security import require_permission
from app.domain.permissions import RADIO_CATALOG_MANAGE, RADIO_MODULE_ACCESS
from app.infrastructure.database.models.antenna import Antenna
from app.infrastructure.repositories.catalog_cache import (
    get_cached_antenna_by_id,
    get_cached_antennas,
    invalidate_antennas_cache,
)
from app.api.v1.schemas.antenna import AntennaCreate, AntennaRead, AntennaUpdate

router = APIRouter()


@router.get(
    "/",
    response_model=List[AntennaRead],
    summary="Listar antenas",
    description="Obtiene el catálogo de antenas registradas con soporte para filtros de ganancia, fabricante y búsqueda de texto.",
    dependencies=[Depends(require_permission(RADIO_MODULE_ACCESS))],
)
def list_antennas(
    skip: int = Query(0, ge=0, description="Número de registros a omitir (offset)"),
    limit: int = Query(100, ge=1, le=500, description="Cantidad máxima de registros a retornar"),
    fabricante: Optional[str] = Query(None, description="Filtrar por fabricante exacto o parcial"),
    ganancia_min_dbi: Optional[float] = Query(None, description="Filtrar antenas con ganancia mayor o igual"),
    search: Optional[str] = Query(None, description="Buscar término en fabricante o modelo"),
    session: Session = Depends(get_session),
) -> List[Antenna]:
    """Lista todas las antenas registradas desde caché en memoria con filtros opcionales."""
    antennas = get_cached_antennas(session)
    if fabricante:
        fab_low = fabricante.lower()
        antennas = [a for a in antennas if fab_low in (a.fabricante or "").lower()]
    if ganancia_min_dbi is not None:
        antennas = [a for a in antennas if a.ganancia_dbi >= ganancia_min_dbi]
    if search:
        term = search.lower()
        antennas = [
            a
            for a in antennas
            if term in (a.fabricante or "").lower() or term in (a.modelo or "").lower()
        ]
    return antennas[skip : skip + limit]


@router.post(
    "/",
    response_model=AntennaRead,
    status_code=status.HTTP_201_CREATED,
    summary="Crear antena",
    description="Registra una nueva antena en la base de datos.",
    dependencies=[Depends(require_permission(RADIO_CATALOG_MANAGE))],
)
def create_antenna(
    antenna_in: AntennaCreate,
    session: Session = Depends(get_session),
) -> Antenna:
    """Crea una nueva antena verificando que el modelo no esté duplicado."""
    existing = session.exec(select(Antenna).where(Antenna.modelo == antenna_in.modelo)).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Ya existe una antena registrada con el modelo '{antenna_in.modelo}'.",
        )

    db_antenna = Antenna.model_validate(antenna_in)
    session.add(db_antenna)
    session.commit()
    session.refresh(db_antenna)
    invalidate_antennas_cache()
    return db_antenna


@router.get(
    "/{antenna_id}",
    response_model=AntennaRead,
    summary="Obtener antena por ID",
    description="Retorna el detalle técnico completo de una antena por su clave primaria.",
    dependencies=[Depends(require_permission(RADIO_MODULE_ACCESS))],
)
def get_antenna(
    antenna_id: int,
    session: Session = Depends(get_session),
) -> Antenna:
    """Busca y retorna una antena por su ID."""
    db_antenna = get_cached_antenna_by_id(session, antenna_id)
    if not db_antenna:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No se encontró ninguna antena con ID {antenna_id}.",
        )
    return db_antenna


@router.put(
    "/{antenna_id}",
    response_model=AntennaRead,
    summary="Actualizar antena",
    description="Actualiza parcial o totalmente las propiedades técnicas de una antena existente.",
    dependencies=[Depends(require_permission(RADIO_CATALOG_MANAGE))],
)
@router.patch(
    "/{antenna_id}",
    response_model=AntennaRead,
    summary="Actualizar parcialmente antena",
    description="Actualiza parcialmente las propiedades técnicas de una antena existente.",
    dependencies=[Depends(require_permission(RADIO_CATALOG_MANAGE))],
)
def update_antenna(
    antenna_id: int,
    antenna_in: AntennaUpdate,
    session: Session = Depends(get_session),
) -> Antenna:
    """Actualiza los campos de una antena existente."""
    db_antenna = session.get(Antenna, antenna_id)
    if not db_antenna:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No se encontró ninguna antena con ID {antenna_id}.",
        )

    # Si se modifica el modelo, verificar que no colisione con otro
    if antenna_in.modelo and antenna_in.modelo != db_antenna.modelo:
        collision = session.exec(
            select(Antenna).where(Antenna.modelo == antenna_in.modelo, Antenna.id != antenna_id)
        ).first()
        if collision:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Ya existe otra antena con el modelo '{antenna_in.modelo}'.",
            )

    update_data = antenna_in.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(db_antenna, field, value)

    db_antenna.updated_at = datetime.now(timezone.utc)
    session.add(db_antenna)
    session.commit()
    session.refresh(db_antenna)
    invalidate_antennas_cache()
    return db_antenna


@router.delete(
    "/{antenna_id}",
    status_code=status.HTTP_200_OK,
    summary="Eliminar antena",
    description="Elimina una antena del catálogo por su ID.",
    dependencies=[Depends(require_permission(RADIO_CATALOG_MANAGE))],
)
def delete_antenna(
    antenna_id: int,
    session: Session = Depends(get_session),
) -> dict:
    """Elimina la antena indicada de la base de datos."""
    db_antenna = session.get(Antenna, antenna_id)
    if not db_antenna:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No se encontró ninguna antena con ID {antenna_id}.",
        )

    session.delete(db_antenna)
    session.commit()
    invalidate_antennas_cache()
    return {
        "status": "ok",
        "message": f"Antena '{db_antenna.modelo}' (ID {antenna_id}) eliminada exitosamente.",
    }
