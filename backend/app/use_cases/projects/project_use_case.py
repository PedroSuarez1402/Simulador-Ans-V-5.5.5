"""Caso de uso de ciclo de vida Cloud-First de proyectos con aislamiento y control de versión."""

import copy
from typing import Any, Dict, List, Optional
from sqlalchemy.exc import IntegrityError

from app.domain.interfaces import ProjectRepositoryPort
from app.domain.project_design import (
    ProjectHeaderSummary,
    apply_legacy_fields_to_design_payload,
    build_design_payload_from_legacy_fields,
    summarize_project_design,
)


class ProjectNotFoundError(Exception):
    """El proyecto no existe o no pertenece al usuario autenticado."""


class ProjectNameConflictError(Exception):
    """El usuario ya posee otro proyecto registrado con ese nombre."""


class ProjectVersionConflictError(Exception):
    """Conflicto de concurrencia optimista: el servidor tiene una versión más reciente."""

    def __init__(self, current_version: int, expected_version: int) -> None:
        self.current_version = int(current_version)
        self.expected_version = int(expected_version)
        super().__init__(
            f"Conflicto de versión: enviaste versión {self.expected_version}, "
            f"pero la versión actual en servidor es {self.current_version}."
        )


def _summary_to_columns(summary: ProjectHeaderSummary) -> Dict[str, Any]:
    return {
        "topology_mode": summary.topology_mode,
        "site_count": summary.site_count,
        "link_count": summary.link_count,
        "frecuencia_ghz": summary.frecuencia_ghz,
        "distancia_total_km": summary.distancia_total_km,
        "sitio_a_nombre": summary.sitio_a_nombre,
        "lat_a": summary.lat_a,
        "lon_a": summary.lon_a,
        "altura_a": summary.altura_a,
        "sitio_b_nombre": summary.sitio_b_nombre,
        "lat_b": summary.lat_b,
        "lon_b": summary.lon_b,
        "altura_b": summary.altura_b,
        "capacidad_mbps": summary.capacidad_mbps,
        "potencia_tx_dbm": summary.potencia_tx_dbm,
        "ancho_canal_mhz": summary.ancho_canal_mhz,
        "factor_k": summary.factor_k,
        "perdidas_adicionales_db": summary.perdidas_adicionales_db,
        "radio_id": summary.radio_id,
        "antenna_id": summary.antenna_id,
        "distancia_km": summary.distancia_km,
        "azimut_ab_deg": summary.azimut_ab_deg,
        "azimut_ba_deg": summary.azimut_ba_deg,
    }


def _truncate_copy_name(base_name: str, suffix: str) -> str:
    max_base_len = max(1, 150 - len(suffix))
    return f"{base_name[:max_base_len].rstrip()}{suffix}"


