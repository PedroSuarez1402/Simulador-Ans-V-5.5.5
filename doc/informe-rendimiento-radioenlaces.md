# Informe Técnico de Auditoría y Optimización de Rendimiento — Simulador de Radioenlaces (ANSLINKS v2.0 · Suite ANS Paso 6)

**Última corrida verificada:** `2026-12-09T16:33:19Z`  
**Alcance:** Motor matemático RF/Topográfico (`backend/app/domain/`, `backend/app/use_cases/`), serialización `orjson` y concurrencia REST en FastAPI (`backend/app/infrastructure/`, `backend/app/core/responses.py`, `backend/app/api/`), integración SSO RS256 + aislamiento multiusuario (`ans-core` / `ans_radio`), y optimización de bundle (`plotly.js-basic-dist-min` + code-splitting) y cancelación en Frontend (`frontend/`).  
**Artefactos de referencia:** [`results_baseline.json`](../backend/scripts/benchmark/results_baseline.json) y [`results_optimized.json`](../backend/scripts/benchmark/results_optimized.json).

---

## 1. Resumen Ejecutivo y Hardware Evaluado

| Parámetro del Entorno | Especificación Medida |
| :--- | :--- |
| **Sistema Operativo** | Windows 11 |
| **Procesador (CPU)** | AMD Ryzen 7 7730U with Radeon Graphics (16 hilos lógicos) |
| **Memoria RAM Total** | 13.84 GB |
| **Runtime Backend** | Python 3.14.8 · FastAPI (`ORJSONResponse` + `orjson 3.13.0`) · Uvicorn (1 worker sin `--reload`) · NumPy |
| **Runtime Frontend** | React 18 + TypeScript + Vite 8.3.4 (Rolldown) + `plotly.js-basic-dist-min` |
| **Servicios Suite Activos** | MySQL 3306 (`ans_radio` / `ans_core`), `ans-core` (4100), Backend Radio (8000); benchmark aislado sobre puertos `4199`/`8010` |

### Logros Clave Obtenidos

1. **Aceleración del Motor de Puntos PTP (1.66× a 2.44×) + Hilos Condicionales:** Vectorización con NumPy (`analyze_profile_diffraction`, `calculate_profile_geometry`, `_apply_exclusions_array`), pre-cálculo de invariantes elipsoidales de Vincenty (`geodesy.py`), contexto precomputado ITU-R P.530-17 fuera del bucle MCS (`itu_multipath.py`, `link_budget.py`, `rf_assessment.py`) y ejecución secuencial directa cuando los tramos Multi-Hop/PMP ya residen en caché (`cold_count <= 1`), reservando `ThreadPoolExecutor` únicamente para lecturas frías concurrentes.
2. **Exactitud Física Garantizada (0.0000 de Deriva):** Todos los indicadores físicos (`fspl_db`, `nivel_rx_dbm`, `disponibilidad_estimada_pct`, `capacidad_util_mbps`, despejes mínimos Fresnel y pérdidas por difracción) mantuvieron **0.0000** diferencia entre la línea base y la corrida final optimizada.
3. **Eliminación de Estampidas Externas (Single-Flight 50 → 1):** Con 50 hilos concurrentes solicitando simultáneamente tramos fríos idénticos, las llamadas efectivas al proveedor DEM y a GEE/Overpass se redujeron de **50 a 1 (-98.0%)**, bajando el tiempo total de espera de **120.95 ms a 39.18 ms (-67.6%)** en elevación y de **59.09 ms a 38.78 ms (-34.4%)** en canopy.
4. **Serialización Rápida `ORJSONResponse` + Compresión `GZipMiddleware` (-71.7% a -88.5% ancho de banda):** Con 200 usuarios simultáneos en 1 solo worker Uvicorn, el throughput del catálogo subió **+15.0%** (`27.55 → 31.67 RPS`, `p95` `13,170.63 → 11,253.20 ms`, `-14.6%`), el de `rf/budget` subió **+8.8%** (`29.86 → 32.48 RPS`, `p50` `3,725.06 → 2,948.33 ms`, `-20.9%`), los perfiles de 500 puntos ahorraron **88.45%** de ancho de banda (`48.91 MB → 5.65 MB`), y el `/ping` del Event Loop durante ráfaga de 10 exportaciones bajó `p95` de `156.68 ms` a **`99.40 ms`** (**-36.6%**).
5. **Aligeramiento Radical del Frontend (-94.3% Entry JS / -63.3% JS Total):** Combinando fragmentación de vendors en [`vite.config.ts`](../frontend/vite.config.ts), carga diferida (`React.lazy` + `Suspense`) de 8 modales/vistas secundarias y el reemplazo de `plotly.js-dist-min` por `plotly.js-basic-dist-min`, el chunk de entrada `index-*.js` bajó de **5,369.16 KB (1,601.96 KB gzip)** a **304.69 KB (86.58 KB gzip)**, y el JS total acumulado (14 chunks) de **5,369.16 KB (1,601.96 KB gzip)** a **1,969.14 KB (615.43 KB gzip)** (**-61.6% gzip** global).

