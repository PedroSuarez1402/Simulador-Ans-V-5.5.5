@echo off
title Simulador de Radioenlaces PTP - FastAPI Backend
cd /d "%~dp0backend"
echo ==============================================================================
echo Iniciando Servidor Backend FastAPI en http://127.0.0.1:8000
echo Documentacion interactiva Swagger: http://127.0.0.1:8000/docs
echo Documentacion interactiva ReDoc:   http://127.0.0.1:8000/redoc
echo ==============================================================================

if exist "..\python\python.exe" (
    ..\python\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
) else (
    python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
)
pause
