"""Repositorio SQLModel para proyectos estrictamente aislados por usuario propietario."""

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from sqlmodel import Session, select

from app.domain.interfaces import ProjectRepositoryPort
from app.infrastructure.database.models.project import Project


def _require_valid_owner_id(owner_user_id: int) -> int:
    if not isinstance(owner_user_id, int) or owner_user_id <= 0:
        raise ValueError("Se requiere un ID de usuario propietario válido (> 0).")
    return owner_user_id


class SQLModelProjectRepository(ProjectRepositoryPort):
    """Implementa aislamiento multiusuario por `Project.user_id` en todas las consultas."""

    def __init__(self, session: Session) -> None:
        self.session = session

    def list_by_owner(self, owner_user_id: int) -> List[Project]:
        """Lista exclusivamente proyectos activos del propietario (excluye ajenos y huérfanos)."""
        owner_id = _require_valid_owner_id(owner_user_id)
        stmt = (
            select(Project)
            .where(Project.user_id.is_not(None), Project.user_id == owner_id)
            .order_by(Project.updated_at.desc(), Project.id.desc())
        )
        return list(self.session.exec(stmt).all())

    def get_by_id_for_owner(self, project_id: int, owner_user_id: int) -> Optional[Project]:
        """Obtiene un proyecto únicamente si su `user_id` coincide exactamente con el propietario."""
        owner_id = _require_valid_owner_id(owner_user_id)
        stmt = select(Project).where(
            Project.id == project_id,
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
        """Crea un proyecto nuevo asignando de forma inmutable `user_id = owner_user_id`."""
        owner_id = _require_valid_owner_id(owner_user_id)
        sanitized = {k: v for k, v in project_data.items() if k not in ("id", "user_id")}
        now_utc = datetime.now(timezone.utc)
        sanitized["user_id"] = owner_id
        sanitized.setdefault("created_at", now_utc)
        sanitized["updated_at"] = now_utc

        project = Project(**sanitized)
        self.session.add(project)
        self.session.commit()
        self.session.refresh(project)
        return project

    def update_for_owner(
        self,
        project_id: int,
        owner_user_id: int,
        updates: Dict[str, Any],
    ) -> Optional[Project]:
        """Modifica únicamente un proyecto propio, ignorando cualquier cambio sobre `user_id`."""
        project = self.get_by_id_for_owner(project_id, owner_user_id)
        if project is None:
            return None

        for key, value in updates.items():
            if key in ("id", "user_id", "created_at"):
                continue
            if hasattr(project, key):
                setattr(project, key, value)

        project.updated_at = datetime.now(timezone.utc)
        self.session.add(project)
        self.session.commit()
        self.session.refresh(project)
        return project

    def delete_for_owner(self, project_id: int, owner_user_id: int) -> bool:
        """Elimina un proyecto únicamente si pertenece al usuario en sesión."""
        project = self.get_by_id_for_owner(project_id, owner_user_id)
        if project is None:
            return False

        self.session.delete(project)
        self.session.commit()
        return True