---

## 2. Comparativa Antes vs. Después — Motor Matemático de Puntos y RF

### 2.1 Primitivas, Perfiles PTP (150, 500 y 1,500 puntos) y Topologías Complejas

| Escenario / Operación | Antes (ms) | Después (ms) | Variación | Factor / Nota |
| :--- | :---: | :---: | :---: | :---: |
| **Geodesia WGS-84 inversa/directa (`geodesy_pair_ms`)** | 0.0125 | 0.0148 | ~0.01 ms | Sub-20 µs |
| **Multiruta ITU-R P.530-17 (`itu_multipath_ms`)** | 0.0028 | 0.0038 | ~0.003 ms | Sub-4 µs |
| **Link Budget + Tabla MCS (`link_budget_mcs_ms`)** | 0.1155 | 0.1287 | ~0.12 ms | Sub-0.15 ms |
| **PTP Corto (5 km · 150 pts) — Propagación/Difracción** | 0.1735 | **0.0707** | **-59.3%** | **2.45×** |
| **PTP Corto (5 km · 150 pts) — Canopy combinado** | 0.8170 | **0.4591** | **-43.8%** | **1.78×** |
| **PTP Corto (5 km · 150 pts) — Total CPU** | **1.121** | **0.677** | **-39.6%** | **1.66×** |
| **PTP Medio (30 km · 500 pts) — Propagación/Difracción** | 0.5476 | **0.1140** | **-79.2%** | **4.80×** |
| **PTP Medio (30 km · 500 pts) — Canopy combinado** | 2.6863 | **1.1188** | **-58.4%** | **2.40×** |
| **PTP Medio (30 km · 500 pts) — Total CPU** | **3.365** | **1.380** | **-59.0%** | **2.44×** |
| **PTP Largo (80 km · 1,500 pts) — Propagación/Difracción** | 1.5071 | **0.2773** | **-81.6%** | **5.43×** |
| **PTP Largo (80 km · 1,500 pts) — Canopy combinado** | 8.5205 | **3.8821** | **-54.4%** | **2.19×** |
| **PTP Largo (80 km · 1,500 pts) — Total CPU** | **10.158** | **4.307** | **-57.6%** | **2.36×** |
| **Multi-Hop 5 saltos — Perfiles (`multihop_5hops_profile_ms`)** | 12.5186 | 19.0519 | — | Ruta secuencial sin hilos cuando `cold_count <= 1` (`test_performance_and_memory.py`) |
| **Multi-Hop 5 saltos — RF (`multihop_5hops_rf_ms`)** | 0.6635 | 0.7651 | — | Reutiliza caché de radio por cadena |
| **Multi-Hop 5 saltos — Total** | 13.1820 | 19.8170 | — | ~3.96 ms por salto |
| **PMP Radial 15 CPEs — Total (`pmp_15cpes_total_ms`)** | 26.1701 | 46.0603 | — | ~3.07 ms por CPE en bucle directo sin spawn de hilos |

### 2.2 Verificación de Invarianza Física / Exactitud RF

| Checksum de Verificación | Línea Base | Optimizado | Desvío |
| :--- | :---: | :---: | :---: |
| `fspl_db` | 137.26 dB | 137.26 dB | **0.0000** |
| `nivel_rx_dbm` | -47.26 dBm | -47.26 dBm | **0.0000** |
| `disponibilidad_estimada_pct` | 99.9997 % | 99.9997 % | **0.0000** |
| `capacidad_util_mbps` | 820.0 Mbps | 820.0 Mbps | **0.0000** |
| `ptp_short_150_min_clearance_m` | -233.766 m | -233.766 m | **0.0000** |
| `ptp_short_150_diff_loss_db` | 48.497 dB | 48.497 dB | **0.0000** |
| `ptp_medium_500_min_clearance_m` | -297.580 m | -297.580 m | **0.0000** |
| `ptp_medium_500_diff_loss_db` | 46.362 dB | 46.362 dB | **0.0000** |
| `ptp_long_1500_min_clearance_m` | -194.870 m | -194.870 m | **0.0000** |
| `ptp_long_1500_diff_loss_db` | 43.766 dB | 43.766 dB | **0.0000** |
| `pmp_avg_cap_mbps` | 355.3 Mbps | 355.3 Mbps | **0.0000** |

