# ANSLINKS - Simulador de Enlaces Punto a Punto (PTP)
**ANSCOMUNICACIONES S.A.S.**

ANSLINKS es una plataforma integral para la simulación, cálculo y planificación de radioenlaces Punto a Punto (PTP). Diseñada para ingenieros de telecomunicaciones, permite estimar perfiles de terreno, zonas de Fresnel, pérdidas de propagación, márgenes de desvanecimiento, disponibilidad anual y generar visualizaciones 2D y 3D interactivas, así como exportaciones completas a archivos KMZ para Google Earth.

---

## 🏛️ Evolución de la Arquitectura

El proyecto ha iniciado una transición hacia una **arquitectura desacoplada y modular** para brindar mayor escalabilidad, robustez y facilitar la integración con clientes web y móviles:

1. **`backend/` (Nueva Arquitectura REST con FastAPI)**:
   - API estructurada en capas: `core/`, `models/`, `schemas/`, `api/v1/`, `services/`.
   - Persistencia relacional con **SQLModel / SQLAlchemy** y SQLite / PostgreSQL.
   - Control de versiones de esquema y base de datos con **Alembic**.
   - Endpoints REST documentados automáticamente con Swagger/OpenAPI (`/docs`).
   - Pruebas automatizadas con `pytest`.

2. **`legacy_streamlit/` (Monolito Funcional Streamlit)**:
   - Se trasladó el script interactivo inicial (`app.py`, `launcher.py`, catálogos y utilidades de proyectos) a este directorio.
   - Conserva la lógica completa de cálculo de perfiles, integración con CesiumJS 3D Tiles, Google Earth Engine y exportación KMZ para consulta y migración progresiva hacia los nuevos servicios del backend.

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
  - Base de datos de radios y antenas mediante API REST / base de datos y catálogos JSON.
  - Importación y extracción asistida de especificaciones técnicas desde fichas PDF.
- **Gestión y Exportación de Proyectos**:
  - Guardado y carga de proyectos multi-enlace en formato `.slp.json`.
  - Exportación consolidada a **KMZ** para Google Earth con carpetas estructuradas por cada enlace PTP.

---

## 📋 Requisitos del Sistema

- **Sistema Operativo**: Windows 10/11, Linux o macOS.
- **Python**: Versión 3.10 o superior (recomendado 3.10, 3.11 o 3.12).
- **Navegador Web**: Google Chrome, Microsoft Edge, Firefox u otro navegador moderno.
- **Conexión a Internet**: Para consulta de mapas y elevación del terreno.

---

## 🛠️ Instalación y Puesta en Marcha

### 1. Clonar el repositorio
Abre una terminal y clona el proyecto:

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

---

### 3. Puesta en marcha del Backend (FastAPI)

1. **Instalar dependencias del backend**:
   ```bash
   pip install -r backend/requirements.txt
   ```

2. **Configurar variables de entorno**:
   Copia el archivo de plantilla:
   ```bash
   copy backend\.env.example backend\.env
   ```

3. **Ejecutar migraciones de base de datos con Alembic**:
   ```bash
   cd backend
   alembic upgrade head
   cd ..
   ```

4. **Iniciar el servidor backend**:
   ```bash
   python -m uvicorn backend.app.main:app --reload --port 8000
   ```
   *O en Windows ejecuta directamente:*
   ```cmd
   INICIAR_BACKEND.bat
   ```
   Accede a la documentación interactiva Swagger en: `http://localhost:8000/docs`

---

### 4. Puesta en marcha del aplicativo Streamlit original (`legacy_streamlit`)

1. **Instalar dependencias de Streamlit**:
   ```bash
   pip install -r legacy_streamlit/requirements.txt
   ```

2. **Configurar API Key de Google Maps (opcional)**:
   Copia `legacy_streamlit/data/google_maps_api_key.example.txt` como `legacy_streamlit/data/google_maps_api_key.txt` y coloca tu clave.

3. **Ejecutar la aplicación**:
   ```bash
   cd legacy_streamlit
   streamlit run app.py
   ```
   *O ejecuta [INICIAR_ANSLINKS.bat](legacy_streamlit/INICIAR_ANSLINKS.bat) dentro de `legacy_streamlit/`.*

---

## 📁 Estructura del Proyecto

```text
Simulador-Ans-V-5.5.5/
│
├── backend/                       # Nueva API REST modular con FastAPI
│   ├── alembic/                   # Migraciones de base de datos
│   ├── alembic.ini                # Configuración de Alembic
│   ├── requirements.txt           # Dependencias del backend (FastAPI, SQLModel, etc.)
│   ├── tests/                     # Pruebas automatizadas (test_crud.py)
│   └── app/
│       ├── main.py                # Punto de entrada de FastAPI
│       ├── core/                  # Configuración (Pydantic Settings) y conexión a base de datos
│       ├── models/                # Modelos de base de datos (Radio, Antenna, Project)
│       ├── schemas/               # Esquemas de validación Pydantic
│       ├── services/              # Lógica y servicios de negocio
│       └── api/v1/                # Rutas y controladores REST (/radios, /antennas, /catalog)
│
├── legacy_streamlit/              # Aplicación Streamlit previa (base funcional de referencia)
│   ├── app.py                     # Interfaz web y cálculos de radioenlaces
│   ├── launcher.py                # Lanzador local
│   ├── pdf_catalog.py             # Importador de datasheets en PDF
│   ├── project_manager.py         # Manejador de persistencia .slp.json y KMZ
│   ├── requirements.txt           # Dependencias de Streamlit
│   ├── INICIAR_ANSLINKS.bat       # Script de inicio Streamlit
│   └── data/                      # Archivos de datos, catálogos y proyectos
│
├── INICIAR_BACKEND.bat            # Lanzador rápido del servidor backend en Windows
├── .gitignore                     # Exclusiones de Git (claves, BD local, entornos virtuales)
└── README.md                      # Documentación completa del proyecto
```

---

## 👥 Créditos y Contacto

Desarrollado para **ANSCOMUNICACIONES S.A.S.**  
Repositorio oficial: [Simulador-Ans-V-5.5.5 en GitHub](https://github.com/PedroSuarez1402/Simulador-Ans-V-5.5.5)
