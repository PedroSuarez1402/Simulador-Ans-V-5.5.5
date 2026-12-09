"""Gestión de conexión y sesiones de base de datos MySQL con SQLModel / SQLAlchemy.

Configurado exclusivamente para MySQL (Laragon / Entorno de Producción) con:
- Normalización automática de dialectos (mysql:// -> mysql+pymysql://).
- Pool de conexiones configurable de alto rendimiento (pool_size, max_overflow, pool_recycle, pool_pre_ping).
"""

import logging
from typing import Any, Dict, Generator, Tuple
from sqlmodel import Session, SQLModel, create_engine
from app.core.config import settings

logger = logging.getLogger(__name__)


def get_engine_args() -> Tuple[str, Dict[str, Any]]:
    """Calcula la URL y los argumentos de conexión optimizados para MySQL."""
    db_url = settings.get_database_url()

    # Normalizar esquemas MySQL genéricos para usar pymysql si no se especifica driver
    if db_url.startswith("mysql://"):
        db_url = "mysql+pymysql://" + db_url[len("mysql://") :]

    engine_kwargs: Dict[str, Any] = {
        "echo": False,
        "pool_size": settings.DB_POOL_SIZE,
        "max_overflow": settings.DB_MAX_OVERFLOW,
        "pool_recycle": settings.DB_POOL_RECYCLE,
        "pool_pre_ping": settings.DB_POOL_PRE_PING,
    }

    return db_url, engine_kwargs


active_url, engine_kwargs = get_engine_args()
engine = create_engine(active_url, **engine_kwargs)


def get_session() -> Generator[Session, None, None]:
    """Generador de sesión de base de datos para inyección de dependencias en FastAPI."""
    with Session(engine) as session:
        yield session


def init_db() -> None:
    """Inicializa tablas registradas y verifica columnas/índices defensivos si faltan migraciones."""
    SQLModel.metadata.create_all(engine)
    try:
        from sqlalchemy import inspect, text

        inspector = inspect(engine)
        table_names = set(inspector.get_table_names())
        if "users" in table_names:
            columns = {c["name"] for c in inspector.get_columns("users")}
            user_indexes = {idx["name"] for idx in inspector.get_indexes("users")}
            with engine.connect() as conn:
                if "telefono" not in columns:
                    conn.execute(text("ALTER TABLE users ADD COLUMN telefono VARCHAR(50) NULL;"))
                if "core_user_id" not in columns:
                    conn.execute(text("ALTER TABLE users ADD COLUMN core_user_id VARCHAR(128) NULL;"))
                if "ix_users_core_user_id" not in user_indexes:
                    conn.execute(text("CREATE UNIQUE INDEX ix_users_core_user_id ON users (core_user_id);"))
                conn.commit()
        if "projects" in table_names:
            proj_columns = {c["name"] for c in inspector.get_columns("projects")}
            with engine.connect() as conn:
                if "user_id" not in proj_columns:
                    conn.execute(text("ALTER TABLE projects ADD COLUMN user_id INT NULL;"))
                    if engine.dialect.name in ("mysql", "mariadb"):
                        conn.execute(
                            text("CREATE INDEX ix_projects_user_id ON projects (user_id);")
                        )
                        conn.execute(
                            text(
                                "ALTER TABLE projects ADD CONSTRAINT fk_projects_user_id_users "
                                "FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL;"
                            )
                        )
                if "uuid" not in proj_columns:
                    conn.execute(text("ALTER TABLE projects ADD COLUMN uuid VARCHAR(36) NULL;"))
                if "organization_id" not in proj_columns:
                    conn.execute(text("ALTER TABLE projects ADD COLUMN organization_id VARCHAR(64) NULL;"))
                if "topology_mode" not in proj_columns:
                    conn.execute(text("ALTER TABLE projects ADD COLUMN topology_mode VARCHAR(20) NOT NULL DEFAULT 'PTP';"))
                if "site_count" not in proj_columns:
                    conn.execute(text("ALTER TABLE projects ADD COLUMN site_count INT NOT NULL DEFAULT 2;"))
                if "link_count" not in proj_columns:
                    conn.execute(text("ALTER TABLE projects ADD COLUMN link_count INT NOT NULL DEFAULT 1;"))
                if "distancia_total_km" not in proj_columns:
                    conn.execute(text("ALTER TABLE projects ADD COLUMN distancia_total_km FLOAT NULL;"))
                if "schema_version" not in proj_columns:
                    conn.execute(text("ALTER TABLE projects ADD COLUMN schema_version VARCHAR(16) NOT NULL DEFAULT '2.1';"))
                if "version" not in proj_columns:
                    conn.execute(text("ALTER TABLE projects ADD COLUMN version INT NOT NULL DEFAULT 1;"))
                if "design_payload" not in proj_columns:
                    conn.execute(text("ALTER TABLE projects ADD COLUMN design_payload JSON NULL;"))
                conn.commit()
            if engine.dialect.name in ("mysql", "mariadb"):
                proj_indexes = {idx["name"]: idx for idx in inspector.get_indexes("projects")}
                proj_uniques = {
                    uc.get("name") for uc in inspector.get_unique_constraints("projects")
                }
                with engine.connect() as conn:
                    name_idx = proj_indexes.get("ix_projects_nombre")
                    if name_idx and name_idx.get("unique"):
                        conn.execute(text("ALTER TABLE projects DROP INDEX ix_projects_nombre;"))
                        conn.execute(text("CREATE INDEX ix_projects_nombre ON projects (nombre);"))
                    if (
                        "uq_projects_user_nombre" not in proj_uniques
                        and "uq_projects_user_nombre" not in proj_indexes
                    ):
                        conn.execute(
                            text(
                                "ALTER TABLE projects ADD CONSTRAINT uq_projects_user_nombre "
                                "UNIQUE (user_id, nombre);"
                            )
                        )
                    conn.commit()
    except Exception as exc:
        logger.warning("Verificación defensiva de esquema en init_db omitida: %s", exc)