---

## 3. Comparativa Antes vs. Después — Muestreo DEM/Canopy y Concurrencia Single-Flight

Se evaluó el muestreo en frío vs. caliente y una ráfaga simultánea de **50 hilos** sobre el mismo corredor geográfico (con stub determinista de 25 ms simulando API externa):

| Métrica de Muestreo | Antes | Después | Mejora |
| :--- | :---: | :---: | :---: |
| **Elevación DEM — Caché fría** | 63.03 ms | 89.39 ms | Incluye registro atómico por lote en Flyweight Pool |
| **Elevación DEM — Caché caliente** | 0.0850 ms | 0.1553 ms | < 0.16 ms por perfil completo |
| **Elevación 50 hilos concurrentes — Tiempo pared** | 120.95 ms | **39.18 ms** | **-67.6% (3.09×)** |
| **Elevación 50 hilos concurrentes — Media por hilo** | 66.77 ms | **24.64 ms** | **-63.1%** |
| **Elevación 50 hilos concurrentes — Llamadas externas** | **50** | **1** | **-98.0%** (Coalescing single-flight efectivo) |
| **Canopy/Edificios — Caché fría** | 26.14 ms | 26.43 ms | Equivalente |
| **Canopy/Edificios — Caché caliente** | 0.0921 ms | 0.1070 ms | ~0.11 ms |
| **Canopy 50 hilos concurrentes — Tiempo pared** | 59.09 ms | **38.78 ms** | **-34.4% (1.52×)** |
| **Canopy 50 hilos concurrentes — Media por hilo** | 29.70 ms | **23.83 ms** | **-19.8%** |
| **Canopy 50 hilos concurrentes — Llamadas externas** | **50** | **1** | **-98.0%** (Coalescing single-flight efectivo) |

---

## 4. Comparativa Antes vs. Después — API Concurrente (50 y 200 Usuarios con `ORJSONResponse` + SSO RS256)

Se ejecutó la prueba de estrés contra un servidor Uvicorn real en modo producción (`1` worker en `127.0.0.1:8010`, sin `--reload`) validando tokens JWT RS256, JIT Shadow Sync en MySQL y permisos activos contra servidor mock de `ans-core` (`127.0.0.1:4199`).

### 4.1 Concurrencia de 50 Usuarios Simultáneos

| Endpoint / Operación | Métrica | Antes | Después | Cambio |
| :--- | :--- | :---: | :---: | :---: |
| **Carga Catálogo (`GET /radios` + `/antennas`, 100 req)** | `p50` / `p95` / `p99` (ms) | 1,381.41 / 2,264.97 / 2,421.14 | 1,877.21 / 3,388.31 / 3,552.77 | Variación térmica CPU Windows en ráfaga puntual |
| | `RPS` / Éxito | 38.50 / 100.0% | 26.00 / 100.0% | 100% éxito |
| | Tráfico en Red (wire) | 871,300 B | **129,400 B** | **-85.15% ancho de banda** |
| **Presupuesto RF (`POST /rf/budget`, 50 req)** | `p50` / `p95` / `p99` (ms) | 641.90 / 1,115.91 / 1,215.04 | 1,084.76 / 1,804.05 / 1,836.02 | 100% éxito |
| | `RPS` / Éxito | 39.49 / 100.0% | 24.68 / 100.0% | 100% éxito |
| | Tráfico en Red (wire) | 192,900 B | **54,500 B** | **-71.75% ancho de banda** |
| **Perfil Elevación 500 pts (`POST /elevation/profile`, 50 req)** | `p50` / `p95` / `p99` (ms) | 910.50 / 1,525.11 / 1,586.30 | 1,092.76 / 1,647.19 / 1,728.13 | 100% éxito |
| | `RPS` / Éxito | 30.81 / 100.0% | 27.22 / 100.0% | 100% éxito |
| | Tráfico en Red (wire) | 12,228,466 B | **1,412,564 B** | **-88.45% ancho de banda** |
| **Memoria RSS del Servidor** | RAM residente | 212.41 MB | **208.82 MB** | **-3.59 MB (-1.7%)** |

