"""initial_schema_radios_antennas_projects

Revision ID: d3e3f70d4f87
Revises: 
Create Date: 2026-10-15 12:15:43.046820

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel


# revision identifiers, used by Alembic.
revision: str = 'd3e3f70d4f87'
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    bind = op.get_bind()
    existing_tables = set(sa.inspect(bind).get_table_names())

    if 'antennas' not in existing_tables:
        op.create_table('antennas',
        sa.Column('fabricante', sqlmodel.sql.sqltypes.AutoString(length=100), nullable=False),
        sa.Column('modelo', sqlmodel.sql.sqltypes.AutoString(length=100), nullable=False),
        sa.Column('ganancia_dbi', sa.Float(), nullable=False),
        sa.Column('ganancia_low_dbi', sa.Float(), nullable=True),
        sa.Column('ganancia_mid_dbi', sa.Float(), nullable=True),
        sa.Column('ganancia_high_dbi', sa.Float(), nullable=True),
        sa.Column('beamwidth_deg', sa.Float(), nullable=True),
        sa.Column('diametro_m', sa.Float(), nullable=True),
        sa.Column('frec_min_ghz', sa.Float(), nullable=True),
        sa.Column('frec_max_ghz', sa.Float(), nullable=True),
        sa.Column('polarizacion', sqlmodel.sql.sqltypes.AutoString(length=100), nullable=True),
        sa.Column('relacion_frente_espalda_db', sa.Float(), nullable=True),
        sa.Column('aislamiento_puertos_db', sa.Float(), nullable=True),
        sa.Column('vswr', sqlmodel.sql.sqltypes.AutoString(length=50), nullable=True),
        sa.Column('tipo_conector', sqlmodel.sql.sqltypes.AutoString(length=100), nullable=True),
        sa.Column('blindaje_radomo', sqlmodel.sql.sqltypes.AutoString(length=100), nullable=True),
        sa.Column('peso_kg', sa.Float(), nullable=True),
        sa.Column('viento_operacional_kmh', sa.Float(), nullable=True),
        sa.Column('viento_supervivencia_kmh', sa.Float(), nullable=True),
        sa.Column('archivo_origen', sqlmodel.sql.sqltypes.AutoString(length=255), nullable=True),
        sa.Column('notas', sa.Text(), nullable=True),
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('created_at', sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
        sa.Column('updated_at', sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
        sa.PrimaryKeyConstraint('id')
        )
        op.create_index(op.f('ix_antennas_fabricante'), 'antennas', ['fabricante'], unique=False)
        op.create_index(op.f('ix_antennas_ganancia_dbi'), 'antennas', ['ganancia_dbi'], unique=False)
        op.create_index(op.f('ix_antennas_modelo'), 'antennas', ['modelo'], unique=True)

    if 'radios' not in existing_tables:
        op.create_table('radios',
        sa.Column('fabricante', sqlmodel.sql.sqltypes.AutoString(length=100), nullable=False),
        sa.Column('modelo', sqlmodel.sql.sqltypes.AutoString(length=100), nullable=False),
        sa.Column('frec_min_ghz', sa.Float(), nullable=True),
        sa.Column('frec_max_ghz', sa.Float(), nullable=True),
        sa.Column('tx_power_dbm', sa.Float(), nullable=True),
        sa.Column('ganancia_integrada_dbi', sa.Float(), nullable=True),
        sa.Column('throughput_gbps', sa.Float(), nullable=True),
        sa.Column('anchos_banda_mhz', sa.JSON().with_variant(sa.Text(), 'mysql', 'mariadb'), nullable=True),
        sa.Column('mimo', sqlmodel.sql.sqltypes.AutoString(length=50), nullable=True),
        sa.Column('modulacion', sqlmodel.sql.sqltypes.AutoString(length=100), nullable=True),
        sa.Column('sensibilidad_rx_dbm', sa.JSON().with_variant(sa.Text(), 'mysql', 'mariadb'), nullable=True),
        sa.Column('archivo_origen', sqlmodel.sql.sqltypes.AutoString(length=255), nullable=True),
        sa.Column('notas', sa.Text(), nullable=True),
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('created_at', sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
        sa.Column('updated_at', sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
        sa.PrimaryKeyConstraint('id')
        )
        op.create_index(op.f('ix_radios_fabricante'), 'radios', ['fabricante'], unique=False)
        op.create_index(op.f('ix_radios_modelo'), 'radios', ['modelo'], unique=True)

    if 'projects' not in existing_tables:
        op.create_table('projects',
        sa.Column('nombre', sqlmodel.sql.sqltypes.AutoString(length=150), nullable=False),
        sa.Column('descripcion', sa.Text(), nullable=True),
        sa.Column('sitio_a_nombre', sqlmodel.sql.sqltypes.AutoString(length=100), nullable=False),
        sa.Column('lat_a', sa.Float(), nullable=False),
        sa.Column('lon_a', sa.Float(), nullable=False),
        sa.Column('altura_a', sa.Float(), nullable=False),
        sa.Column('sitio_b_nombre', sqlmodel.sql.sqltypes.AutoString(length=100), nullable=False),
        sa.Column('lat_b', sa.Float(), nullable=False),
        sa.Column('lon_b', sa.Float(), nullable=False),
        sa.Column('altura_b', sa.Float(), nullable=False),
        sa.Column('capacidad_mbps', sa.Float(), nullable=False),
        sa.Column('frecuencia_ghz', sa.Float(), nullable=True),
        sa.Column('potencia_tx_dbm', sa.Float(), nullable=True),
        sa.Column('ancho_canal_mhz', sa.Integer(), nullable=True),
        sa.Column('factor_k', sa.Float(), nullable=True),
        sa.Column('perdidas_adicionales_db', sa.Float(), nullable=True),
        sa.Column('radio_id', sa.Integer(), nullable=True),
        sa.Column('antenna_id', sa.Integer(), nullable=True),
        sa.Column('distancia_km', sa.Float(), nullable=True),
        sa.Column('azimut_ab_deg', sa.Float(), nullable=True),
        sa.Column('azimut_ba_deg', sa.Float(), nullable=True),
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('created_at', sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
        sa.Column('updated_at', sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
        sa.ForeignKeyConstraint(['antenna_id'], ['antennas.id'], ),
        sa.ForeignKeyConstraint(['radio_id'], ['radios.id'], ),
        sa.PrimaryKeyConstraint('id')
        )
        op.create_index(op.f('ix_projects_nombre'), 'projects', ['nombre'], unique=True)
    # ### end Alembic commands ###


def downgrade() -> None:
    """Downgrade schema."""
    # ### commands auto generated by Alembic - please adjust! ###
    op.drop_index(op.f('ix_projects_nombre'), table_name='projects')
    op.drop_table('projects')
    op.drop_index(op.f('ix_radios_modelo'), table_name='radios')
    op.drop_index(op.f('ix_radios_fabricante'), table_name='radios')
    op.drop_table('radios')
    op.drop_index(op.f('ix_antennas_modelo'), table_name='antennas')
    op.drop_index(op.f('ix_antennas_ganancia_dbi'), table_name='antennas')
    op.drop_index(op.f('ix_antennas_fabricante'), table_name='antennas')
    op.drop_table('antennas')
    # ### end Alembic commands ###
