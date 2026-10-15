@echo off
title ANSLINKS - Simulador PTP
cd /d "%~dp0"
echo Iniciando ANSLINKS...

if exist "python\python.exe" (
    .\python\python.exe launcher.py
) else if exist ".venv\Scripts\python.exe" (
    .\.venv\Scripts\python.exe launcher.py
) else (
    python launcher.py
)
pause