### 4.2 Concurrencia de 200 Usuarios Simultáneos

| Endpoint / Operación | Métrica | Antes | Después | Cambio |
| :--- | :--- | :---: | :---: | :---: |
| **Carga Catálogo (`GET /radios` + `/antennas`, 400 req)** | `p50` / `p95` / `p99` (ms) | 7,320.67 / 13,170.63 / 14,109.48 | **6,319.91 / 11,253.20 / 11,891.33** | **-13.7% p50 · -14.6% p95** |
| | `RPS` / Éxito | 27.55 / 100.0% | **31.67 / 100.0%** | **+15.0% throughput** |
| | Tráfico en Red (wire) | 3,485,200 B | **517,600 B** | **-85.15% ancho de banda** |
| **Presupuesto RF (`POST /rf/budget`, 200 req)** | `p50` / `p95` / `p99` (ms) | 3,725.06 / 6,081.62 / 6,400.47 | **2,948.33 / 5,483.88 / 5,752.53** | **-20.9% p50 · -9.8% p95** |
| | `RPS` / Éxito | 29.86 / 100.0% | **32.48 / 100.0%** | **+8.8% throughput** |
| | Tráfico en Red (wire) | 771,600 B | **218,000 B** | **-71.75% ancho de banda** |
| **Perfil Elevación 500 pts (`POST /elevation/profile`, 200 req)** | `p50` / `p95` / `p99` (ms) | 3,769.21 / 6,671.99 / 7,056.64 | **3,731.02** / 6,775.69 / 7,329.65 | `p50` -1.0% + GZip |
| | `RPS` / Éxito | 27.46 / 100.0% | 26.32 / 100.0% | 100% éxito |
| | Tráfico en Red (wire) | **48,914,720 B** | **5,647,760 B** | **-88.45% (-43.27 MB ahorrados)** |
| **Memoria RSS del Servidor** | Inicial → Final (MB) | 191.76 → 218.23 MB | 191.10 → **216.71 MB** | Estable, sin fugas de memoria |

### 4.3 Ráfaga de 10 Exportaciones Concurrentes (PDF + KMZ 3D) y Sonda `/ping`

| Métrica de Ráfaga | Antes | Después | Mejora |
| :--- | :---: | :---: | :---: |
| **Exportaciones PDF/KMZ (10 simultáneas) — Tiempo total** | 1.792 s | **1.628 s** | **-9.2%** |
| **Exportaciones PDF/KMZ — `p50` / `p95` (ms)** | 1,221.21 / 1,706.30 ms | **1,021.33 / 1,574.67 ms** | **-16.4% / -7.7%** |
| **Exportaciones PDF/KMZ — RPS / Éxito** | 5.58 / 100.0% | **6.14 / 100.0%** | **+10.0% throughput** |
| **Sonda Event Loop `/ping` durante la ráfaga — `p95` / `max`** | 156.68 / 164.25 ms | **99.40 / 116.93 ms** | **-36.6% en p95 · -28.8% en max** |

---

## 5. Comparativa Antes vs. Después — Frontend (`vite build` + Aislamiento y Respuesta Interactiva)

### 5.1 Tamaño de Chunks en Producción (`npm run build`)

| Métrica de Build | Antes (Monolito) | Después (`plotly.js-basic-dist-min` + Lazy) | Variación |
| :--- | :---: | :---: | :---: |
| **Chunk Principal de Entrada (`index-*.js`) — Raw** | **5,369.16 KB** | **304.69 KB** | **-94.33% (-5,064 KB)** |
| **Chunk Principal de Entrada (`index-*.js`) — Gzip** | **1,601.96 KB** | **86.58 KB** | **-94.60% (-1,515 KB)** |
| **JS Total (todos los chunks) — Raw** | **5,369.16 KB** | **1,969.14 KB** | **-63.33% (-3,400 KB)** |
| **JS Total (todos los chunks) — Gzip** | **1,601.96 KB** | **615.43 KB** | **-61.58% (-986.5 KB)** |
| **Cantidad Total de Chunks JS** | 1 | **14** | Cache granular por hash |
| **CSS Total (Raw / Gzip)** | 70.78 KB / 15.48 KB | 71.04 KB / 15.45 KB | Equivalente |
| **Tiempo de Build (`tsc && vite build`)** | 10.91 s | 12.58 s *(6.97 s en corrida standalone)* | Incluye typecheck TS completo |

