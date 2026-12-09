"""Endpoints REST delgados para gestión de proyectos aislados por propietario SSO."""

from typing import List
from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlmodel import Session

from app.api.v1.schemas.project import ProjectCreate, ProjectRead, ProjectUpdate
from app.core.database import get_session
from app.core.security import AuthenticatedSsoContext, require_permission
from app.domain.permissions import RADIO_MODULE_ACCESS
from app.infrastructure.repositories.project_repository import SQLModelProjectRepository
from app.use_cases.projects import (
    ProjectNameConflictError,
    ProjectNotFoundError,
    ProjectUseCase,
)

router = APIRouter()


def _build_use_case(session: Session) -> ProjectUseCase:
    return ProjectUseCase(repository=SQLModelProjectRepository(session))


@router.get("/", response_model=List[ProjectRead], summary="Listar proyectos del usuario en sesión")
def list_projects(
    ctx: AuthenticatedSsoContext = Depends(require_permission(RADIO_MODULE_ACCESS)),
    session: Session = Depends(get_session),
) -> List[ProjectRead]:
    """Devuelve únicamente los proyectos propiedad del usuario autenticado."""
    return _build_use_case(session).list_projects(ctx.local_user_id)


@router.get("/{project_id}", response_model=ProjectRead, summary="Obtener proyecto propio por ID")
def get_project(
    project_id: int,
    ctx: AuthenticatedSsoContext = Depends(require_permission(RADIO_MODULE_ACCESS)),
    session: Session = Depends(get_session),
) -> ProjectRead:
    """Recupera un proyecto validando ownership estricto."""
    try:
        return _build_use_case(session).get_project(project_id, ctx.local_user_id)
    except ProjectNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post(
    "/",
    response_model=ProjectRead,
    status_code=status.HTTP_201_CREATED,
    summary="Crear proyecto asociado al usuario en sesión",
)
def create_project(
    payload: ProjectCreate,
    ctx: AuthenticatedSsoContext = Depends(require_permission(RADIO_MODULE_ACCESS)),
    session: Session = Depends(get_session),
) -> ProjectRead:
    """Crea un proyecto nuevo perteneciente exclusivamente al usuario autenticado."""
    try:
        return _build_use_case(session).create_project(ctx.local_user_id, payload.model_dump())
    except ProjectNameConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.put("/{project_id}", response_model=ProjectRead, summary="Reemplazar proyecto propio")
def put_project(
    project_id: int,
    payload: ProjectCreate,
    ctx: AuthenticatedSsoContext = Depends(require_permission(RADIO_MODULE_ACCESS)),
    session: Session = Depends(get_session),
) -> ProjectRead:
    """Actualiza completamente un proyecto propio verificando ownership estricto."""
    try:
        return _build_use_case(session).update_project(
            project_id, ctx.local_user_id, payload.model_dump()
        )
    except ProjectNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ProjectNameConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.patch("/{project_id}", response_model=ProjectRead, summary="Actualizar parcialmente proyecto propio")
def patch_project(
    project_id: int,
    payload: ProjectUpdate,
    ctx: AuthenticatedSsoContext = Depends(require_permission(RADIO_MODULE_ACCESS)),
    session: Session = Depends(get_session),
) -> ProjectRead:
    """Actualiza parcialmente un proyecto propio verificando ownership estricto."""
    try:
        return _build_use_case(session).update_project(
            project_id,
            ctx.local_user_id,
            payload.model_dump(exclude_unset=True),
        )
    except ProjectNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ProjectNameConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.delete(
    "/{project_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Eliminar proyecto propio",
)
def delete_project(
    project_id: int,
    ctx: AuthenticatedSsoContext = Depends(require_permission(RADIO_MODULE_ACCESS)),
    session: Session = Depends(get_session),
) -> Response:
    """Elimina un proyecto únicamente si pertenece al usuario autenticado."""
    try:
        _build_use_case(session).delete_project(project_id, ctx.local_user_id)
    except ProjectNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)
