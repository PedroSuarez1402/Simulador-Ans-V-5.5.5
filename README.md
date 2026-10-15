# ANSLINKS - Simulador de Enlaces Punto a Punto (PTP)
**ANSCOMUNICACIONES S.A.S.**

ANSLINKS es una plataforma interactiva basada en **Streamlit** para la simulación, cálculo y planificación de radioenlaces Punto a Punto (PTP). Diseñada para ingenieros de telecomunicaciones, permite estimar perfiles de terreno, zonas de Fresnel, pérdidas de propagación, márgenes de desvanecimiento, disponibilidad del enlace y generar visualizaciones 2D y 3D interactivas, así como exportaciones completas a archivos KMZ para Google Earth.

---

## 🚀 Características Principales

- **Cálculo de Radioenlaces PTP**:
  - Distancia geodésica (Haversine), acimut y ángulos de inclinación (tilt).
  - Cálculo de la primera zona de Fresnel (F1) y espacio libre (FSPL).
  - Estimación de nivel de señal recibida (RSL), margen de desvanecimiento y disponibilidad anual.
- **Perfil de Elevación del Terreno**:
  - Consulta automática vía Google Elevation API o fallback con Google Earth Engine.
  - Caché inteligente de perfiles para evitar consultas redundantes de API.
  - Soporte de coordenadas en formato decimal y grados, minutos y segundos (DMS) directamente desde Google Earth.
- **Encadenamiento de Enlaces**:
  - Función «Extender desde B» para crear saltos continuos (A-B &rarr; B-C &rarr; C-D) heredando parámetros de antena y radio.
- **Visualización 3D y Cartografía**:
  - Integración con CesiumJS y Google Photorealistic 3D Tiles para visualización realista del terreno y línea de vista.
  - Mapas interactivos con Folium y Leaflet.
- **Catálogo Dinámico de Equipos**:
  - Base de datos local de radios y antenas (`data/radios.json` y `data/antennas.json`).
  - Importación y extracción asistida de especificaciones técnicas desde fichas PDF (`pdf_catalog.py`).
- **Gestión y Exportación de Proyectos**:
  - Guardado y carga de proyectos multi-enlace en formato `.slp.json`.
  - Exportación consolidada a **KMZ** para Google Earth con carpetas estructuradas por cada enlace PTP.

---

## 📋 Requisitos del Sistema

- **Sistema Operativo**: Windows 10/11 (o Linux / macOS).
- **Python**: Versión 3.10 o superior (recomendado 3.10, 3.11 o 3.12).
- **Navegador Web**: Google Chrome, Microsoft Edge, Firefox u otro navegador moderno.
- **Conexión a Internet**: Para consulta de mapas y elevación del terreno.

---

## 🛠️ Instalación y Puesta en Marcha

### 1. Clonar el repositorio
Abre una terminal (PowerShell, CMD o Git Bash) y clona el proyecto:

```bash
git clone https://github.com/PedroSuarez1402/Simulador-Ans-V-5.5.5.git
cd Simulador-Ans-V-5.5.5
```

### 2. Crear y activar el entorno virtual

En **Windows (PowerShell)**:
```powershell
python -m venv .venv
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\.venv\Scripts\Activate.ps1
```

En **Windows (Símbolo del sistema / CMD)**:
```cmd
python -m venv .venv
.\.venv\Scripts\activate.bat
```

En **Linux / macOS**:
```bash
python3 -m venv .venv
source .venv/bin/activate
```

### 3. Instalar dependencias

Con el entorno virtual activado, instala los paquetes requeridos:

```bash
python -m pip install --upgrade pip
pip install -r requirements.txt
```

### 4. Configurar la clave de Google Maps (Opcional pero recomendado)

Para habilitar la consulta automática de perfiles de elevación y la vista 3D:
1. Copia el archivo de plantilla:
   - Copia `data/google_maps_api_key.example.txt` como `data/google_maps_api_key.txt`.
2. Edita `data/google_maps_api_key.txt` y pega tu clave API de Google Cloud.
   - *APIs requeridas en Google Cloud Console*:
     - **Elevation API**
     - **Map Tiles API** (Photorealistic 3D Tiles)

> **Nota de Seguridad**: El archivo `data/google_maps_api_key.txt` está listado en `.gitignore` para proteger tus credenciales y evitar que se publiquen en GitHub.

---

## ▶️ Ejecución de la Aplicación

### Opción A: Mediante Streamlit (Recomendado)
Con el entorno virtual activado, ejecuta:

```bash
streamlit run app.py
```

La aplicación se abrirá automáticamente en tu navegador predeterminado en `http://localhost:8501`.

### Opción B: Script rápido en Windows
Haz doble clic en el archivo:
```
INICIAR_ANSLINKS.bat
```

---

## 📁 Estructura del Proyecto

```text
Simulador-Ans-V-5.5.5/
│
├── app.py                     # Aplicación principal de Streamlit (lógica, cálculos e interfaz)
├── launcher.py                # Lanzador auxiliar para arranque automatizado y control de servidor
├── pdf_catalog.py             # Parser e importador de catálogos técnicos desde fichas PDF
├── project_manager.py         # Módulo de persistencia (.slp.json) y generación de KMZ
├── requirements.txt           # Lista de dependencias de Python
├── INICIAR_ANSLINKS.bat       # Script de inicio rápido en Windows
├── .gitignore                 # Configuración de exclusiones de Git
├── README.md                  # Documentación e instrucciones del proyecto
│
└── data/                      # Almacenamiento local de datos
    ├── antennas.json          # Catálogo de antenas preconfiguradas
    ├── radios.json            # Catálogo de radios preconfigurados
    ├── app_settings.json      # Preferencias de la aplicación
    ├── google_maps_api_key.example.txt  # Plantilla para la API Key
    └── projects/              # Carpeta para guardado de proyectos (.slp.json)
```

---

## 📦 Dependencias Principales

- [Streamlit](https://streamlit.io/): Framework web para aplicaciones de datos e ingeniería.
- [Plotly](https://plotly.com/python/): Gráficos interactivos de perfiles y zonas de Fresnel.
- [Folium](https://python-visualization.github.io/folium/) / [Streamlit-Folium](https://github.com/randyzwitch/streamlit-folium): Renderizado de mapas geoespaciales.
- [Pandas](https://pandas.pydata.org/) & [NumPy](https://numpy.org/): Procesamiento matricial y cálculos de radiofrecuencia.
- [PyPDF](https://pypdf.readthedocs.io/): Extracción de datos de datasheets en PDF.
- [Earth Engine API](https://developers.google.com/earth-engine): Soporte auxiliar de datos topográficos.

---

## 👥 Créditos y Contacto

Desarrollado para **ANSCOMUNICACIONES S.A.S.**  
Repositorio oficial: [Simulador-Ans-V-5.5.5 en GitHub](https://github.com/PedroSuarez1402/Simulador-Ans-V-5.5.5)
