"""Configuración central del sistema (Capa Core).

Utiliza Pydantic Settings para cargar variables de entorno y proveer
valores por defecto robustos y fuertemente tipados.
"""

from typing import List, Optional
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Ajustes de configuración para el backend de FastAPI."""

    # Identificación y Versión
    PROJECT_NAME: str = "Simulador de Radioenlaces PTP API"
    VERSION: str = "1.0.0"
    API_V1_STR: str = "/api/v1"

    # Base de Datos (SQLite local por defecto, configurable a PostgreSQL en producción)
    # Ejemplo local: "sqlite:///./saf_link_planner.db"
    # Ejemplo PostgreSQL: "postgresql+psycopg2://usuario:password@localhost:5432/saf_link_planner"
    DATABASE_URL: str = "sqlite:///./saf_link_planner.db"

    # Orígenes permitidos para CORS (Frontend en React / Vite / Vue)
    CORS_ORIGINS: List[str] = [
        "http://localhost:3000",
        "http://localhost:5173",
        "http://127.0.0.1:3000",
        "http://127.0.0.1:5173",
        "*",
    ]

    # Servicios Geoespaciales y APIs externas
    OPEN_METEO_ELEVATION_URL: str = "https://api.open-meteo.com/v1/elevation"
    EE_PROJECT: str = "proyecto-radio-enlace"
    GOOGLE_MAPS_API_KEY: Optional[str] = None

    # Configuración de memoria y cachés LRU con TTL (Dosel vegetal y Edificaciones)
    CANOPY_CACHE_MAX_SIZE: int = 500
    CANOPY_CACHE_TTL_SECONDS: int = 86400  # 24 horas
    BUILDINGS_CACHE_MAX_SIZE: int = 500
    BUILDINGS_CACHE_TTL_SECONDS: int = 86400  # 24 horas

    # Control de concurrencia y límites de recursos pesados
    MAX_CONCURRENT_REPORT_JOBS: int = 3
    MAX_DATASHEET_UPLOAD_SIZE_MB: int = 25
    MAX_DATASHEET_PDF_PAGES: int = 20

    # Pool de Conexiones para Base de Datos en Producción (MySQL / PostgreSQL)
    DB_POOL_SIZE: int = 5
    DB_MAX_OVERFLOW: int = 10
    DB_POOL_RECYCLE: int = 1800
    DB_POOL_PRE_PING: bool = True

    # Configuración de carga desde archivo .env
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    def get_database_url(self) -> str:
        """Devuelve la URL de conexión activa normalizando rutas relativas de SQLite."""
        url = self.DATABASE_URL
        if url.startswith("sqlite:///./") or url.startswith("sqlite:///"):
            from pathlib import Path
            backend_dir = Path(__file__).resolve().parent.parent.parent
            prefix = "sqlite:///./" if url.startswith("sqlite:///./") else "sqlite:///"
            rel_file = url[len(prefix):]
            if not Path(rel_file).is_absolute():
                abs_path = (backend_dir / rel_file).resolve().as_posix()
                return f"sqlite:///{abs_path}"
        return url


settings = Settings()
