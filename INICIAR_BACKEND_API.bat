@echo off
title SAF Link Planner - Backend FastAPI
cd /d "%~dp0"
set "PY=.venv\Scripts\python.exe"

if not exist "%PY%" (
  echo ERROR: No se encontro .venv\Scripts\python.exe
  pause
  exit /b 1
)

echo ============================================================
echo   Iniciando Backend FastAPI (SAF Link Planner API)
echo   Documentacion Swagger en: http://localhost:8000/docs
echo ============================================================
echo.

%PY% -m uvicorn backend.app.main:app --reload --host 127.0.0.1 --port 8000
pause
