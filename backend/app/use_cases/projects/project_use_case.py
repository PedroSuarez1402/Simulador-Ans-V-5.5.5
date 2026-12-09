"""Caso de uso de ciclo de vida de proyectos con aislamiento multiusuario estricto."""

from typing import Any, Dict, List
from app.domain.geodesy import geodesic_wgs84_inverse
from app.domain.interfaces import ProjectRepositoryPort


class ProjectNotFoundError(Exception):
    """El proyecto no existe o no pertenece al usuario autenticado."""


class ProjectNameConflictError(Exception):
    """El usuario ya posee otro proyecto registrado con ese nombre."""


class ProjectUseCase:
    """Orquesta operaciones CRUD de proyectos delegando persistencia filtrada por propietario."""

    def __init__(self, repository: ProjectRepositoryPort) -> None:
        self.repository = repository

    def list_projects(self, owner_user_id: int) -> List[Any]:
        """Lista todos los proyectos propiedad exclusiva del usuario autenticado."""
        return self.repository.list_by_owner(owner_user_id)

    def get_project(self, project_id: int, owner_user_id: int) -> Any:
        """Retorna un proyecto verificando que pertenezca al propietario en sesión."""
        project = self.repository.get_by_id_for_owner(project_id, owner_user_id)
        if project is None:
            raise ProjectNotFoundError("Proyecto no encontrado.")
        return project

    def create_project(self, owner_user_id: int, payload_data: Dict[str, Any]) -> Any:
        """Crea un proyecto único por usuario y calcula distancia/azimut WGS-84."""
        nombre = str(payload_data.get("nombre") or "").strip()
        if not nombre:
            raise ValueError("El nombre del proyecto es obligatorio.")

        existing = self.repository.get_by_name_for_owner(nombre, owner_user_id)
        if existing is not None:
            raise ProjectNameConflictError(
                f"Ya tienes un proyecto registrado con el nombre '{nombre}'."
            )

        data = dict(payload_data)
        data["nombre"] = nombre
        data.pop("user_id", None)
        dist_km, az_ab, az_ba = geodesic_wgs84_inverse(
            float(data["lat_a"]),
            float(data["lon_a"]),
            float(data["lat_b"]),
            float(data["lon_b"]),
        )
        data["distancia_km"] = round(dist_km, 3)
        data["azimut_ab_deg"] = round(az_ab, 2)
        data["azimut_ba_deg"] = round(az_ba, 2)
        return self.repository.create_for_owner(owner_user_id, data)

    def update_project(
        self,
        project_id: int,
        owner_user_id: int,
        updates: Dict[str, Any],
    ) -> Any:
        """Actualiza un proyecto propio verificando unicidad de nombre dentro de la cuenta."""
        current = self.repository.get_by_id_for_owner(project_id, owner_user_id)
        if current is None:
            raise ProjectNotFoundError("Proyecto no encontrado.")

        clean_updates = {k: v for k, v in updates.items() if k not in ("id", "user_id")}
        if "nombre" in clean_updates and clean_updates["nombre"] is not None:
            next_name = str(clean_updates["nombre"]).strip()
            if not next_name:
                raise ValueError("El nombre del proyecto no puede estar vacío.")
            clean_updates["nombre"] = next_name
            if next_name != current.nombre:
                conflict = self.repository.get_by_name_for_owner(next_name, owner_user_id)
                if conflict is not None and conflict.id != project_id:
                    raise ProjectNameConflictError(
                        f"Ya tienes otro proyecto registrado con el nombre '{next_name}'."
                    )

        coord_fields = {"lat_a", "lon_a", "lat_b", "lon_b"}
        if any(field in clean_updates for field in coord_fields):
            lat_a = float(clean_updates.get("lat_a", current.lat_a))
            lon_a = float(clean_updates.get("lon_a", current.lon_a))
            lat_b = float(clean_updates.get("lat_b", current.lat_b))
            lon_b = float(clean_updates.get("lon_b", current.lon_b))
            dist_km, az_ab, az_ba = geodesic_wgs84_inverse(lat_a, lon_a, lat_b, lon_b)
            clean_updates["distancia_km"] = round(dist_km, 3)
            clean_updates["azimut_ab_deg"] = round(az_ab, 2)
            clean_updates["azimut_ba_deg"] = round(az_ba, 2)

        updated = self.repository.update_for_owner(project_id, owner_user_id, clean_updates)
        if updated is None:
            raise ProjectNotFoundError("Proyecto no encontrado.")
        return updated

    def delete_project(self, project_id: int, owner_user_id: int) -> None:
        """Elimina un proyecto propio verificando ownership estricto."""
        deleted = self.repository.delete_for_owner(project_id, owner_user_id)
        if not deleted:
            raise ProjectNotFoundError("Proyecto no encontrado.")
