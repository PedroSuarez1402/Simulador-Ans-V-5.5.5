@echo off
title ANSLINKS - Simulador PTP (Beta Streamlit)
cd /d "%~dp0"
echo Iniciando ANSLINKS (Version Beta Streamlit)...

if exist "python\python.exe" (
    .\python\python.exe launcher.py
) else if exist "..\python\python.exe" (
    ..\python\python.exe launcher.py
) else if exist ".venv\Scripts\python.exe" (
    .\.venv\Scripts\python.exe launcher.py
) else (
    python launcher.py
)
pause
