@echo off
title Simulador ANSLINKS - Lanzador General
echo ==============================================================================
echo Iniciando ANSLINKS v2.0 (FastAPI + React SPA)
echo ==============================================================================

start "ANSLINKS Backend (FastAPI)" cmd /c "%~dp0INICIAR_BACKEND.bat"
timeout /t 2 /nobreak >nul
start "ANSLINKS Frontend (Vite + React)" cmd /c "%~dp0INICIAR_FRONTEND.bat"

echo.
echo Esperando a que inicien los servicios...
timeout /t 3 /nobreak >nul
start http://localhost:5173

echo.
echo Todo listo. Frontend abierto en http://localhost:5173
echo Backend API disponible en http://127.0.0.1:8000/docs
