"""add_core_user_id_to_users

Revision ID: a1c4e9f20b71
Revises: f3a9d1c28b14
Create Date: 2026-12-09 15:20:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "a1c4e9f20b71"
down_revision: Union[str, Sequence[str], None] = "f3a9d1c28b14"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Agrega `core_user_id` único e indexado a `users` de forma idempotente."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "users" not in inspector.get_table_names():
        return

    columns = {col["name"] for col in inspector.get_columns("users")}
    if "core_user_id" not in columns:
        op.add_column(
            "users",
            sa.Column("core_user_id", sa.String(length=128), nullable=True),
        )

    indexes = {idx["name"] for idx in inspector.get_indexes("users")}
    uniques = {uc.get("name") for uc in inspector.get_unique_constraints("users")}
    if "ix_users_core_user_id" not in indexes and "ix_users_core_user_id" not in uniques:
        op.create_index(
            "ix_users_core_user_id",
            "users",
            ["core_user_id"],
            unique=True,
        )


def downgrade() -> None:
    """Elimina el índice y la columna `core_user_id` de `users` si existen."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "users" not in inspector.get_table_names():
        return

    indexes = {idx["name"] for idx in inspector.get_indexes("users")}
    if "ix_users_core_user_id" in indexes:
        op.drop_index("ix_users_core_user_id", table_name="users")

    columns = {col["name"] for col in inspector.get_columns("users")}
    if "core_user_id" in columns:
        op.drop_column("users", "core_user_id")