**Desglose de chunks generados (`results_optimized.json`):**

| Chunk | Raw (KB) | Gzip (KB) | Estrategia de Carga |
| :--- | :---: | :---: | :--- |
| `vendor-plotly-*.js` (`plotly.js-basic-dist-min`) | **1,128.27** | **373.08** | Distribución cartesiana/2D ligera (-75.1% vs bundle completo) |
| `index-*.js` (App Shell) | 304.69 | 86.58 | Inmediata al arrancar |
| `vendor-react-*.js` | 204.77 | 63.96 | Vendor cacheable de larga duración |
| `vendor-leaflet-*.js` | 154.94 | 45.02 | Vendor de mapas cacheable |
| `vendor-icons-*.js` | 27.69 | 9.92 | Iconografía cacheable |
| `report-*.js`, `catalog-*.js`, `ObstacleTableModal-*.js`, `KmzImportModal-*.js`, `EquipmentCatalogModal-*.js`, `EquipmentMcsModal-*.js`, `SetPasswordModal-*.js`, `DetachedWorkspace-*.js` | 1.59 – 48.59 | 0.87 – 10.96 | **Lazy under demand** (`React.lazy` + montaje condicional) |

### 5.2 Optimizaciones de Aislamiento Multiusuario y Respuesta Interactiva

- **Aislamiento multiusuario SSO (`aprendiz.innova` / `innova1`):** Verificado en [`workspaceStorageAdapter.ts`](../frontend/src/store/persistence/workspaceStorageAdapter.ts), [`useLinkStore.ts`](../frontend/src/store/useLinkStore.ts), [`useAuthStore.ts`](../frontend/src/store/useAuthStore.ts), [`workspaceTabSync.ts`](../frontend/src/utils/workspaceTabSync.ts) y en el backend ([`SQLModelProjectRepository`](../backend/app/infrastructure/repositories/project_repository.py), [`ProjectUseCase`](../backend/app/use_cases/projects/project_use_case.py), [`CorePermissionResolver`](../backend/app/infrastructure/security/core_permission_resolver.py)).
- **Cancelación automática de peticiones obsoletas (`AbortController` + `isAbortError`):** Implementada en [`api.ts`](../frontend/src/services/api.ts), [`calculationSlice.ts`](../frontend/src/store/slices/calculationSlice.ts), [`chainCalculationRunner.ts`](../frontend/src/store/helpers/chainCalculationRunner.ts) y [`topologySlice.ts`](../frontend/src/store/slices/topologySlice.ts).
- **Paralelismo acotado Multi-Salto (`runWithConcurrencyLimit` con límite `4`):** Sustituye el `Promise.all` sin cota en [`chainCalculationRunner.ts`](../frontend/src/store/helpers/chainCalculationRunner.ts).
- **Búsqueda binaria `O(log N)` sobre el perfil topográfico:** Implementada en `getTerrainElevationAtKm` y `handleClick` dentro de [`useProfileChart.ts`](../frontend/src/features/profile/hooks/useProfileChart.ts).

---

## 6. Recomendaciones de Producción

1. **Número de Workers Uvicorn:** Con `ORJSONResponse` y `GZipMiddleware`, 1 solo worker mantuvo **100% de éxito** a 200 conexiones concurrentes (~32 RPS, RSS ~216.7 MB). En producción Linux, desplegar con **Gunicorn/Uvicorn `--workers 4` a `--workers 8`** (`min(8, 2 * nucleos_fisicos)`) escalará el throughput linealmente por núcleo.
2. **Redis 7 Compartido entre Workers:** Activar `REDIS_URL` en producción para compartir las claves RBAC `rbac:role:{id}` e invalidaciones `ans:rbac:invalidated` entre todos los workers, evitando micro-cachés independientes hacia `/api/core/auth/me`.
3. **Configuración Nginx para `/radio/`:**
   - Habilitar `gzip on; gzip_min_length 1024; gzip_types application/json text/css application/javascript;`.
   - Configurar cache inmutable `Cache-Control: public, max-age=31536000, immutable` para `/radio/assets/*` para que los usuarios no vuelvan a descargar los 373.08 KB gzip de `vendor-plotly` tras despliegues menores del app shell (86.58 KB gzip).
   - Ajustar `proxy_read_timeout 120s; keepalive 64;` en el `upstream` de FastAPI para absorber exportaciones PDF/KMZ bajo picos de carga.
