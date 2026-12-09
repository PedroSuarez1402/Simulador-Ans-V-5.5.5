"""Punto de entrada principal de la aplicación FastAPI (Backend).

Configura la instancia de FastAPI, inicialización de tablas SQLModel,
políticas CORS para integración con Frontend (React/Vue) y endpoints base de salud.
"""

from contextlib import asynccontextmanager
from typing import Any, AsyncGenerator, Dict

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

import app.infrastructure.database.models  # noqa: F401 - Registra modelos SQLModel (Radio, Antenna, Project, User)
from app.api.v1.router import api_router
from app.core.config import settings
from app.core.database import init_db
from app.core.responses import ORJSONResponse
from app.core.security import close_sso_security_resources


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None, None]:
    """Asegura que todas las tablas (incluyendo 'users') existan al arrancar el servicio."""
    init_db()
    try:
        yield
    finally:
        close_sso_security_resources()


# Inicialización de la aplicación FastAPI
app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="Backend API REST para el Simulador Profesional de Radioenlaces PTP y Multihop.",
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
    default_response_class=ORJSONResponse,
    lifespan=lifespan,
)

# Configuración de políticas CORS para consumo desde React/Vue
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(GZipMiddleware, minimum_size=1000)

# Registro del enrutador modular v1
app.include_router(api_router, prefix=settings.API_V1_STR)


@app.get("/", tags=["General"], summary="Información del estado del servicio")
async def read_root() -> Dict[str, Any]:
    """Retorna información general de la API, versión y enlaces a la documentación interactiva."""
    return {
        "title": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "status": "online",
        "docs_url": "/docs",
        "redoc_url": "/redoc",
    }


@app.get("/ping", tags=["Health Check"], summary="Endpoint de prueba de conectividad")
async def ping() -> Dict[str, str]:
    """Endpoint de verificación básica (Health Check) para comprobar que el backend responde."""
    return {
        "status": "ok",
        "message": "pong",
    }
