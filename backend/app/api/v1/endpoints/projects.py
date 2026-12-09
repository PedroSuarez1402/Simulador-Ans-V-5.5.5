"""Endpoints REST delgados para gestión Cloud-First de proyectos aislados por propietario SSO."""

from typing import List, Optional
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Response, status
from sqlmodel import Session

from app.api.v1.schemas.project import (
    ProjectCreate,
    ProjectDetailRead,
    ProjectDuplicateRequest,
    ProjectReplace,
    ProjectSummaryRead,
    ProjectUpdate,
)
from app.core.database import get_session
from app.core.security import AuthenticatedSsoContext, require_permission
from app.domain.permissions import RADIO_MODULE_ACCESS
from app.infrastructure.repositories.project_repository import SQLModelProjectRepository
from app.use_cases.projects import (
    ProjectNameConflictError,
    ProjectNotFoundError,
    ProjectUseCase,
    ProjectVersionConflictError,
)

router = APIRouter()


def _build_use_case(session: Session) -> ProjectUseCase:
    return ProjectUseCase(repository=SQLModelProjectRepository(session))


def _raise_version_conflict(exc: ProjectVersionConflictError) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail={
            "code": "VERSION_CONFLICT",
            "message": str(exc),
            "current_version": exc.current_version,
            "expected_version": exc.expected_version,
        },
    )


@router.get(
    "/",
    response_model=List[ProjectSummaryRead],
    summary="Listar cabeceras ligeras de proyectos del usuario en sesión",
)
def list_projects(
    search: Optional[str] = Query(default=None, max_length=150),
    topology_mode: Optional[str] = Query(default=None, max_length=20),
    sort_by: str = Query(default="updated_at", pattern="^(updated_at|created_at|nombre)$"),
    sort_order: str = Query(default="desc", pattern="^(asc|desc)$"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    ctx: AuthenticatedSsoContext = Depends(require_permission(RADIO_MODULE_ACCESS)),
    session: Session = Depends(get_session),
) -> List[ProjectSummaryRead]:
    """Devuelve únicamente cabeceras indexadas de proyectos propios (sin `design_payload`)."""
    return _build_use_case(session).list_projects(
        ctx.local_user_id,
        search=search,
        topology_mode=topology_mode,
        sort_by=sort_by,
        sort_order=sort_order,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/{project_uuid}",
    response_model=ProjectDetailRead,
    summary="Obtener proyecto propio completo por UUID",
)
def get_project(
    project_uuid: str,
    ctx: AuthenticatedSsoContext = Depends(require_permission(RADIO_MODULE_ACCESS)),
    session: Session = Depends(get_session),
) -> ProjectDetailRead:
    """Recupera el proyecto completo (incluyendo `design_payload`) validando ownership estricto."""
    try:
        return _build_use_case(session).get_project(project_uuid, ctx.local_user_id)
    except ProjectNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post(
    "/",
    response_model=ProjectDetailRead,
    status_code=status.HTTP_201_CREATED,
    summary="Crear proyecto asociado al usuario en sesión",
)
def create_project(
    payload: ProjectCreate,
    ctx: AuthenticatedSsoContext = Depends(require_permission(RADIO_MODULE_ACCESS)),
    session: Session = Depends(get_session),
) -> ProjectDetailRead:
    """Crea un proyecto nuevo perteneciente exclusivamente al usuario autenticado."""
    try:
        return _build_use_case(session).create_project(ctx.local_user_id, payload.model_dump())
    except ProjectNameConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post(
    "/{project_uuid}/duplicate",
    response_model=ProjectDetailRead,
    status_code=status.HTTP_201_CREATED,
    summary="Duplicar un proyecto propio",
)
def duplicate_project(
    project_uuid: str,
    payload: Optional[ProjectDuplicateRequest] = Body(default=None),
    ctx: AuthenticatedSsoContext = Depends(require_permission(RADIO_MODULE_ACCESS)),
    session: Session = Depends(get_session),
) -> ProjectDetailRead:
    """Duplica un proyecto existente del usuario generando un nuevo UUID y versión 1."""
    try:
        custom_name = payload.nombre if payload is not None else None
        return _build_use_case(session).duplicate_project(
            project_uuid,
            ctx.local_user_id,
            custom_name=custom_name,
        )
    except ProjectNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ProjectNameConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.put(
    "/{project_uuid}",
    response_model=ProjectDetailRead,
    summary="Reemplazar proyecto propio con control de concurrencia optimista",
)
def put_project(
    project_uuid: str,
    payload: ProjectReplace,
    ctx: AuthenticatedSsoContext = Depends(require_permission(RADIO_MODULE_ACCESS)),
    session: Session = Depends(get_session),
) -> ProjectDetailRead:
    """Actualiza completamente un proyecto propio verificando ownership y `expected_version`."""
    try:
        return _build_use_case(session).update_project(
            project_uuid,
            ctx.local_user_id,
            payload.expected_version,
            payload.model_dump(),
            replace=True,
        )
    except ProjectNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ProjectVersionConflictError as exc:
        raise _raise_version_conflict(exc) from exc
    except ProjectNameConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.patch(
    "/{project_uuid}",
    response_model=ProjectDetailRead,
    summary="Actualizar parcialmente proyecto propio con control de concurrencia optimista",
)
def patch_project(
    project_uuid: str,
    payload: ProjectUpdate,
    ctx: AuthenticatedSsoContext = Depends(require_permission(RADIO_MODULE_ACCESS)),
    session: Session = Depends(get_session),
) -> ProjectDetailRead:
    """Actualiza parcialmente un proyecto propio verificando ownership y `expected_version`."""
    try:
        return _build_use_case(session).update_project(
            project_uuid,
            ctx.local_user_id,
            payload.expected_version,
            payload.model_dump(exclude_unset=True),
            replace=False,
        )
    except ProjectNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ProjectVersionConflictError as exc:
        raise _raise_version_conflict(exc) from exc
    except ProjectNameConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.delete(
    "/{project_uuid}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Eliminar proyecto propio",
)
def delete_project(
    project_uuid: str,
    ctx: AuthenticatedSsoContext = Depends(require_permission(RADIO_MODULE_ACCESS)),
    session: Session = Depends(get_session),
) -> Response:
    """Elimina un proyecto únicamente si pertenece al usuario autenticado."""
    try:
        _build_use_case(session).delete_project(project_uuid, ctx.local_user_id)
    except ProjectNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)
