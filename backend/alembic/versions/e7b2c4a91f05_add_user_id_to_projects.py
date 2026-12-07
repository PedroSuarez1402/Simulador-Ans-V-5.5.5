"""add_user_id_to_projects

Revision ID: e7b2c4a91f05
Revises: c91f8e2b3d10
Create Date: 2026-12-07 12:35:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "e7b2c4a91f05"
down_revision: Union[str, Sequence[str], None] = "c91f8e2b3d10"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Agrega user_id a projects con índice y FK hacia users.id de forma idempotente."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "projects" not in inspector.get_table_names():
        return

    columns = {col["name"] for col in inspector.get_columns("projects")}
    if "user_id" not in columns:
        op.add_column("projects", sa.Column("user_id", sa.Integer(), nullable=True))

    indexes = {idx["name"] for idx in inspector.get_indexes("projects")}
    if op.f("ix_projects_user_id") not in indexes:
        op.create_index(op.f("ix_projects_user_id"), "projects", ["user_id"], unique=False)

    fks = {fk.get("name") for fk in inspector.get_foreign_keys("projects")}
    if "fk_projects_user_id_users" not in fks:
        op.create_foreign_key(
            "fk_projects_user_id_users",
            "projects",
            "users",
            ["user_id"],
            ["id"],
            ondelete="SET NULL",
        )


def downgrade() -> None:
    """Elimina la relación user_id de projects si existe."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "projects" not in inspector.get_table_names():
        return

    fks = {fk.get("name") for fk in inspector.get_foreign_keys("projects")}
    if "fk_projects_user_id_users" in fks:
        op.drop_constraint("fk_projects_user_id_users", "projects", type_="foreignkey")

    indexes = {idx["name"] for idx in inspector.get_indexes("projects")}
    if op.f("ix_projects_user_id") in indexes:
        op.drop_index(op.f("ix_projects_user_id"), table_name="projects")

    columns = {col["name"] for col in inspector.get_columns("projects")}
    if "user_id" in columns:
        op.drop_column("projects", "user_id")
