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
        if "users" in inspector.get_table_names():
            columns = [c["name"] for c in inspector.get_columns("users")]
            if "telefono" not in columns:
                with engine.connect() as conn:
                    conn.execute(text("ALTER TABLE users ADD COLUMN telefono VARCHAR(50) NULL;"))
                    conn.commit()
    except Exception:
        pass
