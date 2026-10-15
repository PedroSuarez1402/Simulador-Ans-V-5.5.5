ANSLINKS - CODIGO FUENTE
================================

Esta carpeta contiene el codigo Python editable de la version V5.5.5.
Se excluye el entorno .venv para que puedas editar y reinstalar las dependencias.

ARCHIVOS PRINCIPALES
--------------------
app.py              Aplicacion Streamlit y exportacion KMZ.
project_manager.py  Guardado, apertura y configuracion de proyectos.
pdf_catalog.py      Lectura/importacion de fichas PDF.
launcher.py         Lanzador auxiliar.
data/radios.json    Biblioteca de radios.
data/antennas.json  Biblioteca de antenas.
requirements.txt    Dependencias Python.

EJECUTAR EN WINDOWS DESDE TERMINAL
-----------------------------------
1. Abrir PowerShell en esta carpeta.
2. Crear entorno virtual:
   py -3 -m venv .venv
3. Activarlo:
   Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
   .\.venv\Scripts\Activate.ps1
4. Instalar dependencias:
   python -m pip install -r requirements.txt
5. Ejecutar:
   python -m streamlit run app.py

O directamente:
   .\INICIAR_SAF_LINK_PLANNER.bat

IMPORTANTE
----------
Haz una copia de seguridad de app.py y project_manager.py antes de cambios grandes.
Los proyectos guardados tienen extension .slp.json.
La carpeta de proyectos se configura desde el aplicativo.


V5.9.8: corrección de tipos de data_editor y restauración determinista de radios/antenas en proyectos guardados.