class ProjectUseCase:
    """Orquesta operaciones CRUD Cloud-First sincronizando cabecera y `design_payload`."""

    def __init__(self, repository: ProjectRepositoryPort) -> None:
        self.repository = repository

    def list_projects(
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
        """Lista cabeceras ligeras de los proyectos propiedad del usuario en sesión."""
        return self.repository.list_summaries_by_owner(
            owner_user_id,
            search=search,
            topology_mode=topology_mode,
            sort_by=sort_by,
            sort_order=sort_order,
            limit=limit,
            offset=offset,
        )

    def get_project(self, project_uuid: str, owner_user_id: int) -> Any:
        """Retorna el proyecto completo validando ownership estricto por UUID."""
        project = self.repository.get_by_uuid_for_owner(project_uuid, owner_user_id)
        if project is None:
            raise ProjectNotFoundError("Proyecto no encontrado.")
        return project

    def create_project(
        self,
        owner_user_id: int,
        payload_data: Dict[str, Any],
        *,
        organization_id: Optional[str] = None,
    ) -> Any:
        """Crea un proyecto único por usuario sincronizando cabecera y `design_payload`."""
        nombre = str(payload_data.get("nombre") or "").strip()
        if not nombre:
            raise ValueError("El nombre del proyecto es obligatorio.")

        if self.repository.get_by_name_for_owner(nombre, owner_user_id) is not None:
            raise ProjectNameConflictError(
                f"Ya tienes un proyecto registrado con el nombre '{nombre}'."
            )

        raw_design = payload_data.get("design_payload")
        if isinstance(raw_design, dict):
            design_payload = copy.deepcopy(raw_design)
        else:
            design_payload = build_design_payload_from_legacy_fields(payload_data)

        summary = summarize_project_design(design_payload)
        db_payload: Dict[str, Any] = {
            "nombre": nombre,
            "descripcion": payload_data.get("descripcion"),
            "schema_version": str(payload_data.get("schema_version") or "2.1").strip() or "2.1",
            "organization_id": organization_id,
            "design_payload": design_payload,
            **_summary_to_columns(summary),
        }

        try:
            return self.repository.create_for_owner(owner_user_id, db_payload)
        except IntegrityError as exc:
            raise ProjectNameConflictError(
                f"Ya tienes un proyecto registrado con el nombre '{nombre}'."
            ) from exc

    def update_project(
        self,
        project_uuid: str,
        owner_user_id: int,
        expected_version: int,
        updates: Dict[str, Any],
        *,
        replace: bool = False,
    ) -> Any:
        """Actualiza un proyecto propio con control de concurrencia optimista (`expected_version`)."""
        current = self.repository.get_by_uuid_for_owner(project_uuid, owner_user_id)
        if current is None:
            raise ProjectNotFoundError("Proyecto no encontrado.")

        if int(current.version) != int(expected_version):
            raise ProjectVersionConflictError(int(current.version), expected_version)

        clean_updates = {
            k: v
            for k, v in updates.items()
            if k not in ("id", "uuid", "user_id", "organization_id", "expected_version", "version")
        }

        db_updates: Dict[str, Any] = {}
        if "nombre" in clean_updates and clean_updates["nombre"] is not None:
            next_name = str(clean_updates["nombre"]).strip()
            if not next_name:
                raise ValueError("El nombre del proyecto no puede estar vacío.")
            if next_name != current.nombre:
                conflict = self.repository.get_by_name_for_owner(next_name, owner_user_id)
                if conflict is not None and conflict.uuid != current.uuid:
                    raise ProjectNameConflictError(
                        f"Ya tienes otro proyecto registrado con el nombre '{next_name}'."
                    )
            db_updates["nombre"] = next_name

        if "descripcion" in clean_updates:
            db_updates["descripcion"] = clean_updates["descripcion"]
        if "schema_version" in clean_updates and clean_updates["schema_version"] is not None:
            db_updates["schema_version"] = str(clean_updates["schema_version"]).strip() or "2.1"

        incoming_design = clean_updates.get("design_payload")
        if isinstance(incoming_design, dict):
            next_design = copy.deepcopy(incoming_design)
        elif replace:
            next_design = build_design_payload_from_legacy_fields(clean_updates)
        else:
            next_design = apply_legacy_fields_to_design_payload(
                current.design_payload, clean_updates
            )

        summary = summarize_project_design(next_design)
        db_updates["design_payload"] = next_design
        db_updates.update(_summary_to_columns(summary))

        try:
            op_status, result_project = self.repository.update_for_owner_with_version(
                project_uuid,
                owner_user_id,
                expected_version,
                db_updates,
            )
        except IntegrityError as exc:
            raise ProjectNameConflictError(
                "Ya tienes otro proyecto registrado con ese nombre."
            ) from exc

        if op_status == "not_found" or result_project is None:
            raise ProjectNotFoundError("Proyecto no encontrado.")
        if op_status == "version_conflict":
            raise ProjectVersionConflictError(int(result_project.version), expected_version)
        return result_project

    def duplicate_project(
        self,
        project_uuid: str,
        owner_user_id: int,
        custom_name: Optional[str] = None,
    ) -> Any:
        """Duplica un proyecto propio asignándole un nuevo UUID y versión inicial 1."""
        source = self.repository.get_by_uuid_for_owner(project_uuid, owner_user_id)
        if source is None:
            raise ProjectNotFoundError("Proyecto no encontrado.")

        if custom_name is not None:
            next_name = custom_name.strip()
            if not next_name:
                raise ValueError("El nombre del proyecto duplicado no puede estar vacío.")
            if self.repository.get_by_name_for_owner(next_name, owner_user_id) is not None:
                raise ProjectNameConflictError(
                    f"Ya tienes un proyecto registrado con el nombre '{next_name}'."
                )
        else:
            next_name = _truncate_copy_name(source.nombre, " (Copia)")
            counter = 2
            while self.repository.get_by_name_for_owner(next_name, owner_user_id) is not None:
                next_name = _truncate_copy_name(source.nombre, f" (Copia {counter})")
                counter += 1

        copied_design = (
            copy.deepcopy(source.design_payload)
            if isinstance(source.design_payload, dict) and source.design_payload
            else build_design_payload_from_legacy_fields(
                {
                    "sitio_a_nombre": source.sitio_a_nombre,
                    "lat_a": source.lat_a,
                    "lon_a": source.lon_a,
                    "altura_a": source.altura_a,
                    "sitio_b_nombre": source.sitio_b_nombre,
                    "lat_b": source.lat_b,
                    "lon_b": source.lon_b,
                    "altura_b": source.altura_b,
                    "capacidad_mbps": source.capacidad_mbps,
                    "frecuencia_ghz": source.frecuencia_ghz,
                    "potencia_tx_dbm": source.potencia_tx_dbm,
                    "ancho_canal_mhz": source.ancho_canal_mhz,
                    "factor_k": source.factor_k,
                    "perdidas_adicionales_db": source.perdidas_adicionales_db,
                    "radio_id": source.radio_id,
                    "antenna_id": source.antenna_id,
                }
            )
        )
        summary = summarize_project_design(copied_design)
        db_payload = {
            "nombre": next_name,
            "descripcion": source.descripcion,
            "schema_version": source.schema_version or "2.1",
            "organization_id": source.organization_id,
            "design_payload": copied_design,
            **_summary_to_columns(summary),
        }
        return self.repository.create_for_owner(owner_user_id, db_payload)

    def delete_project(self, project_uuid: str, owner_user_id: int) -> None:
        """Elimina un proyecto propio verificando ownership estricto."""
        deleted = self.repository.delete_for_owner(project_uuid, owner_user_id)
        if not deleted:
            raise ProjectNotFoundError("Proyecto no encontrado.")
