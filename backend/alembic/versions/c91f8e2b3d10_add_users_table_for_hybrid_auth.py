"""add_users_table_for_hybrid_auth

Revision ID: c91f8e2b3d10
Revises: a466e4d844c1
Create Date: 2026-10-28 11:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c91f8e2b3d10'
down_revision: Union[str, Sequence[str], None] = 'a466e4d844c1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Crea la tabla users para autenticación híbrida (Google Workspace OIDC + Contraseña)."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if 'users' not in inspector.get_table_names():
        op.create_table(
            'users',
            sa.Column('id', sa.Integer(), nullable=False, autoincrement=True),
            sa.Column('email', sa.String(length=191), nullable=False),
            sa.Column('nombre', sa.String(length=200), nullable=False),
            sa.Column('foto_url', sa.String(length=512), nullable=True),
            sa.Column('cargo', sa.String(length=150), nullable=True),
            sa.Column('is_active', sa.Boolean(), nullable=False, server_default=sa.text('1')),
            sa.Column('google_sub', sa.String(length=128), nullable=True),
            sa.Column('password_hash', sa.String(length=255), nullable=True),
            sa.Column('ultimo_acceso', sa.DateTime(), nullable=True),
            sa.Column('created_at', sa.DateTime(), nullable=False),
            sa.Column('updated_at', sa.DateTime(), nullable=False),
            sa.PrimaryKeyConstraint('id'),
        )
        op.create_index(op.f('ix_users_email'), 'users', ['email'], unique=True)
        op.create_index(op.f('ix_users_google_sub'), 'users', ['google_sub'], unique=True)


def downgrade() -> None:
    """Elimina la tabla users."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if 'users' in inspector.get_table_names():
        op.drop_index(op.f('ix_users_google_sub'), table_name='users')
        op.drop_index(op.f('ix_users_email'), table_name='users')
        op.drop_table('users')
