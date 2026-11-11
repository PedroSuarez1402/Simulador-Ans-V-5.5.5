# 📡 ANSLINKS v2.0 — Simulador Profesional de Radioenlaces Punto a Punto (PTP) y Multihop
**ANSCOMUNICACIONES S.A.S. • GRUPO ANS**

ANSLINKS es una plataforma corporativa de ingeniería de telecomunicaciones para la simulación, dimensionamiento y planificación de radioenlaces de microondas Punto a Punto (PTP) y enlaces encadenados **Multihop (A → B → C...)**. Permite calcular perfiles topográficos de alta resolución, zonas de Fresnel, obstrucciones por vegetación (dosel arbóreo satelital) y edificaciones 2.5D, presupuesto de potencia (Link Budget), disponibilidad técnica anual según **ITU-R P.530-17**, generación de **Lista de Materiales (BOM)**, exportación de **Modelos 3D en KMZ para Google Earth Pro** y **Reportes Ejecutivos de Instalación en PDF** (estilo Cambium LINKPlanner), protegidos mediante **Autenticación Híbrida Corporativa (Google Workspace OAuth 2.0 + Contraseña Local)**.

---

## 📑 Tabla de Contenidos

1. [Arquitectura del Proyecto](#-1-arquitectura-del-proyecto)
2. [Requisitos del Servidor / Entorno](#-2-requisitos-del-servidor--entorno)
3. [Instalación Paso a Paso](#-3-instalación-paso-a-paso)
4. [Configuración de las APIs, Autenticación Híbrida y Variables de Entorno](#-4-configuración-de-las-apis-autenticación-híbrida-y-variables-de-entorno)
5. [Instalación y Configuración de la Base de Datos MySQL](#-5-instalación-y-configuración-de-la-base-de-datos-mysql)
6. [Cómo Ejecutar el Proyecto (Pruebas y Servidor)](#-6-cómo-ejecutar-el-proyecto-pruebas-y-servidor)
7. [Despliegue en Servidor de Producción (Linux + Nginx + Systemd)](#-7-despliegue-en-servidor-de-producción-linux--nginx--systemd)
8. [Verificación de Estado y Solución de Problemas](#-8-verificación-de-estado-y-solución-de-problemas)
9. [Estructura del Repositorio](#-9-estructura-del-repositorio)

---

## 🏛️ 1. Arquitectura del Proyecto

El sistema está construido bajo una arquitectura moderna **Full-Stack desacoplada**:

* **`backend/` (API REST con FastAPI + Python)**:
  * **Seguridad y Autenticación Híbrida (`auth_service.py`, `security.py`)**: Inicio de sesión mediante **Google Workspace OAuth 2.0 / OIDC** restringido a dominios corporativos autorizados (`@anscomunicaciones.com.co`, `@ansenergia.com.co`), enriquecimiento automático con el Directorio Interno de Grupo ANS, aprovisionamiento JIT en MySQL (`users`), creación de contraseña local (`scrypt` RFC 7914) en el primer ingreso y emisión de tokens **JWT (HS256)** para proteger todos los endpoints de cálculo y catálogo.
  * Motor matemático de geodesia (Haversine, azimut verdadero/magnético, inclinación/tilt, curvatura terrestre $K$) con soporte para saltos individuales y cadenas multihop.
  * Cálculo de pérdidas en espacio libre (FSPL), margen de desvanecimiento (Fade Margin) y disponibilidad multipaso/lluvia bajo estándar **ITU-R P.530-17**.
  * Integración con APIs geoespaciales de elevación, vegetación satelital y estructuras con caché acotado LRU + TTL en memoria.
  * ORM **SQLModel / SQLAlchemy** conectado exclusivamente a **MySQL** (`pymysql`) con pool de conexiones de alto rendimiento (`pool_size`, `max_overflow`, `pool_recycle`, `pool_pre_ping`) y migraciones con **Alembic**.
  * Generador de reportes ejecutivos PDF en alta resolución (`ReportLab` + `Pillow`), exportador 3D georreferenciado **KMZ** (`kmz_service.py`) e ingesta inteligente de datasheets de equipos RF desde archivos PDF (`pdfplumber`) y Excel/CSV (`openpyxl`).
* **`frontend/` (SPA Interactiva con React + TypeScript + Vite)**:
  * Pantalla de acceso corporativo (`LoginPage.tsx`) con login híbrido (Correo + Contraseña o botón oficial **Iniciar sesión con Google**) y configuración de contraseña en primer ingreso (`SetPasswordModal.tsx`).
  * Lienzo de trabajo limpio (coordenadas iniciales en blanco) con **persistencia automática en `localStorage`** (`anslinks_workspace_v2`) para conservar exactamente las coordenadas y parámetros ante recargas (`F5`).
  * Interfaz gráfica reactiva con estado global en **Zustand** (recálculo geométrico en 0 ms al ajustar alturas de torre, factor $K$, vegetación o saltos encadenados).
  * Cartografía interactiva 2D con **Leaflet** (colocación rápida de sitios A, B, C, D... con clic de rueda central del ratón o arrastre de pines).
  * Gráfico de perfil topográfico interactivo con **Plotly.js** y editor puntual/masivo de obstáculos, árboles y edificios.
  * Módulo **Biblioteca RF** para administrar radios y antenas, cargar hojas de datos PDF o importar lotes masivos por Excel/CSV.
  * Catálogo base inicial sembrado desde archivos JSON limpios en `backend/app/infrastructure/database/seeds/`.

---

## 📋 2. Requisitos del Servidor / Entorno

Antes de subir o instalar el proyecto en el servidor, asegúrate de contar con:

* **Sistema Operativo**: Linux (Ubuntu 22.04 / 24.04 LTS, Debian 12 recomendados para servidor) o Windows 10/11 / Windows Server (Laragon).
* **Python**: Versión **3.10 o superior** (`3.10`, `3.11`, `3.12` o superior) con `pip` y `venv`.
* **Node.js**: Versión **18.x LTS o 20.x LTS+** (incluyendo `npm`).
* **Git**: Para clonar y actualizar el repositorio.
* **Base de Datos**:
  * **Motor Requerido**: **MySQL 8.0+ / MariaDB 10.6+** (en Laragon para Windows o `mysql-server` en Linux). Driver de Python incluido en `requirements.txt`: `pymysql`.
* **Conexión a Internet saliente en el servidor**: Necesaria para validar tokens OAuth 2.0 contra Google Identity Services, consultar el Directorio de Grupo ANS y obtener perfiles de elevación, OpenStreetMap y Google Earth Engine.
* **Puertos de red**:
  * `3306` (Motor MySQL local)
  * `8000` (API Backend FastAPI)
  * `5173` (Servidor Frontend Vite en modo prueba) o `80` / `443` (con Nginx/Apache en producción).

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

## 🔑 4. Configuración de las APIs, Autenticación Híbrida y Variables de Entorno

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

Edita el archivo `backend/.env` según los detalles de tu entorno local o servidor de producción:

```env
# Identificación del Proyecto
PROJECT_NAME="Simulador de Radioenlaces PTP API"
VERSION="2.0.0"
API_V1_STR="/api/v1"

# Base de Datos (MySQL - Laragon / Producción)
DATABASE_URL="mysql+pymysql://root:Dios2024@localhost:3306/anslinks_v2"

# Parámetros del Pool de Conexiones MySQL
DB_POOL_SIZE=5
DB_MAX_OVERFLOW=10
DB_POOL_RECYCLE=1800
DB_POOL_PRE_PING=true

# Autenticación Híbrida Corporativa (Google Workspace OAuth 2.0 + JWT)
JWT_SECRET_KEY="reemplazar-por-cadena-aleatoria-segura-en-produccion"
JWT_EXPIRE_MINUTES=1440
ALLOWED_EMAIL_DOMAINS="anscomunicaciones.com.co,ansenergia.com.co"

# Credenciales OAuth 2.0 de Google Cloud Console
GOOGLE_CLIENT_ID="TU_CLIENT_ID.apps.googleusercontent.com"
GOOGLE_CLIENT_SECRET="TU_CLIENT_SECRET"
GOOGLE_REDIRECT_URI="http://localhost:8000/api/v1/auth/google/callback"
FRONTEND_URL="http://localhost:5173"

# Directorio Corporativo Grupo ANS (enriquecimiento automático con degradación elegante)
GOOGLE_DIRECTORY_API_URL="https://api.grupoans.com.co/api/google-directory/users/NmLj2RhDdnrXyybg"

# Optimización de Memoria y Cachés LRU + TTL
CANOPY_CACHE_MAX_SIZE=500
CANOPY_CACHE_TTL_SECONDS=86400
BUILDINGS_CACHE_MAX_SIZE=500
BUILDINGS_CACHE_TTL_SECONDS=86400

# Concurrencia y Límites de Carga
MAX_CONCURRENT_REPORT_JOBS=3
MAX_DATASHEET_UPLOAD_SIZE_MB=25
MAX_DATASHEET_PDF_PAGES=20

# Orígenes CORS permitidos
CORS_ORIGINS=["http://localhost:3000","http://localhost:5173","http://127.0.0.1:5173"]

# Servicios Geoespaciales y APIs Externas
OPEN_METEO_ELEVATION_URL="https://api.open-meteo.com/v1/elevation"
EE_PROJECT="proyecto-radio-enlace"
GOOGLE_MAPS_API_KEY=""
```

---

### Paso 4.2. Configuración de Google Cloud Console (OAuth 2.0 Corporativo)

Para habilitar el botón **"Iniciar sesión con Google"** con cuentas corporativas de Grupo ANS:

1. Ingresa a [Google Cloud Console](https://console.cloud.google.com/) → **APIs & Services** → **OAuth consent screen**:
   * Selecciona **Internal** (si pertenece a la organización Google Workspace) o **External** en producción restringiendo dominios en `ALLOWED_EMAIL_DOMAINS`.
   * Solicita únicamente los alcances estándar: `openid`, `email`, `profile`.
2. Ve a **APIs & Services** → **Credentials** → **Create Credentials** → **OAuth client ID** (tipo **Web application**):
   * **Authorized JavaScript origins**:
     * Desarrollo local: `http://localhost:5173` y `http://localhost:8000`
     * Producción: `https://tu-dominio.com`
   * **Authorized redirect URIs**:
     * Desarrollo local: `http://localhost:8000/api/v1/auth/google/callback`
     * Producción (detrás de Nginx): `https://tu-dominio.com/api/v1/auth/google/callback`
3. Copia el **Client ID** y **Client Secret** generados y pégalos en `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` dentro de `backend/.env` (y actualiza `GOOGLE_REDIRECT_URI` y `FRONTEND_URL` al dominio real cuando despliegues en producción).

#### ¿Cómo funciona el ciclo de Autenticación Híbrida?
* **Rechazo de correos externos**: Cualquier cuenta `@gmail.com` o ajena a `ALLOWED_EMAIL_DOMAINS` es rechazada automáticamente.
* **Primer ingreso**: El colaborador entra con **"Iniciar sesión con Google"**. ANSLINKS valida el token contra Google, enriquece nombre/foto/cargo con `GOOGLE_DIRECTORY_API_URL`, registra al usuario en la tabla `users` de MySQL y abre el modal para que defina su **contraseña local**.
* **Siguientes ingresos**: El colaborador puede iniciar sesión indistintamente con **Google** o escribiendo su **correo corporativo + contraseña local**.

---

### Paso 4.3. Detalle de las APIs geoespaciales utilizadas

| Servicio / API | ¿Para qué sirve en ANSLINKS? | ¿Requiere API Key? | Cómo configurarla |
| :--- | :--- | :---: | :--- |
| **1. Open-Meteo Elevation API** *(Copernicus DEM 30m)* | Obtiene el perfil topográfico del terreno entre sitios de forma predeterminada si no hay clave de Google Maps. | **No (Gratuita)** | Viene lista por defecto en `OPEN_METEO_ELEVATION_URL="https://api.open-meteo.com/v1/elevation"`. |
| **2. Open-Elevation API** | Proveedor de respaldo (fallback automático) en caso de que Open-Meteo alcance límite de peticiones (HTTP 429). | **No (Gratuita)** | Integrada automáticamente en `elevation_service.py`. No requiere configuración. |
| **3. Google Maps Elevation API** *(Opcional - Alta Precisión)* | Proveedor prioritario de elevación topográfica de alta resolución (fidelidad idéntica a Cambium LINKPlanner). | **Sí (Opcional)** | Habilita **Maps Elevation API** en Google Cloud Console y coloca la clave en `GOOGLE_MAPS_API_KEY="AIzaSy..."`. |
| **4. Google Earth Engine (GEE)** *(ETH Canopy 10m + Google Open Buildings 2.5D)* | Detecta automáticamente la altura real de los árboles (dosel vegetal ETH Zurich 10m / GEDI) y la altura de edificaciones 2.5D a lo largo del enlace. | **Sí (Proyecto GCP / GEE)** | Configura `EE_PROJECT="tu-proyecto-gee"` y ejecuta `earthengine authenticate` en el entorno virtual. |
| **5. OpenStreetMap Overpass API** | Detecta torres de telecomunicaciones, bodegas e infraestructura etiquetada en el corredor del radioenlace. | **No (Gratuita)** | Automática (`https://overpass-api.de/api/interpreter`). No requiere clave. |
| **6. Mapas Base (Leaflet)** *(OSM, CartoDB, Esri World Imagery)* | Renderiza las capas de mapa callejero y satelital en el Frontend. | **No (Gratuitas)** | Cargadas directamente en el navegador del cliente. |

---

## 🗄️ 5. Instalación y Configuración de la Base de Datos MySQL

El backend utiliza exclusivamente **MySQL** a través de **SQLModel (SQLAlchemy)**, el driver **`pymysql`** y **Alembic** para gestionar cuatro tablas principales:
* `users`: Usuarios corporativos autenticados (email único, nombre, foto, cargo, `google_sub`, `password_hash` con `scrypt`, estado y auditoría de último acceso).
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
   *(En producción se recomienda crear un usuario MySQL dedicado con permisos exclusivos sobre `anslinks_v2` y actualizar `DATABASE_URL` en `backend/.env`).*

---

### Paso 5.1. Ejecutar las Migraciones en MySQL (Crear / Actualizar tablas)

Con tu entorno virtual `.venv` activado, entra a la carpeta `backend/` y ejecuta Alembic para aplicar todas las migraciones sobre `anslinks_v2`:

```bash
cd backend
alembic upgrade head
cd ..
```

> ✅ **Resultado esperado**: Alembic aplicará la cadena de migraciones (`d3e3f70d4f87` -> `a466e4d844c1` -> `c91f8e2b3d10`) garantizando las tablas `antennas`, `radios`, `projects` y `users` en tu base de datos MySQL `anslinks_v2`.

---

### Paso 5.2. Poblar la Base de Datos con el Catálogo Inicial de Equipos (Seed)

El proyecto incluye un catálogo base de radios y antenas (Cambium, Mimosa, Ubiquiti, SAF, ALGcom, RFElements) en `backend/app/infrastructure/database/seeds/radios.json` y `antennas.json`.

Cuando un usuario autenticado ingresa a la interfaz web por primera vez y las tablas `radios` y `antennas` están vacías, el Frontend invoca automáticamente `POST /api/v1/catalog/seed` (con su token JWT Bearer) para poblar el catálogo inicial.

---

## 🚀 6. Cómo Ejecutar el Proyecto (Pruebas y Servidor)

Para que el proyecto funcione, deben estar ejecutándose **el Backend (puerto 8000)** y **el Frontend (puerto 5173)**.

### Caso 1: Ejecución en un Servidor Linux (Prueba rápida)

1. **Terminal 1 — Iniciar el Backend (FastAPI)**:
   ```bash
   cd /ruta/a/Simulador-Ans-V-5.5.5
   source .venv/bin/activate
   cd backend
   python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
   ```

2. **Terminal 2 — Iniciar el Frontend (React + Vite)**:
   ```bash
   cd /ruta/a/Simulador-Ans-V-5.5.5/frontend
   npm run dev -- --host 0.0.0.0 --port 5173
   ```

---

### Caso 2: Ejecución en Windows (Local o Windows Server)

En entornos Windows puedes usar los lanzadores automáticos `.bat` ubicados en la raíz del proyecto:

* **Iniciar todo el sistema con un doble clic**: Ejecuta **`INICIAR_PROYECTO_COMPLETO.bat`**.
* **Iniciar por separado**: `INICIAR_BACKEND.bat` y `INICIAR_FRONTEND.bat`.

---

## 🌐 7. Despliegue en Servidor de Producción (Linux + Nginx + Systemd)

### Paso 7.1. Compilar el Frontend para producción

```bash
cd /var/www/Simulador-Ans-V-5.5.5/frontend
npm run build
```

### Paso 7.2. Ajustar URLs de producción en `backend/.env`

En producción detrás de Nginx con HTTPS (`https://anslinks.grupoans.com.co`, por ejemplo), asegúrate de configurar:

```env
FRONTEND_URL="https://anslinks.grupoans.com.co"
GOOGLE_REDIRECT_URI="https://anslinks.grupoans.com.co/api/v1/auth/google/callback"
JWT_SECRET_KEY="<cadena-aleatoria-de-64-caracteres>"
```

### Paso 7.3. Servicio `systemd` para el Backend (`/etc/systemd/system/anslinks-backend.service`)

```ini
[Unit]
Description=ANSLINKS FastAPI Backend Service
After=network.target mysql.service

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

```bash
sudo systemctl daemon-reload
sudo systemctl enable anslinks-backend
sudo systemctl start anslinks-backend
```

### Paso 7.4. Configurar Nginx como Servidor Web y Proxy Inverso

```nginx
server {
    listen 80;
    server_name tu-dominio.com;

    client_max_body_size 25M;

    root /var/www/Simulador-Ans-V-5.5.5/frontend/dist;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:8000/api/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 90s;
    }

    location ~ ^/(docs|redoc|ping) {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

---

## 🔍 8. Verificación de Estado y Solución de Problemas

1. **Health Check de conectividad**:
   ```bash
   curl http://127.0.0.1:8000/ping
   # Respuesta esperada: {"status":"ok","message":"pong"}
   ```
2. **Verificar configuración pública de autenticación**:
   ```bash
   curl http://127.0.0.1:8000/api/v1/auth/config
   # Respuesta esperada: {"google_enabled":...,"allowed_domains":["anscomunicaciones.com.co","ansenergia.com.co"]}
   ```
3. **Ejecutar la suite de pruebas automatizadas (`pytest`)**:
   ```bash
   cd backend
   pytest -v
   ```

---

## 📁 9. Estructura del Repositorio

El proyecto ha sido refactorizado bajo estándares de ingeniería de software de alto nivel: **Clean Architecture y Domain-Driven Design (DDD)** en el Backend (eliminando God Objects y aplicando patrones Facade, Strategy y Flyweight), y **Atomic Design + Feature-Sliced Design (FSD)** en el Frontend.

```text
Simulador-Ans-V-5.5.5/
│
├── backend/                                  # Backend API REST (FastAPI + SQLModel + MySQL)
│   ├── alembic/                              # Migraciones de base de datos con Alembic
│   ├── alembic.ini                           # Configuración de migraciones Alembic
│   ├── .env.example                          # Plantilla de variables de entorno, MySQL y Google OAuth 2.0
│   ├── requirements.txt                      # Dependencias de Python del Backend
│   ├── tests/                                # Suite de pruebas automatizadas con pytest (36+ tests)
│   │   ├── test_auth.py                      # Pruebas de autenticación híbrida y JWT
│   │   ├── test_clean_architecture_patterns.py # Validación de patrones Facade, Strategy y Flyweight
│   │   ├── test_crud.py                      # Pruebas de endpoints CRUD de equipos
│   │   ├── test_geo_service.py               # Fórmulas geodésicas y pérdidas FSPL
│   │   ├── test_kmz_and_pmp.py               # Importación KMZ y controlador multipunto (PMP)
│   │   ├── test_pdf_parser_and_mcs.py        # Parsers PDF y curvas de sensibilidad MCS
│   │   ├── test_performance_and_memory.py    # Cachés Flyweight, estabilidad de RAM y benchmarking
│   │   ├── test_profile_curvature.py         # Curvatura terrestre y despeje de Fresnel
│   │   └── test_profile_endpoints.py         # Endpoints de perfil, Link Budget y calibración LINKPlanner
│   │
│   └── app/                                  # Arquitectura Limpia por Capas (Clean Architecture & DDD)
│       ├── main.py                           # Punto de entrada FastAPI, Lifespan, CORS y Health Check
│       │
│       ├── core/                             # Configuración global y seguridad
│       │   ├── config.py                     # Carga de variables de entorno (.env) con Pydantic Settings
│       │   ├── constants.py                  # Constantes core de la aplicación
│       │   ├── database.py                   # Motor SQLAlchemy, conexión MySQL y pool
│       │   └── security.py                   # Primitivas criptográficas (scrypt RFC 7914, JWT HS256, OAuth CSRF)
│       │
│       ├── domain/                           # Dominio Puro (Sin dependencias de frameworks ni DB)
│       │   ├── constants.py                  # Constantes físicas, elipsoide WGS-84 y perfiles MCS (0 a 13)
│       │   ├── entities.py                   # Entidades de negocio puras, Value Objects (GeoPoint) y Enums
│       │   ├── interfaces.py                 # Contratos e interfaces abstractas (Ports para Flyweight y Strategy)
│       │   └── rf_math.py                    # Funciones matemáticas puras (Vincenty, FSPL, ITU-R P.530-17, Tilt)
│       │
│       ├── infrastructure/                   # Adaptadores de Infraestructura (Interacción con el exterior)
│       │   ├── database/
│       │   │   └── models/                   # Entidades ORM SQLModel (Radio, Antenna, Project, User)
│       │   ├── elevation/                    # Proveedores DEM y Patrón Flyweight
│       │   │   ├── dem_provider.py           # Consultas a Open-Meteo, Google Maps y Open-Elevation
│       │   │   └── flyweight_cache.py        # FlyweightElevationAdapter y pool estático de celdas SRTM
│       │   ├── canopy/                       # Proveedores de dosel vegetal y edificaciones
│       │   │   ├── gee_provider.py           # Conexión a Google Earth Engine (ETH 10m / GEDI) y OSM
│       │   │   └── gee_adapter.py            # Adaptador de integración con caché acotado LRU
│       │   ├── parsers/                      # Extracción y procesamiento de archivos
│       │   │   ├── kmz_parser.py             # Parser de Placemarks desde ficheros KMZ/KML
│       │   │   ├── pdf_parser.py             # Extractor heurístico de tablas PDF con pdfplumber
│       │   │   └── datasheet_parser.py       # Parser de hojas de datos con asistencia opcional Gemini
│       │   ├── reporting/                    # Módulos especializados de generación documental
│       │   │   ├── chart_renderer.py         # Renderizado en alta resolución de perfiles con Pillow
│       │   │   ├── bom_builder.py            # Ensamblador de listas de materiales (BOM) PTP, Multihop y PMP
│       │   │   ├── pdf_canvas.py             # Generación de reportes ejecutivos en PDF con ReportLab
│       │   │   └── kmz_exporter.py           # Constructor de paquetes Google Earth 3D (.kmz / doc.kml)
│       │   └── repositories/
│       │       └── equipment_repository.py   # Repositorio SQLModel para catálogo de radios y antenas
│       │
│       ├── use_cases/                        # Capa de Aplicación / Casos de Uso
│       │   ├── auth/                         # Orquestación de autenticación corporativa y aprovisionamiento
│       │   │   └── auth_use_case.py          # Ciclo de login Google OAuth, Directorio Grupo ANS y contraseñas
│       │   ├── rf_calculation/               # Orquestación RF (Patrón Facade)
│       │   │   └── link_budget_facade.py     # LinkBudgetFacade: simplifica Geodesia + DEM + Canopy + RF Math
│       │   └── report_generation/            # Generación de reportes (Patrón Strategy)
│       │       └── strategies.py             # PTPReportStrategy, MultiHopReportStrategy y PMPReportStrategy
│       │
│       └── api/v1/                           # Capa de Presentación / Controladores REST
│           ├── router.py                     # Enrutador central unificado de la API v1
│           ├── schemas/                      # DTOs y esquemas Pydantic de Request/Response
│           │   ├── antenna.py                # Esquemas de entrada/salida para antenas
│           │   ├── auth.py                   # Esquemas de login, perfil y tokens
│           │   ├── profile.py                # Esquemas de perfiles topográficos y elevación
│           │   ├── radio.py                  # Esquemas de radios y matrices de sensibilidad
│           │   ├── report.py                 # Esquemas de generación de reportes y BOM
│           │   └── rf.py                     # Esquemas de presupuesto RF, Multihop y Multipunto (PMP)
│           └── endpoints/                    # Controladores HTTP delgados
│               ├── antennas.py               # CRUD de catálogo de antenas
│               ├── auth.py                   # Endpoints de autenticación, OAuth callback y usuarios
│               ├── canopy.py                 # Consulta de dosel vegetal y diagnóstico de caché
│               ├── catalog.py                # Semilla de datos y resúmenes de catálogo
│               ├── elevation.py              # Perfiles de elevación topográfica
│               ├── geo.py                    # Cálculos geodésicos puros y zonas de Fresnel
│               ├── import_export.py          # Cargas masivas, importación KMZ y extracción de datasheets
│               ├── radios.py                 # CRUD de catálogo de radios
│               ├── report.py                 # Descarga de reportes PDF y paquetes KMZ 3D
│               └── rf.py                     # Cálculo de Link Budget (PTP, Cadena Multi-salto y PMP)
│
├── frontend/                                 # Frontend Web SPA (React + TypeScript + Vite)
│   ├── package.json                          # Dependencias Node.js y scripts de compilación
│   ├── vite.config.ts                        # Configuración de Vite, proxy y optimizaciones
│   ├── tsconfig.json                         # Configuración estricta de TypeScript
│   └── src/
│       ├── App.tsx                           # Orquestador principal, guardias de sesión y layout
│       ├── main.tsx                          # Punto de entrada de la aplicación React
│       ├── style.css                         # Estilos globales y utilidades de Tailwind CSS
│       ├── types.ts                          # Definición de interfaces y tipos TypeScript compartidos
│       │
│       ├── components/                       # Componentes compartidos y contenedores principales
│       │   ├── ui/                           # Átomos UI Reutilizables (Patrón Atomic Design)
│       │   │   ├── Button.tsx                # Botón unificado ('primary' | 'secondary' | 'danger', isLoading)
│       │   │   ├── Input.tsx                 # Campo de texto/número ('solid' | 'ghost', mono, estados focus)
│       │   │   ├── Select.tsx                # Lista desplegable estandarizada para opciones tipadas
│       │   │   ├── Badge.tsx                 # Insignias de estado ('success', 'danger', 'warning', 'neutral')
│       │   │   ├── Modal.tsx                 # Contenedor genérico de modales con backdrop-blur y cierre
│       │   │   └── index.ts                  # Barril de exportación de componentes atómicos
│       │   ├── EquipmentPanel.tsx            # Panel de configuración y selección de radios/antenas
│       │   ├── KmzImportModal.tsx            # Modal de importación de archivos Google Earth KMZ
│       │   ├── LinkHeader.tsx                # Barra de control de sitios A/B/PMP y pegado inteligente
│       │   ├── LoginPage.tsx                 # Vista de autenticación con Google Workspace y contraseña
│       │   ├── SearchableSelect.tsx          # Selector buscable para catálogo de equipos
│       │   └── SetPasswordModal.tsx          # Modal de configuración de contraseña en primer ingreso
│       │
│       ├── features/                         # Módulos de Dominio (Feature-Sliced Design - FSD)
│       │   ├── catalog/                      # Feature: Biblioteca y Catálogo de Equipos RF
│       │   │   ├── components/               # CatalogManager, CatalogTable, CatalogModal, Formularios
│       │   │   ├── hooks/                    # useCatalogManager: gestión de inventario, ingesta y paginación
│       │   │   └── index.ts                  # Exportación pública del módulo catalog
│       │   ├── profile/                      # Feature: Gráfico de Perfil Topográfico
│       │   │   ├── components/               # ProfileChart y ProfileChartHeader
│       │   │   ├── hooks/                    # useProfileChart: navegación, extensiones periféricas y eventos
│       │   │   ├── utils/                    # chartConfigBuilder: constructor puro de trazas y layout Plotly
│       │   │   └── index.ts                  # Exportación pública del módulo profile
│       │   ├── report/                       # Feature: Generación y Personalización de Reportes
│       │   │   ├── components/               # ReportModal, ReportProjectForm, ReportBomTable, Previews
│       │   │   ├── hooks/                    # useReportModal: descarga de PDF/KMZ y gestión de BOM
│       │   │   └── index.ts                  # Exportación pública del módulo report
│       │   ├── obstacles/                    # Feature: Editor de Obstáculos y Estructuras
│       │   │   ├── components/               # ObstacleEditor, ObstacleSummaryBar, Modales y Exclusiones
│       │   │   ├── hooks/                    # useObstacleEditor: gestión de alturas, árboles y edificios 2.5D
│       │   │   └── index.ts                  # Exportación pública del módulo obstacles
│       │   └── map/                          # Feature: Cartografía y Visualización Geoespacial
│       │       ├── components/               # SiteMap con capas satelitales, pines y trazado de vanos
│       │       └── index.ts                  # Exportación pública del módulo map
│       │
│       ├── store/                            # Gestión del Estado Global (Zustand)
│       │   ├── useAuthStore.ts               # Estado de autenticación corporativa y token JWT
│       │   ├── useLinkStore.ts               # Estado global del enlace (persistencia localStorage)
│       │   ├── useThemeStore.ts              # Selector de tema (claro / oscuro)
│       │   ├── slices/                       # Rebanadas modulares de estado (cálculos, equipos, obstáculos)
│       │   └── types/                        # Tipos internos del store Zustand
│       │
│       ├── services/                         # Servicios de Comunicación
│       │   └── api.ts                        # Cliente Axios con interceptores de autorización Bearer
│       │
│       └── utils/                            # Utilidades del Cliente
│           ├── coordinateParser.ts           # Parser omnívoro de coordenadas (DMS, decimal, grados)
│           ├── coordinates.ts                # Operaciones de formateo de coordenadas
│           └── towerOptimizer.ts             # Algoritmo de sugerencia de altura óptima de torres
│
└── README.md                                 # Guía oficial de instalación, configuración y arquitectura
```

---

## 👥 Créditos

Desarrollado para **ANSCOMUNICACIONES S.A.S. — GRUPO ANS**  
Repositorio oficial: [Simulador-Ans-V-5.5.5 en GitHub](https://github.com/PedroSuarez1402/Simulador-Ans-V-5.5.5)
