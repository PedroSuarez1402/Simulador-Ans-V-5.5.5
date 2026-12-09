"""scope_project_unique_name_by_user

Revision ID: f3a9d1c28b14
Revises: e7b2c4a91f05
Create Date: 2026-12-09 11:20:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "f3a9d1c28b14"
down_revision: Union[str, Sequence[str], None] = "e7b2c4a91f05"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Reemplaza la unicidad global de `projects.nombre` por unicidad compuesta `(user_id, nombre)`."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "projects" not in inspector.get_table_names():
        return

    indexes = {idx["name"]: idx for idx in inspector.get_indexes("projects")}
    global_name_idx = indexes.get("ix_projects_nombre")
    if global_name_idx and global_name_idx.get("unique"):
        op.drop_index("ix_projects_nombre", table_name="projects")
        op.create_index("ix_projects_nombre", "projects", ["nombre"], unique=False)
    elif "ix_projects_nombre" not in indexes:
        op.create_index("ix_projects_nombre", "projects", ["nombre"], unique=False)

    uniques = {uc.get("name") for uc in inspector.get_unique_constraints("projects")}
    indexes = {idx["name"] for idx in inspector.get_indexes("projects")}
    if "uq_projects_user_nombre" not in uniques and "uq_projects_user_nombre" not in indexes:
        op.create_unique_constraint(
            "uq_projects_user_nombre",
            "projects",
            ["user_id", "nombre"],
        )


def downgrade() -> None:
    """Revierte la unicidad compuesta `(user_id, nombre)` a índice único global de nombre."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "projects" not in inspector.get_table_names():
        return

    uniques = {uc.get("name") for uc in inspector.get_unique_constraints("projects")}
    indexes = {idx["name"]: idx for idx in inspector.get_indexes("projects")}
    if "uq_projects_user_nombre" in uniques:
        op.drop_constraint("uq_projects_user_nombre", "projects", type_="unique")
    elif "uq_projects_user_nombre" in indexes:
        op.drop_index("uq_projects_user_nombre", table_name="projects")

    global_name_idx = indexes.get("ix_projects_nombre")
    if global_name_idx and not global_name_idx.get("unique"):
        op.drop_index("ix_projects_nombre", table_name="projects")
        op.create_index("ix_projects_nombre", "projects", ["nombre"], unique=True)
