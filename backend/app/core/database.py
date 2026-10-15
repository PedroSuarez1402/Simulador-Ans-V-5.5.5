"""Gestión de conexión y sesiones de base de datos con SQLModel.

Configura el motor SQLAlchemy/SQLModel y provee el generador de sesiones
para inyección de dependencias en FastAPI.
"""

from typing import Generator
from sqlmodel import Session, SQLModel, create_engine
from app.core.config import settings

# Configuración específica para motores SQLite vs PostgreSQL/MySQL
connect_args = {}
if settings.get_database_url().startswith("sqlite"):
    connect_args["check_same_thread"] = False

# Creación del motor principal de SQLModel
engine = create_engine(
    settings.get_database_url(),
    echo=False,
    connect_args=connect_args,
)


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
