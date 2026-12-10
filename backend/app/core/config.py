"""Configuración central del sistema (Capa Core).

Utiliza Pydantic Settings para cargar variables de entorno y proveer
valores por defecto robustos y fuertemente tipados.
"""

import json
from pathlib import Path
from typing import List, Optional
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent.parent


class Settings(BaseSettings):
    """Ajustes de configuración para el backend de FastAPI."""

    # Identificación y Versión
    PROJECT_NAME: str = "Simulador de Radioenlaces PTP API"
    VERSION: str = "2.0.0"
    API_V1_STR: str = "/api/v1"

    # Base de Datos (MySQL para producción y desarrollo en Laragon - esquema aislado ans_radio)
    DATABASE_URL: str = "mysql+pymysql://root:Dios2024@localhost:3306/ans_radio"

    # Orígenes permitidos para CORS (Frontend en React / Vite y Portal Suite ANS)
    CORS_ORIGINS: List[str] = [
        "http://localhost:5173",
        "http://localhost:3100",
        "http://localhost:3000",
        "http://localhost:8080",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:3100",
        "http://127.0.0.1:8080",
    ]

    # Suite ANS — SSO Central (ans-core) y Cache RBAC
    ANS_CORE_API_URL: str = "http://localhost:4100/api/core"
    ANS_PORTAL_URL: str = "http://localhost:3100"
    REDIS_URL: str = ""
    JWT_ISSUER: str = "ans-core"

    # Autenticación Híbrida Corporativa (JWT + Google Workspace OIDC + Directorio ANS)
    JWT_SECRET_KEY: str = "anslinks-v2-corporate-jwt-secret-key-ans-2026"
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 1440  # 24 horas
    GOOGLE_CLIENT_ID: Optional[str] = None
    GOOGLE_CLIENT_SECRET: Optional[str] = None
    GOOGLE_REDIRECT_URI: str = "http://localhost:8000/api/v1/auth/google/callback"
    FRONTEND_URL: str = "http://localhost:5173"
    ALLOWED_EMAIL_DOMAINS: str = "anscomunicaciones.com.co,ansenergia.com.co"
    GOOGLE_DIRECTORY_API_URL: str = (
        "https://api.grupoans.com.co/api/google-directory/users/NmLj2RhDdnrXyybg"
    )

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

    # Pool de Conexiones para Base de Datos en Producción (MySQL)
    DB_POOL_SIZE: int = 5
    DB_MAX_OVERFLOW: int = 10
    DB_POOL_RECYCLE: int = 1800
    DB_POOL_PRE_PING: bool = True

    # Configuración de carga desde archivo .env
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    def get_database_url(self) -> str:
        """Devuelve la URL de conexión activa normalizando esquemas MySQL."""
        url = self.DATABASE_URL
        if url.startswith("mysql://"):
            return "mysql+pymysql://" + url[len("mysql://") :]
        return url

    def get_allowed_domains(self) -> List[str]:
        """Parsea ALLOWED_EMAIL_DOMAINS soportando formato coma-separado o arreglo JSON."""
        raw = (self.ALLOWED_EMAIL_DOMAINS or "").strip()
        if not raw:
            return ["anscomunicaciones.com.co", "ansenergia.com.co"]
        if raw.startswith("["):
            try:
                parsed = json.loads(raw)
                if isinstance(parsed, list):
                    return [
                        str(d).strip().lstrip("@").lower()
                        for d in parsed
                        if str(d).strip()
                    ]
            except Exception:
                pass
        return [
            d.strip().lstrip("@").lower()
            for d in raw.split(",")
            if d.strip()
        ]


settings = Settings()
