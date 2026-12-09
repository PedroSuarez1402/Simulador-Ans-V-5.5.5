"""evolve_projects_hybrid_cloud_first

Revision ID: b8d2f4e19c30
Revises: a1c4e9f20b71
Create Date: 2026-12-09 15:30:00.000000

"""
import json
from typing import Sequence, Union
from uuid import uuid4

from alembic import op
import sqlalchemy as sa

from app.domain.project_design import (
    build_design_payload_from_legacy_fields,
    summarize_project_design,
)


# revision identifiers, used by Alembic.
revision: str = "b8d2f4e19c30"
down_revision: Union[str, Sequence[str], None] = "a1c4e9f20b71"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Evoluciona `projects` al modelo híbrido Cloud-First sin pérdida de datos previos."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "projects" not in inspector.get_table_names():
        return

    columns = {col["name"]: col for col in inspector.get_columns("projects")}

    add_specs = [
        ("uuid", sa.Column("uuid", sa.String(length=36), nullable=True)),
        ("organization_id", sa.Column("organization_id", sa.String(length=64), nullable=True)),
        ("topology_mode", sa.Column("topology_mode", sa.String(length=20), nullable=True)),
        ("site_count", sa.Column("site_count", sa.Integer(), nullable=True)),
        ("link_count", sa.Column("link_count", sa.Integer(), nullable=True)),
        ("distancia_total_km", sa.Column("distancia_total_km", sa.Float(), nullable=True)),
        ("schema_version", sa.Column("schema_version", sa.String(length=16), nullable=True)),
        ("version", sa.Column("version", sa.Integer(), nullable=True)),
        ("design_payload", sa.Column("design_payload", sa.JSON(), nullable=True)),
    ]
    for col_name, col_def in add_specs:
        if col_name not in columns:
            op.add_column("projects", col_def)

    for nullable_coord in ("lat_a", "lon_a", "lat_b", "lon_b"):
        if nullable_coord in columns and not columns[nullable_coord].get("nullable", True):
            op.alter_column(
                "projects",
                nullable_coord,
                existing_type=sa.Float(),
                nullable=True,
            )

    rows = bind.execute(
        sa.text(
            "SELECT id, uuid, sitio_a_nombre, lat_a, lon_a, altura_a, "
            "sitio_b_nombre, lat_b, lon_b, altura_b, capacidad_mbps, frecuencia_ghz, "
            "potencia_tx_dbm, ancho_canal_mhz, factor_k, perdidas_adicionales_db, "
            "radio_id, antenna_id, distancia_km, topology_mode, site_count, link_count, "
            "distancia_total_km, schema_version, version, design_payload "
            "FROM projects"
        )
    ).mappings().all()

    for row in rows:
        row_uuid = row["uuid"] or str(uuid4())
        raw_payload = row["design_payload"]
        if isinstance(raw_payload, str):
            try:
                raw_payload = json.loads(raw_payload)
            except ValueError:
                raw_payload = None
        if not isinstance(raw_payload, dict) or not raw_payload:
            raw_payload = build_design_payload_from_legacy_fields(dict(row))

        summary = summarize_project_design(raw_payload)
        bind.execute(
            sa.text(
                "UPDATE projects SET "
                "uuid = :uuid, "
                "topology_mode = :topology_mode, "
                "site_count = :site_count, "
                "link_count = :link_count, "
                "distancia_total_km = :distancia_total_km, "
                "schema_version = :schema_version, "
                "version = :version, "
                "design_payload = :design_payload "
                "WHERE id = :id"
            ),
            {
                "id": row["id"],
                "uuid": row_uuid,
                "topology_mode": row["topology_mode"] or summary.topology_mode,
                "site_count": row["site_count"] if row["site_count"] is not None else summary.site_count,
                "link_count": row["link_count"] if row["link_count"] is not None else summary.link_count,
                "distancia_total_km": (
                    row["distancia_total_km"]
                    if row["distancia_total_km"] is not None
                    else (summary.distancia_total_km if summary.distancia_total_km is not None else row["distancia_km"])
                ),
                "schema_version": row["schema_version"] or "2.1",
                "version": row["version"] if row["version"] is not None else 1,
                "design_payload": json.dumps(raw_payload, ensure_ascii=False),
            },
        )

    not_null_specs = [
        ("uuid", sa.String(length=36)),
        ("topology_mode", sa.String(length=20)),
        ("site_count", sa.Integer()),
        ("link_count", sa.Integer()),
        ("schema_version", sa.String(length=16)),
        ("version", sa.Integer()),
        ("design_payload", sa.JSON()),
    ]
    for col_name, col_type in not_null_specs:
        op.alter_column(
            "projects",
            col_name,
            existing_type=col_type,
            nullable=False,
        )

    indexes = {idx["name"] for idx in inspector.get_indexes("projects")}
    uniques = {uc.get("name") for uc in inspector.get_unique_constraints("projects")}
    if "ix_projects_uuid" not in indexes and "ix_projects_uuid" not in uniques:
        op.create_index("ix_projects_uuid", "projects", ["uuid"], unique=True)
    if "ix_projects_organization_id" not in indexes:
        op.create_index("ix_projects_organization_id", "projects", ["organization_id"], unique=False)
    if "ix_projects_topology_mode" not in indexes:
        op.create_index("ix_projects_topology_mode", "projects", ["topology_mode"], unique=False)
    if "ix_projects_user_updated" not in indexes:
        op.create_index("ix_projects_user_updated", "projects", ["user_id", "updated_at"], unique=False)


def downgrade() -> None:
    """Revierte columnas e índices del modelo híbrido en `projects` si existen."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "projects" not in inspector.get_table_names():
        return

    indexes = {idx["name"] for idx in inspector.get_indexes("projects")}
    for idx_name in (
        "ix_projects_user_updated",
        "ix_projects_topology_mode",
        "ix_projects_organization_id",
        "ix_projects_uuid",
    ):
        if idx_name in indexes:
            op.drop_index(idx_name, table_name="projects")

    columns = {col["name"] for col in inspector.get_columns("projects")}
    for col_name in (
        "design_payload",
        "version",
        "schema_version",
        "distancia_total_km",
        "link_count",
        "site_count",
        "topology_mode",
        "organization_id",
        "uuid",
    ):
        if col_name in columns:
            op.drop_column("projects", col_name)
