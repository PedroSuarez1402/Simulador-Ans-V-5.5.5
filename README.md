# 📡 ANSLINKS v2.0 — Simulador Profesional de Radioenlaces Punto a Punto (PTP) y Multihop
**ANSCOMUNICACIONES S.A.S.**

ANSLINKS es una plataforma de ingeniería de telecomunicaciones para la simulación, dimensionamiento y planificación de radioenlaces de microondas Punto a Punto (PTP) y enlaces encadenados **Multihop (A → B → C...)**. Permite calcular perfiles topográficos de alta resolución, zonas de Fresnel, obstrucciones por vegetación (dosel arbóreo satelital) y edificaciones 2.5D, presupuesto de potencia (Link Budget), disponibilidad técnica anual según **ITU-R P.530-17**, generación de **Lista de Materiales (BOM)**, exportación de **Modelos 3D en KMZ para Google Earth Pro** y **Reportes Ejecutivos de Instalación en PDF** (estilo Cambium LINKPlanner).

---

## 📑 Tabla de Contenidos

1. [Arquitectura del Proyecto](#-1-arquitectura-del-proyecto)
2. [Requisitos del Servidor / Entorno](#-2-requisitos-del-servidor--entorno)
3. [Instalación Paso a Paso](#-3-instalación-paso-a-paso)
4. [Configuración de las APIs y Variables de Entorno](#-4-configuración-de-las-apis-y-variables-de-entorno)
5. [Instalación y Configuración de la Base de Datos MySQL](#-5-instalación-y-configuración-de-la-base-de-datos-mysql)
6. [Cómo Ejecutar el Proyecto (Pruebas y Servidor)](#-6-cómo-ejecutar-el-proyecto-pruebas-y-servidor)
7. [Despliegue en Servidor de Producción (Linux + Nginx + Systemd)](#-7-despliegue-en-servidor-de-producción-linux--nginx--systemd)
8. [Verificación de Estado y Solución de Problemas](#-8-verificación-de-estado-y-solución-de-problemas)
9. [Estructura del Repositorio](#-9-estructura-del-repositorio)

---

## 🏛️ 1. Arquitectura del Proyecto

El sistema está construido bajo una arquitectura moderna **Full-Stack desacoplada**:

* **`backend/` (API REST con FastAPI + Python)**:
  * Motor matemático de geodesia (Haversine, azimut verdadero/magnético, inclinación/tilt, curvatura terrestre $K$) con soporte para saltos individuales y cadenas multihop.
  * Cálculo de pérdidas en espacio libre (FSPL), margen de desvanecimiento (Fade Margin) y disponibilidad multipaso/lluvia bajo estándar **ITU-R P.530-17**.
  * Integración con APIs geoespaciales de elevación, vegetación satelital y estructuras con caché acotado LRU + TTL en memoria.
  * ORM **SQLModel / SQLAlchemy** conectado exclusivamente a **MySQL** (`pymysql`) con pool de conexiones de alto rendimiento (`pool_size`, `max_overflow`, `pool_recycle`, `pool_pre_ping`) y migraciones con **Alembic**.
  * Generador de reportes ejecutivos PDF en alta resolución (`ReportLab` + `Pillow`), exportador 3D georreferenciado **KMZ** (`kmz_service.py`) e ingesta inteligente de datasheets de equipos RF desde archivos PDF (`pdfplumber`) y Excel/CSV (`openpyxl`).
* **`frontend/` (SPA Interactiva con React + TypeScript + Vite)**:
  * Interfaz gráfica reactiva con estado global en **Zustand** (recálculo geométrico en 0 ms al ajustar alturas de torre, factor $K$, vegetación o saltos encadenados).
  * Cartografía interactiva 2D con **Leaflet** (colocación rápida de sitios A, B, C, D... con clic de rueda central del ratón o arrastre de pines).
  * Gráfico de perfil topográfico interactivo con **Plotly.js** y editor puntual/masivo de obstáculos, árboles y edificios.
  * Módulo **Biblioteca RF** para administrar radios y antenas, cargar hojas de datos PDF o importar lotes masivos por Excel/CSV.
* **`legacy_streamlit/` (Versión Monolítica de Respaldo)**:
  * Conserva el aplicativo inicial en Streamlit y los catálogos base (`radios.json` y `antennas.json`) utilizados para poblar la base de datos inicial.

---

## 📋 2. Requisitos del Servidor / Entorno

Antes de subir o instalar el proyecto en el servidor, asegúrate de contar con:

* **Sistema Operativo**: Linux (Ubuntu 22.04 / 24.04 LTS, Debian 12 recomendados para servidor) o Windows 10/11 / Windows Server (Laragon).
* **Python**: Versión **3.10 o superior** (`3.10`, `3.11`, `3.12` o superior) con `pip` y `venv`.
* **Node.js**: Versión **18.x LTS o 20.x LTS+** (incluyendo `npm`).
* **Git**: Para clonar y actualizar el repositorio.
* **Base de Datos**:
  * **Motor Requerido**: **MySQL 8.0+ / MariaDB 10.6+** (en Laragon para Windows o `mysql-server` en Linux). Driver de Python incluido en `requirements.txt`: `pymysql`.
* **Conexión a Internet saliente en el servidor**: Necesaria para que el backend consulte las APIs de elevación topográfica, OpenStreetMap y Google Earth Engine.
* **Puertos de red**:
  * `3306` (Motor MySQL local)
  * `8000` (API Backend FastAPI)
  * `5173` (Servidor Frontend Vite en modo prueba) o `80` / `443` (si usas Nginx/Apache en producción).

> 💡 **Comandos rápidos para instalar prerrequisitos en Ubuntu / Debian:**
> ```bash
> sudo apt update && sudo apt install -y git python3 python3-venv python3-pip nodejs npm mysql-server
> ```

---

## 🛠️ 3. Instalación Paso a Paso

### Paso 3.1. Clonar el proyecto en el servidor

Ubícate en el directorio donde alojarás la aplicación (por ejemplo `/var/www/` en Linux o `C:\laragon\www\` en Windows) y clona el repositorio:

```bash
git clone https://github.com/PedroSuarez1402/Simulador-Ans-V-5.5.5.git
cd Simulador-Ans-V-5.5.5
```

---

### Paso 3.2. Instalar el entorno y dependencias del Backend (Python)

1. **Crear y activar el entorno virtual**:

   * **En Linux (Ubuntu/Debian/CentOS) o macOS**:
     ```bash
     python3 -m venv .venv
     source .venv/bin/activate
     ```

   * **En Windows (PowerShell)**:
     ```powershell
     python -m venv .venv
     Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
     .\.venv\Scripts\Activate.ps1
     ```

   * **En Windows (CMD)**:
     ```cmd
     python -m venv .venv
     .\.venv\Scripts\activate.bat
     ```

2. **Actualizar `pip` e instalar los paquetes del Backend**:
   ```bash
   pip install --upgrade pip
   pip install -r backend/requirements.txt
   ```

---

### Paso 3.3. Instalar las dependencias del Frontend (Node.js / React)

Entra a la carpeta `frontend/`, instala los paquetes de Node y regresa a la raíz:

```bash
cd frontend
npm install
cd ..
```

---

## 🔑 4. Configuración de las APIs y Variables de Entorno

El proyecto utiliza varias APIs geoespaciales y topográficas. **Está diseñado con degradación elegante (fallbacks automáticos)**, por lo que **puede funcionar inmediatamente sin claves de pago**, pero admite credenciales para máxima precisión.

### Paso 4.1. Crear el archivo `backend/.env`

Copia el archivo de ejemplo incluido en el repositorio:

* **En Linux / macOS**:
  ```bash
  cp backend/.env.example backend/.env
  ```
* **En Windows**:
  ```cmd
  copy backend\.env.example backend\.env
  ```

Edita el archivo `backend/.env` según los detalles de tu servidor:

```env
# Identificación del Proyecto
PROJECT_NAME="Simulador de Radioenlaces PTP API"
VERSION="1.0.0"
API_V1_STR="/api/v1"

# Base de Datos (MySQL - Laragon / Producción)
DATABASE_URL="mysql+pymysql://root:Dios2024@localhost:3306/anslinks_v2"

# Parámetros del Pool de Conexiones MySQL
DB_POOL_SIZE=5
DB_MAX_OVERFLOW=10
DB_POOL_RECYCLE=1800
DB_POOL_PRE_PING=true

# Optimización de Memoria y Cachés LRU + TTL
CANOPY_CACHE_MAX_SIZE=500
CANOPY_CACHE_TTL_SECONDS=86400
BUILDINGS_CACHE_MAX_SIZE=500
BUILDINGS_CACHE_TTL_SECONDS=86400

# Concurrencia y Límites de Carga
MAX_CONCURRENT_REPORT_JOBS=3
MAX_DATASHEET_UPLOAD_SIZE_MB=25
MAX_DATASHEET_PDF_PAGES=20

# Orígenes CORS permitidos (Agrega aquí la IP o dominio de tu servidor)
CORS_ORIGINS=["http://localhost:3000","http://localhost:5173","http://127.0.0.1:5173","*"]

# Servicios Geoespaciales y APIs Externas
OPEN_METEO_ELEVATION_URL="https://api.open-meteo.com/v1/elevation"
EE_PROJECT="proyecto-radio-enlace"
GOOGLE_MAPS_API_KEY=""
```

---

### Paso 4.2. Detalle de las APIs utilizadas y cómo configurarlas

| Servicio / API | ¿Para qué sirve en ANSLINKS? | ¿Requiere API Key? | Cómo configurarla |
| :--- | :--- | :---: | :--- |
| **1. Open-Meteo Elevation API** *(Copernicus DEM 30m)* | Obtiene el perfil topográfico del terreno entre sitios de forma predeterminada si no hay clave de Google Maps. | **No (Gratuita)** | Viene lista por defecto en `OPEN_METEO_ELEVATION_URL="https://api.open-meteo.com/v1/elevation"`. |
| **2. Open-Elevation API** | Proveedor de respaldo (fallback automático) en caso de que Open-Meteo alcance límite de peticiones (HTTP 429). | **No (Gratuita)** | Integrada automáticamente en `elevation_service.py`. No requiere configuración. |
| **3. Google Maps Elevation API** *(Opcional - Alta Precisión)* | Proveedor prioritario de elevación topográfica de alta resolución (fidelidad idéntica a Cambium LINKPlanner). | **Sí (Opcional)** | 1. En [Google Cloud Console](https://console.cloud.google.com/), habilita **Maps Elevation API**.<br>2. Crea una API Key y colócala en `backend/.env` en `GOOGLE_MAPS_API_KEY="AIzaSy..."` (o guárdala en `data/google_maps_api_key.txt`).<br>*Si se deja vacía, el sistema usa Open-Meteo automáticamente.* |
| **4. Google Earth Engine (GEE)** *(ETH Canopy 10m + Google Open Buildings 2.5D)* | Detecta automáticamente la altura real de los árboles (dosel vegetal ETH Zurich 10m / GEDI) y la altura de edificaciones 2.5D a lo largo del enlace. | **Sí (Proyecto GCP / GEE gratuito para investigación/pruebas)** | 1. Registra un proyecto en [Google Earth Engine](https://code.earthengine.google.com/).<br>2. Pon el ID de tu proyecto en `EE_PROJECT="tu-proyecto-gee"` dentro de `backend/.env`.<br>3. En la terminal del servidor (con `.venv` activo), ejecuta:<br>`earthengine authenticate`<br>*(En un servidor sin interfaz gráfica usa `earthengine authenticate --auth_mode=notebook` y pega el token).*<br>*Si no se configura GEE, el perfil seguirá funcionando sin errores y podrás agregar/editar árboles y edificios manualmente.* |
| **5. OpenStreetMap Overpass API** | Detecta torres de telecomunicaciones, bodegas e infraestructura etiquetada en el corredor del radioenlace. | **No (Gratuita)** | Automática (`https://overpass-api.de/api/interpreter`). No requiere clave. |
| **6. Mapas Base (Leaflet)** *(OSM, CartoDB, Esri World Imagery)* | Renderiza las capas de mapa callejero y satelital en el Frontend. | **No (Gratuitas)** | Cargadas directamente en el navegador del cliente. |

---

## 🗄️ 5. Instalación y Configuración de la Base de Datos MySQL

El backend utiliza exclusivamente **MySQL** a través de **SQLModel (SQLAlchemy)**, el driver **`pymysql`** y **Alembic** para gestionar tres tablas principales:
* `radios`: Catálogo técnico de radios (frecuencias, potencia TX, anchos de canal, mapa de sensibilidad RX por modulación).
* `antennas`: Catálogo técnico de antenas (ganancias, apertura de haz, diámetro, aislamiento, VSWR).
* `projects`: Proyectos de enlaces guardados (enlaces punto a punto y cadenas multihop).

---

### Opción A: Configuración de MySQL en Windows (Laragon)

1. Inicia **Laragon** y asegúrate de que el servicio **MySQL** esté activo en el puerto `3306`.
2. Abre la consola de MySQL o HeidiSQL en Laragon y crea la base de datos `anslinks_v2` (si aún no existe):
   ```sql
   CREATE DATABASE IF NOT EXISTS anslinks_v2 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ```
3. Verifica en `backend/.env` la cadena de conexión y los parámetros del pool de conexiones:
   ```env
   DATABASE_URL="mysql+pymysql://root:Dios2024@localhost:3306/anslinks_v2"
   DB_POOL_SIZE=5
   DB_MAX_OVERFLOW=10
   DB_POOL_RECYCLE=1800
   DB_POOL_PRE_PING=true
   ```

---

### Opción B: Configuración de MySQL en Servidor Linux (Ubuntu / Debian)

1. Asegúrate de que el servicio MySQL esté activo en el servidor:
   ```bash
   sudo systemctl enable mysql
   sudo systemctl start mysql
   ```
2. Entra al monitor de MySQL y crea la base de datos `anslinks_v2` junto con el usuario y permisos:
   ```bash
   sudo mysql -u root -p
   ```
   Dentro de la consola SQL ejecuta:
   ```sql
   CREATE DATABASE IF NOT EXISTS anslinks_v2 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ALTER USER 'root'@'localhost' IDENTIFIED WITH mysql_native_password BY 'Dios2024';
   GRANT ALL PRIVILEGES ON anslinks_v2.* TO 'root'@'localhost';
   FLUSH PRIVILEGES;
   EXIT;
   ```
   *(Opcionalmente puedes crear un usuario dedicado y ajustar el usuario/contraseña en `DATABASE_URL` dentro de `backend/.env`).*
3. Verifica que en `backend/.env` esté configurada la conexión hacia MySQL:
   ```env
   DATABASE_URL="mysql+pymysql://root:Dios2024@localhost:3306/anslinks_v2"
   DB_POOL_SIZE=5
   DB_MAX_OVERFLOW=10
   DB_POOL_RECYCLE=1800
   DB_POOL_PRE_PING=true
   ```

---

### Paso 5.1. Ejecutar las Migraciones en MySQL (Crear las tablas)

Con tu entorno virtual `.venv` activado, entra a la carpeta `backend/` y ejecuta Alembic para crear todas las tablas e índices en `anslinks_v2`:

```bash
cd backend
alembic upgrade head
cd ..
```

> ✅ **Resultado esperado**: Alembic aplicará las migraciones (`d3e3f70d4f87` -> `a466e4d844c1`) creando las tablas `antennas`, `radios` y `projects` en tu base de datos MySQL `anslinks_v2`.

---

### Paso 5.2. Poblar la Base de Datos con el Catálogo Inicial de Equipos (Seed)

El proyecto incluye un catálogo base de radios y antenas (Cambium, Mimosa, Ubiquiti, SAF, ALGcom, RFElements) en `legacy_streamlit/data/radios.json` y `antennas.json`.

Tienes **dos formas** de cargar estos datos en la base de datos:

1. **Automática (al abrir el Frontend)**:
   Cuando abras la interfaz web por primera vez, el Frontend detectará si las tablas `radios` y `antennas` están vacías y llamará automáticamente al endpoint `POST /api/v1/catalog/seed` para poblar la base de datos.
2. **Manual desde terminal (con el backend encendido)**:
   Si deseas dejar la base de datos poblada desde la consola del servidor, inicia el backend y ejecuta:
   ```bash
   curl -X POST http://127.0.0.1:8000/api/v1/catalog/seed
   ```
   Recibirás una respuesta JSON confirmando cuántos radios y antenas fueron agregados:
   ```json
   {
     "status": "ok",
     "message": "Siembra completada con éxito.",
     "radios_agregados": 12,
     "antenas_agregadas": 18
   }
   ```

---

## 🚀 6. Cómo Ejecutar el Proyecto (Pruebas y Servidor)

Para que el proyecto funcione, deben estar ejecutándose **el Backend (puerto 8000)** y **el Frontend (puerto 5173)**.

### Caso 1: Ejecución en un Servidor Linux (Prueba rápida accesible por IP)

Si subiste el proyecto a un VPS o servidor Linux y quieres probarlo desde tu navegador entrando a `http://IP_DE_TU_SERVIDOR:5173`:

1. **Terminal 1 — Iniciar el Backend (FastAPI)**:
   ```bash
   cd /ruta/a/Simulador-Ans-V-5.5.5
   source .venv/bin/activate
   cd backend
   python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
   ```
   * Documentación Swagger disponible en: `http://IP_DE_TU_SERVIDOR:8000/docs`

2. **Terminal 2 — Iniciar el Frontend (React + Vite)**:
   ```bash
   cd /ruta/a/Simulador-Ans-V-5.5.5/frontend
   npm run dev -- --host 0.0.0.0 --port 5173
   ```
   * Aplicación Web disponible en: `http://IP_DE_TU_SERVIDOR:5173`

> 📌 **Nota sobre la conexión Frontend ↔ Backend**: No necesitas cambiar URLs en el código de React durante la prueba. El archivo `frontend/vite.config.ts` tiene configurado un **proxy interno** que redirige automáticamente cualquier petición a `/api/...` desde el puerto `5173` hacia `http://127.0.0.1:8000` dentro del mismo servidor.

---

### Caso 2: Ejecución en Windows (Local o Windows Server)

En entornos Windows puedes usar los lanzadores automáticos `.bat` ubicados en la raíz del proyecto:

* **Iniciar todo el sistema con un doble clic**:
  Ejecuta **`INICIAR_PROYECTO_COMPLETO.bat`**. Este script abrirá automáticamente la consola del Backend (`127.0.0.1:8000`), la consola del Frontend (`localhost:5173`) y abrirá el navegador.
* **Iniciar por separado**:
  * Solo Backend: `INICIAR_BACKEND.bat`
  * Solo Frontend: `INICIAR_FRONTEND.bat`
  * Versión anterior Streamlit (puerto 8501): `INICIAR_LEGACY_STREAMLIT.bat`

---

## 🌐 7. Despliegue en Servidor de Producción (Linux + Nginx + Systemd)

Si quieres dejar el proyecto corriendo de forma permanente en el servidor (sin depender de tener una terminal SSH abierta) y accesible por el puerto `80` (HTTP estándar):

### Paso 7.1. Compilar el Frontend para producción

Genera los archivos estáticos optimizados en `frontend/dist`:

```bash
cd /ruta/a/Simulador-Ans-V-5.5.5/frontend
npm run build
```

### Paso 7.2. Crear un servicio en segundo plano (`systemd`) para el Backend

Crea el archivo `/etc/systemd/system/anslinks-backend.service`:

```bash
sudo nano /etc/systemd/system/anslinks-backend.service
```

Pega la siguiente configuración (ajusta `/var/www/Simulador-Ans-V-5.5.5` y el usuario `ubuntu` o `www-data` según tu servidor):

```ini
[Unit]
Description=ANSLINKS FastAPI Backend Service
After=network.target

[Service]
User=ubuntu
Group=www-data
WorkingDirectory=/var/www/Simulador-Ans-V-5.5.5/backend
Environment="PATH=/var/www/Simulador-Ans-V-5.5.5/.venv/bin"
ExecStart=/var/www/Simulador-Ans-V-5.5.5/.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 2
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

Activa e inicia el servicio:

```bash
sudo systemctl daemon-reload
sudo systemctl enable anslinks-backend
sudo systemctl start anslinks-backend
sudo systemctl status anslinks-backend
```

### Paso 7.3. Configurar Nginx como Servidor Web y Proxy Inverso

Instala Nginx (`sudo apt install -y nginx`) y crea el archivo `/etc/nginx/sites-available/anslinks`:

```nginx
server {
    listen 80;
    server_name tu-dominio.com O_IP_DEL_SERVIDOR;

    # Tamaño máximo permitido para subir Datasheets PDF o lotes Excel
    client_max_body_size 25M;

    # 1. Servir el Frontend compilado (React SPA)
    root /var/www/Simulador-Ans-V-5.5.5/frontend/dist;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    # 2. Redirigir peticiones de la API al Backend FastAPI (Puerto 8000)
    location /api/ {
        proxy_pass http://127.0.0.1:8000/api/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 90s;
    }

    # 3. Acceso opcional a la documentación Swagger (/docs) y Health Check (/ping)
    location ~ ^/(docs|redoc|ping) {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

Habilita el sitio y reinicia Nginx:

```bash
sudo ln -s /etc/nginx/sites-available/anslinks /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx
```

Con esto tu aplicación estará disponible directamente en `http://IP_DEL_SERVIDOR/` sin especificar puertos.

---

## 🔍 8. Verificación de Estado y Solución de Problemas

### Comprobar que el Backend y la Base de Datos responden

Una vez iniciado el backend, puedes ejecutar estas pruebas rápidas desde la terminal del servidor:

1. **Health Check de conectividad**:
   ```bash
   curl http://127.0.0.1:8000/ping
   # Respuesta esperada: {"status":"ok","message":"pong"}
   ```
2. **Verificar conteo de equipos en la Base de Datos**:
   ```bash
   curl http://127.0.0.1:8000/api/v1/catalog/summary
   # Respuesta esperada: {"status":"ok","total_radios":...,"total_antennas":...}
   ```
3. **Ejecutar la suite de pruebas automatizadas (`pytest`)**:
   ```bash
   cd backend
   pytest
   ```

### Problemas frecuentes al subir al servidor

* **No puedo abrir el puerto `5173` o `8000` desde mi PC (Timeout)**:
  * Verifica que el firewall del servidor (UFW en Ubuntu o Security Group en AWS/Azure/GCP/DigitalOcean) permita el tráfico entrante:
    ```bash
    sudo ufw allow 8000/tcp
    sudo ufw allow 5173/tcp
    sudo ufw allow 80/tcp
    ```
  * Asegúrate de haber iniciado Vite y Uvicorn con `--host 0.0.0.0` (si usas `127.0.0.1` solo aceptará conexiones locales dentro del mismo servidor).
* **La lista de Radios y Antenas aparece vacía**:
  * Asegúrate de haber corrido `alembic upgrade head` dentro de `backend/` y que exista la carpeta `legacy_streamlit/data/` con `radios.json` y `antennas.json`. Luego ejecuta `curl -X POST http://127.0.0.1:8000/api/v1/catalog/seed`.
* **Error de conexión a MySQL**:
  * Verifica que MySQL esté corriendo en Laragon (puerto 3306) y que las credenciales en `backend/.env` coincidan con tu usuario y contraseña de MySQL.

---

## 📁 9. Estructura del Repositorio

```text
Simulador-Ans-V-5.5.5/
│
├── backend/                          # Backend API REST (FastAPI + SQLModel)
│   ├── alembic/                      # Scripts de migración de Base de Datos
│   ├── alembic.ini                   # Configuración de Alembic
│   ├── .env.example                  # Plantilla de variables de entorno y APIs
│   ├── requirements.txt              # Dependencias de Python del Backend
│   ├── tests/                        # Pruebas automatizadas con pytest
│   └── app/
│       ├── main.py                   # Punto de entrada FastAPI, CORS y Health Check
│       ├── core/                     # Configuración (.env), constantes físicas y conexión BD
│       ├── models/                   # Modelos relacionales (Radio, Antenna, Project)
│       ├── schemas/                  # Esquemas Pydantic de validación de entrada/salida
│       ├── services/                 # Motores de cálculo:
│       │   ├── geo_service.py        # Geodesia, Fresnel, curvatura K y FSPL
│       │   ├── elevation_service.py  # Google Elevation API, Open-Meteo y Open-Elevation
│       │   ├── canopy_service.py     # Árboles GEE (ETH/GEDI), edificios 2.5D y OSM Overpass (Caché LRU+TTL)
│       │   ├── report_service.py     # Generador de Reporte Ejecutivo PDF y BOM (PTP y Multihop)
│       │   ├── kmz_service.py        # Exportador 3D georreferenciado KMZ para Google Earth Pro
│       │   └── datasheet_service.py  # Lector inteligente de PDFs y plantillas Excel/CSV
│       └── api/v1/                   # Endpoints REST (/elevation, /canopy, /rf, /report, /catalog)
│
├── frontend/                         # Frontend Web SPA (React 19 + TypeScript + Vite)
│   ├── package.json                  # Dependencias Node.js y scripts de compilación
│   ├── vite.config.ts                # Configuración de Vite y proxy hacia el Backend
│   └── src/
│       ├── App.tsx                   # Layout principal (Vista Dividida, Perfil, Mapa, Biblioteca RF)
│       ├── components/               # Componentes UI (SiteMap, ProfileChart, EquipmentPanel,
│       │                             # ObstacleEditor, CatalogManager, ReportModal, LinkHeader)
│       ├── services/api.ts           # Cliente HTTP Axios hacia /api/v1
│       ├── store/useLinkStore.ts     # Estado global reactivo Zustand y motor geométrico 0ms
│       └── utils/                    # Conversores e intérpretes de coordenadas (Decimal / DMS)
│
├── data/                             # Archivos de respaldo y clave opcional de Google Maps
├── legacy_streamlit/                 # Versión anterior en Streamlit y catálogos JSON semilla
│   └── data/                         # radios.json y antennas.json usados en /catalog/seed
│
├── INICIAR_PROYECTO_COMPLETO.bat     # Lanzador automático Full-Stack en Windows
├── INICIAR_BACKEND.bat               # Lanzador individual del Backend en Windows
├── INICIAR_FRONTEND.bat              # Lanzador individual del Frontend en Windows
├── INICIAR_LEGACY_STREAMLIT.bat      # Lanzador de la versión anterior en Streamlit
└── README.md                         # Guía de instalación, BD, APIs y despliegue en servidor
```

---

## 👥 Créditos

Desarrollado para **ANSCOMUNICACIONES S.A.S.**  
Repositorio oficial: [Simulador-Ans-V-5.5.5 en GitHub](https://github.com/PedroSuarez1402/Simulador-Ans-V-5.5.5)
