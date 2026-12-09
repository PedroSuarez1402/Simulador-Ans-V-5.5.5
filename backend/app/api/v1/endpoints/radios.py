"""Endpoints REST para el CRUD de Radios de Telecomunicaciones."""

from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlmodel import Session, col, or_, select
from app.core.database import get_session
from app.core.security import require_permission
from app.domain.permissions import RADIO_CATALOG_MANAGE, RADIO_MODULE_ACCESS
from app.infrastructure.database.models.radio import Radio
from app.infrastructure.repositories.catalog_cache import (
    get_cached_radio_by_id,
    get_cached_radios,
    invalidate_radios_cache,
)
from app.api.v1.schemas.radio import RadioCreate, RadioRead, RadioUpdate

router = APIRouter()


@router.get(
    "/",
    response_model=List[RadioRead],
    summary="Listar radios",
    description="Obtiene el catálogo de radios registrados con soporte para paginación y filtros.",
    dependencies=[Depends(require_permission(RADIO_MODULE_ACCESS))],
)
def list_radios(
    skip: int = Query(0, ge=0, description="Número de registros a omitir (offset)"),
    limit: int = Query(100, ge=1, le=500, description="Cantidad máxima de registros a retornar"),
    fabricante: Optional[str] = Query(None, description="Filtrar por fabricante exacto"),
    search: Optional[str] = Query(None, description="Buscar término en fabricante o modelo"),
    session: Session = Depends(get_session),
) -> List[Radio]:
    """Lista todos los radios registrados desde caché en memoria con filtros opcionales."""
    radios = get_cached_radios(session)
    if fabricante:
        fab_low = fabricante.lower()
        radios = [r for r in radios if fab_low in (r.fabricante or "").lower()]
    if search:
        term = search.lower()
        radios = [
            r
            for r in radios
            if term in (r.fabricante or "").lower() or term in (r.modelo or "").lower()
        ]
    return radios[skip : skip + limit]


@router.post(
    "/",
    response_model=RadioRead,
    status_code=status.HTTP_201_CREATED,
    summary="Crear radio",
    description="Registra un nuevo radio en la base de datos.",
    dependencies=[Depends(require_permission(RADIO_CATALOG_MANAGE))],
)
def create_radio(
    radio_in: RadioCreate,
    session: Session = Depends(get_session),
) -> Radio:
    """Crea un nuevo equipo de radio verificando que el modelo no esté duplicado."""
    # Verificar si el modelo ya existe
    existing = session.exec(select(Radio).where(Radio.modelo == radio_in.modelo)).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Ya existe un radio registrado con el modelo '{radio_in.modelo}'.",
        )

    db_radio = Radio.model_validate(radio_in)
    session.add(db_radio)
    session.commit()
    session.refresh(db_radio)
    invalidate_radios_cache()
    return db_radio


@router.get(
    "/{radio_id}",
    response_model=RadioRead,
    summary="Obtener radio por ID",
    description="Retorna el detalle técnico completo de un radio por su clave primaria.",
    dependencies=[Depends(require_permission(RADIO_MODULE_ACCESS))],
)
def get_radio(
    radio_id: int,
    session: Session = Depends(get_session),
) -> Radio:
    """Busca y retorna un radio por su ID."""
    db_radio = get_cached_radio_by_id(session, radio_id)
    if not db_radio:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No se encontró ningún radio con ID {radio_id}.",
        )
    return db_radio


@router.put(
    "/{radio_id}",
    response_model=RadioRead,
    summary="Actualizar radio",
    description="Actualiza parcial o totalmente las propiedades de un radio existente.",
    dependencies=[Depends(require_permission(RADIO_CATALOG_MANAGE))],
)
@router.patch(
    "/{radio_id}",
    response_model=RadioRead,
    summary="Actualizar parcialmente radio",
    description="Actualiza parcialmente las propiedades de un radio existente.",
    dependencies=[Depends(require_permission(RADIO_CATALOG_MANAGE))],
)
def update_radio(
    radio_id: int,
    radio_in: RadioUpdate,
    session: Session = Depends(get_session),
) -> Radio:
    """Actualiza los campos de un radio existente."""
    db_radio = session.get(Radio, radio_id)
    if not db_radio:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No se encontró ningún radio con ID {radio_id}.",
        )

    # Si se modifica el modelo, verificar que no colisione con otro
    if radio_in.modelo and radio_in.modelo != db_radio.modelo:
        collision = session.exec(
            select(Radio).where(Radio.modelo == radio_in.modelo, Radio.id != radio_id)
        ).first()
        if collision:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Ya existe otro radio con el modelo '{radio_in.modelo}'.",
            )

    update_data = radio_in.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(db_radio, field, value)

    db_radio.updated_at = datetime.now(timezone.utc)
    session.add(db_radio)
    session.commit()
    session.refresh(db_radio)
    invalidate_radios_cache()
    return db_radio


@router.delete(
    "/{radio_id}",
    status_code=status.HTTP_200_OK,
    summary="Eliminar radio",
    description="Elimina un radio del catálogo por su ID.",
    dependencies=[Depends(require_permission(RADIO_CATALOG_MANAGE))],
)
def delete_radio(
    radio_id: int,
    session: Session = Depends(get_session),
) -> dict:
    """Elimina el radio indicado de la base de datos."""
    db_radio = session.get(Radio, radio_id)
    if not db_radio:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No se encontró ningún radio con ID {radio_id}.",
        )

    session.delete(db_radio)
    session.commit()
    invalidate_radios_cache()
    return {
        "status": "ok",
        "message": f"Radio '{db_radio.modelo}' (ID {radio_id}) eliminado exitosamente.",
    }
