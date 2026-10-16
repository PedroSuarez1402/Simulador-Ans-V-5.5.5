@echo off
title Simulador de Radioenlaces PTP - React Vite Frontend
cd /d "%~dp0frontend"
echo ==============================================================================
echo Iniciando Servidor Frontend React + Vite SPA en http://localhost:5173
echo Asegurate de que el Backend este ejecutandose en http://127.0.0.1:8000
echo ==============================================================================

npm run dev
pause
