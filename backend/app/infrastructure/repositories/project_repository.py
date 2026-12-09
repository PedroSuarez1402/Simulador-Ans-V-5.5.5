"""Repositorio SQLModel en dos velocidades aislado por usuario propietario."""

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from uuid import uuid4

from sqlalchemy import update as sa_update
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from app.domain.interfaces import ProjectRepositoryPort
from app.infrastructure.database.models.project import Project

_SORTABLE_COLUMNS = {
    "updated_at": Project.updated_at,
    "created_at": Project.created_at,
    "nombre": Project.nombre,
}

_IMMUTABLE_UPDATE_FIELDS = frozenset(
    {"id", "uuid", "user_id", "organization_id", "version", "created_at", "updated_at"}
)


def _require_valid_owner_id(owner_user_id: int) -> int:
    if not isinstance(owner_user_id, int) or owner_user_id <= 0:
        raise ValueError("Se requiere un ID de usuario propietario válido (> 0).")
    return owner_user_id


class SQLModelProjectRepository(ProjectRepositoryPort):
    """Implementa aislamiento multiusuario por `Project.user_id` y consultas en dos velocidades."""

    def __init__(self, session: Session) -> None:
        self.session = session

    def list_summaries_by_owner(
        self,
        owner_user_id: int,
        *,
        search: Optional[str] = None,
        topology_mode: Optional[str] = None,
        sort_by: str = "updated_at",
        sort_order: str = "desc",
        limit: int = 50,
        offset: int = 0,
    ) -> List[Dict[str, Any]]:
        """Lista solo las columnas de cabecera relacional (excluye `design_payload` desde SQL)."""
        owner_id = _require_valid_owner_id(owner_user_id)
        stmt = select(
            Project.uuid,
            Project.organization_id,
            Project.nombre,
            Project.descripcion,
            Project.topology_mode,
            Project.site_count,
            Project.link_count,
            Project.frecuencia_ghz,
            Project.distancia_total_km,
            Project.schema_version,
            Project.version,
            Project.created_at,
            Project.updated_at,
        ).where(Project.user_id.is_not(None), Project.user_id == owner_id)

        clean_search = (search or "").strip()
        if clean_search:
            escaped = (
                clean_search.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            )
            stmt = stmt.where(Project.nombre.ilike(f"%{escaped}%", escape="\\"))

        clean_topo = (topology_mode or "").strip().upper()
        if clean_topo:
            stmt = stmt.where(Project.topology_mode == clean_topo)

        sort_col = _SORTABLE_COLUMNS.get((sort_by or "updated_at").strip(), Project.updated_at)
        is_asc = (sort_order or "desc").strip().lower() == "asc"
        stmt = stmt.order_by(
            sort_col.asc() if is_asc else sort_col.desc(),
            Project.id.asc() if is_asc else Project.id.desc(),
        )

        safe_limit = max(1, min(int(limit), 200))
        safe_offset = max(0, int(offset))
        stmt = stmt.offset(safe_offset).limit(safe_limit)

        rows = self.session.exec(stmt).all()
        return [dict(row._mapping) for row in rows]

    def get_by_uuid_for_owner(
        self,
        project_uuid: str,
        owner_user_id: int,
    ) -> Optional[Project]:
        """Obtiene un proyecto completo por UUID solo si `user_id` coincide con el propietario."""
        owner_id = _require_valid_owner_id(owner_user_id)
        clean_uuid = (project_uuid or "").strip()
        if not clean_uuid:
            return None
        stmt = select(Project).where(
            Project.uuid == clean_uuid,
            Project.user_id.is_not(None),
            Project.user_id == owner_id,
        )
        return self.session.exec(stmt).first()

    def get_by_name_for_owner(self, nombre: str, owner_user_id: int) -> Optional[Project]:
        """Verifica duplicidad de nombre únicamente dentro del espacio del propietario."""
        owner_id = _require_valid_owner_id(owner_user_id)
        stmt = select(Project).where(
            Project.nombre == nombre,
            Project.user_id.is_not(None),
            Project.user_id == owner_id,
        )
        return self.session.exec(stmt).first()

    def create_for_owner(self, owner_user_id: int, project_data: Dict[str, Any]) -> Project:
        """Crea un proyecto nuevo asignando `user_id = owner_user_id`, UUID único y versión 1."""
        owner_id = _require_valid_owner_id(owner_user_id)
        sanitized = {
            k: v
            for k, v in project_data.items()
            if k not in ("id", "uuid", "user_id", "version")
        }
        now_utc = datetime.now(timezone.utc)
        sanitized["uuid"] = str(uuid4())
        sanitized["user_id"] = owner_id
        sanitized["version"] = 1
        sanitized.setdefault("created_at", now_utc)
        sanitized["updated_at"] = now_utc

        project = Project(**sanitized)
        self.session.add(project)
        try:
            self.session.commit()
        except IntegrityError:
            self.session.rollback()
            raise
        self.session.refresh(project)
        return project

    def update_for_owner_with_version(
        self,
        project_uuid: str,
        owner_user_id: int,
        expected_version: int,
        updates: Dict[str, Any],
    ) -> Tuple[str, Optional[Project]]:
        """Actualiza atómicamente solo si `user_id` y `version == expected_version` coinciden."""
        owner_id = _require_valid_owner_id(owner_user_id)
        clean_uuid = (project_uuid or "").strip()
        if not clean_uuid:
            return ("not_found", None)

        clean_values = {
            k: v
            for k, v in updates.items()
            if k not in _IMMUTABLE_UPDATE_FIELDS and hasattr(Project, k)
        }
        clean_values["updated_at"] = datetime.now(timezone.utc)
        clean_values["version"] = Project.version + 1

        stmt = (
            sa_update(Project)
            .where(
                Project.uuid == clean_uuid,
                Project.user_id.is_not(None),
                Project.user_id == owner_id,
                Project.version == int(expected_version),
            )
            .values(**clean_values)
        )
        try:
            result = self.session.execute(stmt)
            self.session.commit()
        except IntegrityError:
            self.session.rollback()
            raise

        if result.rowcount == 0:
            latest = self.get_by_uuid_for_owner(clean_uuid, owner_id)
            if latest is None:
                return ("not_found", None)
            return ("version_conflict", latest)

        self.session.expire_all()
        updated = self.get_by_uuid_for_owner(clean_uuid, owner_id)
        if updated is None:
            return ("not_found", None)
        return ("ok", updated)

    def delete_for_owner(self, project_uuid: str, owner_user_id: int) -> bool:
        """Elimina un proyecto únicamente si pertenece al usuario en sesión."""
        project = self.get_by_uuid_for_owner(project_uuid, owner_user_id)
        if project is None:
            return False

        self.session.delete(project)
        self.session.commit()
        return True
