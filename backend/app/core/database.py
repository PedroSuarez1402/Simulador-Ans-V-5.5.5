"""Gestión de conexión y sesiones de base de datos MySQL con SQLModel / SQLAlchemy.

Configurado exclusivamente para MySQL (Laragon / Entorno de Producción) con:
- Normalización automática de dialectos (mysql:// -> mysql+pymysql://).
- Pool de conexiones configurable de alto rendimiento (pool_size, max_overflow, pool_recycle, pool_pre_ping).
"""

from typing import Any, Dict, Generator, Tuple
from sqlmodel import Session, SQLModel, create_engine
from app.core.config import settings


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
    """Generador de sesión de base de datos para inyección de dependencias en FastAPI.

    Yields:
        Session: Sesión transaccional activa de SQLModel.
    """
    with Session(engine) as session:
        yield session


def init_db() -> None:
    # Inicializa las tablas registradas y asegura columnas requeridas.
    SQLModel.metadata.create_all(engine)
    try:
        from sqlalchemy import inspect, text

        inspector = inspect(engine)
        table_names = set(inspector.get_table_names())
        if "users" in table_names:
            columns = [c["name"] for c in inspector.get_columns("users")]
            if "telefono" not in columns:
                with engine.connect() as conn:
                    conn.execute(text("ALTER TABLE users ADD COLUMN telefono VARCHAR(50) NULL;"))
                    conn.commit()
        if "projects" in table_names:
            proj_columns = [c["name"] for c in inspector.get_columns("projects")]
            if "user_id" not in proj_columns:
                with engine.connect() as conn:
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
    except Exception:
        pass
