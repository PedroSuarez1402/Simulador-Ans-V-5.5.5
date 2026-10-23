"""Gestión de conexión y sesiones de base de datos con SQLModel / SQLAlchemy.

Soporta SQLite (desarrollo/pruebas) y MySQL/PostgreSQL (producción) con:
- Normalización automática de dialectos (mysql:// -> mysql+pymysql://).
- Pool de conexiones configurable (pool_size, max_overflow, pool_recycle, pool_pre_ping).
- Argumentos de concurrencia seguros para SQLite (check_same_thread=False).
"""

from typing import Any, Dict, Generator, Tuple
from sqlmodel import Session, SQLModel, create_engine
from app.core.config import settings


def get_engine_args() -> Tuple[str, Dict[str, Any]]:
    """Calcula la URL y los argumentos de conexión apropiados para el dialecto configurado."""
    db_url = settings.get_database_url()

    # Normalizar esquemas MySQL genéricos para usar pymysql si no se especifica driver
    if db_url.startswith("mysql://"):
        db_url = "mysql+pymysql://" + db_url[len("mysql://") :]

    engine_kwargs: Dict[str, Any] = {
        "echo": False,
    }

    if db_url.startswith("sqlite"):
        engine_kwargs["connect_args"] = {"check_same_thread": False}
    else:
        # Configuración de pool para producción (MySQL / PostgreSQL)
        engine_kwargs["pool_size"] = settings.DB_POOL_SIZE
        engine_kwargs["max_overflow"] = settings.DB_MAX_OVERFLOW
        engine_kwargs["pool_recycle"] = settings.DB_POOL_RECYCLE
        engine_kwargs["pool_pre_ping"] = settings.DB_POOL_PRE_PING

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
    """Crea todas las tablas registradas en el metadata de SQLModel.

    Útil para inicialización rápida en entornos de desarrollo o pruebas.
    En producción se recomienda el uso de migraciones con Alembic.
    """
    SQLModel.metadata.create_all(engine)
