# Persistencia de Datos y Arquitectura Multiusuario — Simulador de Radioenlaces (ANSLINKS v2 · Cloud-First SaaS)

**Última actualización:** 2026-12-09
**Para quién es este documento:** cualquier persona del equipo (técnica o no) que necesite entender **dónde se guarda la información**, **cómo se evita que los datos de un usuario se mezclen con los de otro**, **cómo se protegen los cambios simultáneos** y **por qué la plataforma está lista para operar como servicio comercial (SaaS)**.

> 💡 **En una frase:** cada usuario tiene su propio "cajón" en la nube identificado por un código inmutable y un UUID público. La aplicación comprueba en cada paso quién eres, guarda cualquier topología completa de forma ligera en MySQL y protege tu trabajo contra sobrescrituras accidentales.

---

## Índice

1. [¿Por qué importa esto?](#1-por-qué-importa-esto)
2. [La idea general explicada con una analogía](#2-la-idea-general-explicada-con-una-analogía)
3. [El estándar Cloud-First con Borrador Local](#3-el-estándar-cloud-first-con-borrador-local)
4. [Modelo Híbrido Relacional + JSON y la Regla de Ligereza](#4-modelo-híbrido-relacional--json-y-la-regla-de-ligereza)
5. [¿Cómo sabe la aplicación quién eres? Identidad inmutable `core_user_id`](#5-cómo-sabe-la-aplicación-quién-eres-identidad-inmutable-core_user_id)
6. [API en dos velocidades y control de concurrencia optimista](#6-api-en-dos-velocidades-y-control-de-concurrencia-optimista)
7. [¿Cómo se separan los usuarios y se evita que dos proyectos se mezclen?](#7-cómo-se-separan-los-usuarios-y-se-evita-que-dos-proyectos-se-mezclen)
8. [El navegador también separa a los usuarios](#8-el-navegador-también-separa-a-los-usuarios)
9. [Permisos: no todos pueden hacer todo](#9-permisos-no-todos-pueden-hacer-todo)
10. [Qué es privado y qué es compartido](#10-qué-es-privado-y-qué-es-compartido)
11. [Cómo se comprobó que funciona (pruebas)](#11-cómo-se-comprobó-que-funciona-pruebas)
12. [Cómo se llegó aquí: historia de los cambios](#12-cómo-se-llegó-aquí-historia-de-los-cambios)
13. [Pensando en vender la aplicación: hoja de ruta comercial](#13-pensando-en-vender-la-aplicación-hoja-de-ruta-comercial)
14. [Guía rápida para desarrolladores: reglas que no se pueden romper](#14-guía-rápida-para-desarrolladores-reglas-que-no-se-pueden-romper)
15. [Mapa de archivos importantes](#15-mapa-de-archivos-importantes)
16. [Preguntas frecuentes](#16-preguntas-frecuentes)

---

## 1. ¿Por qué importa esto?

El simulador nació como una herramienta interna, pero su arquitectura está pensada para **comercializarse como plataforma SaaS (Software as a Service)** para múltiples empresas clientes, integrada a **Suite ANS (`ans-core`)**. Una plataforma comercial debe garantizar cuatro promesas:

| Promesa al cliente | Qué significa en la práctica |
| :--- | :--- |
| **Tus proyectos viajan contigo** | Inicias sesión desde cualquier computador y encuentras tus diseños completos en la nube (**Cloud-First**). |
| **Tus datos son solo tuyos** | Nadie más puede ver, modificar, duplicar ni borrar tus proyectos (aislamiento estricto con rutas por **UUID**). |
| **No pierdes cambios por descuido** | Si dejas un proyecto abierto en dos computadores, el sistema evita que un guardado viejo pise al más reciente (**concurrencia optimista**). |
| **Tu cuenta resiste cambios corporativos** | Si tu empresa cambia de dominio o corrige tu correo en `ans-core`, sigues viendo tus proyectos gracias al identificador inmutable **`core_user_id`**. |

---

## 2. La idea general explicada con una analogía

Imagina un **edificio moderno de casilleros inteligentes**:

- 🏢 **El edificio** es la base de datos MySQL (`ans_radio`).
- 🪪 **La recepción** es **Suite ANS (`ans-core`)**. Allí inicias sesión una sola vez y recibes tu **carné digital** (token RS256) con un número de socio **inmutable** (`core_user_id`), que no cambia aunque algún día cambies de correo.
- 🔑 **Tu casillero** está marcado con tu ID local (`user_id`), enlazado a ese número de socio.
- 📁 **Cada carpeta** dentro de tu casillero tiene una etiqueta secreta aleatoria (**`uuid`**) en lugar de un número consecutivo `1, 2, 3...`, así nadie puede adivinar cuántas carpetas existen ni intentar abrir la carpeta `#15`.
- 🏷️ **La carátula vs. el interior:** por fuera cada carpeta tiene una etiqueta con su nombre, tipo de red (`PTP`, `MULTIHOP` o `PMP`), cantidad de sitios y distancia total. Cuando miras la lista de tus carpetas, el encargado solo lee las carátulas (es rapidísimo); solo abre el interior (`design_payload`) cuando decides editar una carpeta específica.
- ✍️ **Control de edición:** cada carpeta lleva un número de revisión (`version`: 1, 2, 3…). Si abriste la revisión `1` en casa y luego en la oficina la guardaste (subió a `2`), cuando vuelvas a casa e intentes guardar sobre la `1`, el encargado te avisa (`409 Conflict`) antes de dejarte borrar lo que hiciste en la oficina.

```mermaid
flowchart LR
    U["👤 Usuario"] -->|"1. Inicia sesión"| P["🪪 Portal Suite ANS (ans-core)"]
    P -->|"2. Token RS256 con sub inmutable (core_user_id)"| U
    U -->|"3. Pide proyectos + cookie SSO"| B["👮 Backend Radio Enlaces"]
    B -->|"4. Verifica firma RS256 y permisos"| P
    B -->|"5. Resuelve user_id vía core_user_id"| DB[("🏢 MySQL ans_radio")]
    DB -->|"6. Devuelve SOLO lo suyo (por UUID)"| B
    B --> U
```

---

## 3. El estándar Cloud-First con Borrador Local

En el simulador conviven **tres capas de almacenamiento**, cada una con un rol claro:

| Lugar | Rol en el estándar Cloud-First | Qué guarda |
| :--- | :--- | :--- |
| **1. Base de datos MySQL (`ans_radio`)** | 🏆 **Fuente oficial de verdad** | Proyectos completos (PTP, Multi-Hop y PMP), usuarios espejo y catálogos. Disponible desde cualquier computador. |
| **2. Navegador (`localStorage`)** | 🛟 **Colchón temporal anti-caídas** | El borrador automático del lienzo mientras editas, antes de confirmar cambios en la nube. Separado por usuario. |
| **3. Archivos `.ansp`** | 🎒 **Copia portátil** | Exportación/importación manual en JSON (`ANSLINKS_PROJECT` v2.1) para respaldos locales o intercambio fuera de la plataforma. |

```mermaid
flowchart TB
    subgraph Navegador["🖥️ Navegador del usuario"]
        L["Lienzo de trabajo (memoria)"]
        LS["Colchón localStorage (borrador anti-caídas por usuario)"]
        F["Archivo .ansp (respaldo portátil)"]
    end
    subgraph Nube["☁️ Servidor (Fuente oficial de verdad)"]
        API["Backend FastAPI (/api/v1/projects)"]
        DB[("MySQL ans_radio")]
    end
    L <-->|"guardado automático temporal"| LS
    L <-->|"exportar / importar manual"| F
    L <-->|"guardar / abrir oficial (UUID + versión)"| API
    API <--> DB
```

---

## 4. Modelo Híbrido Relacional + JSON y la Regla de Ligereza

Antes, la tabla `projects` solo tenía columnas planas para un enlace sencillo `Sitio A – Sitio B`. Eso no alcanzaba para cadenas Multi-Salto, sectores Punto-Multipunto (PMP), equipos distintos por salto ni obstáculos manuales.

Ahora cada proyecto en MySQL usa un **modelo híbrido en dos partes** (ver [project.py](../backend/app/infrastructure/database/models/project.py)):

### 4.1 Cabecera relacional indexada (metadatos rápidos + Multi-Tenant)

Son columnas normales de SQL, indexadas para listar y filtrar en milisegundos:

| Columna | Para qué sirve |
| :--- | :--- |
| `uuid` | Identificador público único (ej. `7b9a...`) usado en todas las rutas `/api/v1/projects/{uuid}`. Oculta el `id` numérico interno para no revelar cuántos proyectos hay en el sistema. |
| `user_id` | Dueño actual del proyecto (llave foránea a `users.id`, indexada). |
| `organization_id` | Columna opcional indexada sembrada para agrupar proyectos por **empresa cliente (Tenant)** en la siguiente etapa comercial B2B, sin romper la operación individual actual. |
| `nombre` | Nombre del proyecto, único **por usuario** (`uq_projects_user_nombre`). |
| `descripcion` | Notas o referencia del cliente. |
| `topology_mode` | Clasificación automática: `PTP`, `MULTIHOP` o `PMP`. |
| `site_count` / `link_count` | Cantidad de sitios/nodos y cantidad de enlaces/saltos calculados desde el diseño. |
| `frecuencia_ghz` | Frecuencia principal en GHz. |
| `distancia_total_km` | Distancia geodésica acumulada WGS-84 de todos los saltos o CPEs (km). |
| `schema_version` | Versión del formato de diseño (actualmente `"2.1"`, alineada con `.ansp`). |
| `version` | Contador entero (`1, 2, 3...`) para el control de concurrencia optimista. |
| `created_at` / `updated_at` | Marcas de tiempo UTC (con índice compuesto `(user_id, updated_at)` para ordenar instantáneamente). |

> **Sincronización automática:** Cada vez que creas o modificas un proyecto, el dominio puro ([project_design.py](../backend/app/domain/project_design.py)) recalcula `topology_mode`, `site_count`, `link_count` y las distancias geodésicas WGS-84 a partir del diseño real. La cabecera nunca queda desfasada.

### 4.2 Cuerpo estructurado (`design_payload` en columna `JSON`)

Guarda **únicamente la configuración pura** del diseño:
- Topología completa: sitios, nodos y saltos Multi-Hop, o estación base (`pmpAp`) y suscriptores (`pmpCpes`) en PMP.
- Selección de radios y antenas por enlace o salto, incluyendo **snapshots de fabricante y modelo** para seguir reconociendo el equipo si cambian los IDs de catálogo.
- Parámetros RF (`freqGhz`, `txPowerDbm`, `channelMhz`, `factorK`, `additionalLossesDb`, etc.).
- Obstáculos manuales, zonas de exclusión y ajustes puntuales de árboles/edificios por salto.

### 4.3 La Regla de Ligereza (qué NO entra a MySQL)

Para mantener la base de datos rápida, económica y liviana, el validador ([project_design.py](../backend/app/api/v1/schemas/project_design.py)) **rechaza con error `422`** cualquier intento de guardar datos pesados derivados o imágenes:

- ❌ No se guardan arreglos de puntos DEM crudos (`puntos`, `profile`, `chainProfile`, `hopProfilesByIndex`).
- ❌ No se guardan tablas calculadas de presupuesto RF (`budget`, `chainBudget`, `pmpResults`, `hopBudgetsByIndex`).
- ❌ No se guardan imágenes embebidas (`data:image/...`, `map_image`, `chart_image`).
- 📏 Límite máximo por diseño: **512 KB** de JSON puro (una red completa suele pesar apenas unos pocos kilobytes).

Al abrir un proyecto, el motor matemático recalcula los perfiles y presupuestos RF en milisegundos con base en el `design_payload` y la caché topográfica.

---

## 5. ¿Cómo sabe la aplicación quién eres? Identidad inmutable `core_user_id`

### 5.1 Un solo inicio de sesión (SSO RS256)

El simulador no gestiona contraseñas propias para entrar; confía en los **tokens JWT firmados con RS256** emitidos por **Suite ANS (`ans-core`)** (en cookie `HttpOnly` llamada `ans_access_token` o cabecera `Authorization: Bearer`).

### 5.2 Usuario espejo resiliente a cambios de correo

Antes, el usuario local en `ans_radio.users` se buscaba solo por correo electrónico. Si una empresa cliente cambiaba de dominio (`@vieja.com` → `@nueva.com`) o corregía el correo de un ingeniero, el sistema lo veía como una persona distinta y perdía el acceso a sus proyectos.

Ahora la tabla `users` ([user.py](../backend/app/infrastructure/database/models/user.py)) tiene una columna única e indexada **`core_user_id`**, que almacena el identificador inmutable (`sub` / UUID) emitido por `ans-core`.

El servicio de sincronización espejo ([shadow_user_sync.py](../backend/app/infrastructure/security/shadow_user_sync.py)) sigue este orden exacto:

```mermaid
flowchart TB
    T["Llega token SSO válido (sub = core_user_id, email)"] --> P1
    P1{"1. ¿Existe usuario local con ese core_user_id?"}
    P1 -->|"Sí"| U1["Conserva su user_id histórico.<br/>Si cambió email, nombre o foto en ans-core, los actualiza."]
    P1 -->|"No"| P2{"2. ¿Existe usuario histórico con ese email y sin core_user_id?"}
    P2 -->|"Sí (auto-vinculación)"| U2["Enlaza su core_user_id automáticamente.<br/>Conserva su user_id y todos sus proyectos."]
    P2 -->|"No"| U3["3. Crea usuario espejo nuevo (JIT)<br/>con core_user_id y email."]
```

Protecciones adicionales de identidad:
- **Caché de 5 minutos en memoria** indexada por `core_user_id`, que se invalida automáticamente si cambian el correo, el nombre o la foto en el token.
- **Candado por identidad bajo concurrencia:** evita duplicados si dos pestañas envían peticiones simultáneas al primer ingreso.
- **Detección de conflictos:** si un correo nuevo ya pertenece a otra cuenta local, o si el token presenta un desajuste entre correo y `core_user_id`, la petición se rechaza con `401`.

---

## 6. API en dos velocidades y control de concurrencia optimista

El módulo `/api/v1/projects` ([projects.py](../backend/app/api/v1/endpoints/projects.py)) está diseñado para ser rápido al listar y seguro al guardar:

### 6.1 Dos velocidades de lectura

| Operación | Endpoint | Qué consulta en MySQL | Velocidad |
| :--- | :--- | :--- | :--- |
| **Listado ligero** | `GET /api/v1/projects/` | Lee **solo las columnas de cabecera** (`uuid`, `nombre`, `topology_mode`, `site_count`, `link_count`, `distancia_total_km`, `version`, fechas…). **Excluye `design_payload` desde la consulta SQL.** Soporta `search`, `topology_mode`, `sort_by`, `sort_order`, `limit` y `offset`. | ⚡ Milisegundos, aunque tengas cientos de proyectos. |
| **Detalle completo** | `GET /api/v1/projects/{uuid}` | Lee el proyecto completo incluyendo su `design_payload`. | 📦 Se descarga solo el proyecto que vas a abrir. |
| **Creación** | `POST /api/v1/projects/` | Valida el diseño (o campos planos legacy), calcula la cabecera y crea con `version = 1`. | 🆕 Devuelve el detalle con su `uuid`. |
| **Duplicación** | `POST /api/v1/projects/{uuid}/duplicate` | Clona un proyecto propio con nuevo `uuid`, `version = 1` y nombre `"... (Copia)"` (o uno personalizado). | 📋 Ideal para probar variantes de un diseño. |
| **Eliminación** | `DELETE /api/v1/projects/{uuid}` | Borra el proyecto solo si pertenece al usuario en sesión (`204 No Content`). | 🗑️ Seguro por propietario. |

### 6.2 Control de concurrencia optimista (`version` + `expected_version`)

Imagina que abres un proyecto en tu portátil (versión `1`) y luego haces cambios desde otro computador y guardas (en el servidor sube a versión `2`). Si vuelves al portátil y guardas sin recargar, sin control de versiones borrarías en silencio el trabajo del otro computador.

Así lo evita `PUT /{uuid}` y `PATCH /{uuid}`:

1. Todo proyecto nace con `version = 1`.
2. Al guardar cambios, el cliente debe enviar `expected_version` (la versión que tenía abierta cuando empezó a editar).
3. En la base de datos se ejecuta una **actualización atómica condicional**: solo actualiza e incrementa `version = version + 1` si **el dueño coincide Y la versión en BD sigue siendo `expected_version`**.
4. Si alguien guardó antes (la BD ya va en versión `2` y tú enviaste `expected_version = 1`), el servidor **rechaza la sobrescritura con `409 Conflict`**:

```json
{
  "detail": {
    "code": "VERSION_CONFLICT",
    "message": "Conflicto de versión: enviaste versión 1, pero la versión actual en servidor es 2.",
    "current_version": 2,
    "expected_version": 1
  }
}
```

Tu trabajo previo en la nube queda **intacto**, y quien tenía la copia vieja sabe exactamente qué pasó.

---

## 7. ¿Cómo se separan los usuarios y se evita que dos proyectos se mezclen?

El aislamiento funciona en **6 capas sucesivas** —desde el token hasta las restricciones de MySQL:

```mermaid
flowchart TB
    R["Petición entrante"] --> C1
    C1["🚪 Capa 1 - Autenticación: firma RS256, vigencia y user_status"] --> C2
    C2["🚪 Capa 2 - Permisos RBAC: require_permission(...)"] --> C3
    C3["🚪 Capa 3 - Identidad local: core_user_id -> local_user_id en sesión"] --> C4
    C4["🚪 Capa 4 - Caso de uso: el dueño SIEMPRE viene de la sesión"] --> C5
    C5["🚪 Capa 5 - Repositorio: TODA consulta filtra por user_id + uuid"] --> C6
    C6["🚪 Capa 6 - Base de datos: FK users.id, UUID único y (user_id, nombre)"]
```

### Reglas clave contra cruces de información

1. **Rutas por UUID público (`uuid`), no por ID consecutivo (`1, 2, 3`):** el `id` entero de MySQL nunca se expone en las respuestas de `/api/v1/projects`. Nadie puede enumerar proyectos ajenos probando números consecutivos.
2. **404 ante accesos cruzados:** si Carlos intenta leer, editar, duplicar o borrar el `uuid` de un proyecto de Ana, recibe **`404 "Proyecto no encontrado"`** (no `403`, para no confirmar siquiera que ese UUID existe).
3. **Mismo nombre permitido en cuentas distintas:** la unicidad es compuesta `uq_projects_user_nombre (user_id, nombre)`. Ana y Carlos pueden tener ambos un proyecto llamado `"Troncal Norte"`. Si Ana intenta crear dos suyos con el mismo nombre, recibe **`409`** con `"Ya tienes un proyecto registrado con el nombre..."`.
4. **Suplantación imposible:** si el navegador envía `user_id` o `organization_id` en el JSON, se descartan en la capa de caso de uso y repositorio ([project_repository.py](../backend/app/infrastructure/repositories/project_repository.py)).
5. **Proyectos antiguos sin dueño (`user_id = NULL`):** las consultas exigen explícitamente `user_id IS NOT NULL`, por lo que ningún usuario puede verlos, abrirlos ni sobrescribirlos.

---

## 8. El navegador también separa a los usuarios

El almacenamiento local (`localStorage`) sigue operando como colchón temporal anti-caídas, pero **estrictamente aislado por cuenta** en [workspaceStorageAdapter.ts](../frontend/src/store/persistence/workspaceStorageAdapter.ts):

1. **Gaveta propia inmutable (`id:<core_user_id>`):** cada usuario guarda su borrador bajo `anslinks_workspace_v2::id:<core_user_id>` (con lectura retrocompatible de borradores recientes guardados bajo correo para no perder trabajo previo y migración automática al escribir). Si cambia de correo o dominio en `ans-core`, conserva también su borrador local.
2. **Sin sesión, no se lee ni se escribe:** si nadie ha iniciado sesión, el adaptador no toca el disco.
3. **Pausa durante cambio de cuenta:** al cambiar de usuario en [useLinkStore.ts](../frontend/src/store/useLinkStore.ts) y [useAuthStore.ts](../frontend/src/store/useAuthStore.ts), se cancelan cálculos en vuelo, se pausan escrituras, se limpia el lienzo en memoria (incluyendo los metadatos de sincronización `cloudProject`) y solo entonces se carga la gaveta del nuevo usuario.
4. **Ventanas desacopladas aisladas:** el canal entre pestañas (`BroadcastChannel`) también lleva el sufijo `::usuario` ([workspaceTabSync.ts](../frontend/src/utils/workspaceTabSync.ts)).

### 8.1 Experiencia Cloud-First en la interfaz (Fase B activa)

Desde la barra superior ([AppNavbar.tsx](../frontend/src/components/AppNavbar.tsx)) y su menú de proyecto ([NavbarProjectMenu.tsx](../frontend/src/components/NavbarProjectMenu.tsx)), el ingeniero trabaja conectado de extremo a extremo entre React y MySQL:

- **Traductor único de diseño ([designSerializer.ts](../frontend/src/features/project/utils/designSerializer.ts)):** traduce el estado de Zustand al `design_payload` puro (sin perfiles DEM, resultados calculados ni imágenes) y restaura proyectos de MySQL o archivos `.ansp` resolviendo equipos por ID o por respaldo de fabricante/modelo. Al importar un `.ansp` o iniciar **Nuevo proyecto**, se desvincula el `uuid` para no sobrescribir otro proyecto en la nube.
- **Indicador de estado en vivo ([useCloudProjectStatus.ts](../frontend/src/features/project/hooks/useCloudProjectStatus.ts)):** muestra junto al nombre del proyecto si está en *"Borrador local"*, *"Cambios sin guardar"* o *"Guardado en la nube · vX"*, además de un botón directo **Guardar**.
- **Ventana "Mis Proyectos" ([MyProjectsModal.tsx](../frontend/src/features/project/components/MyProjectsModal.tsx)):** consulta el listado ligero (`GET /api/v1/projects/`), permite buscar por nombre, filtrar por topología (`Todos`, `PTP`, `Multi-Hop`, `PMP`), **Abrir**, **Duplicar**, **Renombrar / Editar descripción** y **Eliminar**.
- **Protección contra pérdidas ([UnsavedChangesModal.tsx](../frontend/src/features/project/components/UnsavedChangesModal.tsx) y [VersionConflictModal.tsx](../frontend/src/features/project/components/VersionConflictModal.tsx)):** si hay cambios sin guardar al abrir otro proyecto, importar `.ansp` o crear uno nuevo, pide confirmación; y si el servidor responde `409 VERSION_CONFLICT`, ofrece guardar los cambios locales como un proyecto nuevo o descartarlos para cargar la versión más reciente de la nube.

---

## 9. Permisos: no todos pueden hacer todo

Los permisos se administran por rol en `ans-core` y se validan en tiempo real mediante Redis o `/auth/me` (micro-caché de 5 s aislada por token y por rol):

| Permiso | Qué habilita |
| :--- | :--- |
| `radio.module.access` | Entrar al simulador, ejecutar cálculos y gestionar **sus propios** proyectos en la nube. |
| `radio.catalog.manage` | Crear, editar o eliminar radios y antenas del **catálogo compartido**, e importar fichas técnicas. |
| `radio.reports.export` | Exportar informes PDF, listas de materiales (BOM) y archivos KMZ. |

---

## 10. Qué es privado y qué es compartido

| Información | ¿Privada o compartida? | Motivo |
| :--- | :---: | :--- |
| Proyectos en MySQL (`projects`) | 🔒 Privada (por `user_id`) | Es el trabajo de ingeniería de cada usuario/cliente. |
| Borrador anti-caídas (`localStorage`) | 🔒 Privada (por usuario) | Evita fugas en equipos compartidos. |
| Archivos `.ansp` exportados | 📁 Portátil | El usuario decide a quién se los entrega. |
| Catálogo de radios y antenas | 🌐 Compartido | Biblioteca técnica común; editable solo con `radio.catalog.manage`. |
| Cachés de elevación y vegetación | 🌐 Compartido | Datos geográficos públicos que aceleran los cálculos de todos. |

---

## 11. Cómo se comprobó que funciona (pruebas)

El aislamiento, la identidad inmutable y la persistencia Cloud-First están cubiertos por pruebas automatizadas en `pytest`:

| Archivo | Qué verifica |
| :--- | :--- |
| [test_project_isolation.py](../backend/tests/test_project_isolation.py) | • Aislamiento CRUD completo por `uuid` entre cuentas A y B (`404` cruzado, mismo nombre en cuentas distintas, `409` duplicado propio, sin exponer `id` ni `user_id`).<br>• Proyectos huérfanos (`user_id=NULL`) inaccesibles por `uuid`.<br>• **Resiliencia ante cambio de correo (`test_shadow_sync_preserves_owner_and_projects_on_email_change`):** auto-vinculación de `core_user_id` en cuenta legada, cambio de correo y dominio conservando el mismo `sub`, actualización local del correo y acceso intacto a los proyectos.<br>• Aislamiento de micro-caché RBAC y simulación de cookies SSO reales. |
| [test_projects_cloud_persistence.py](../backend/tests/test_projects_cloud_persistence.py) | • Guardado y recuperación íntegra de topologías **Multi-Hop** (nodos, saltos, equipos por salto con snapshots, obstáculos manuales, zonas de exclusión) y **PMP** (AP + CPEs).<br>• **Listado en dos velocidades:** verifica en el JSON y directamente en las sentencias SQL ejecutadas que `GET /api/v1/projects/` **nunca** selecciona `design_payload`.<br>• Filtros `search`, `topology_mode` y ordenamiento.<br>• **Regla de ligereza (`422`):** rechaza `profile`, `puntos` o imágenes `data:image/`.<br>• **Bloqueo optimista:** incremento atómico de `version`, rechazo `409 VERSION_CONFLICT` ante `expected_version` obsoleto sin perder cambios, y duplicación `POST /{uuid}/duplicate`. |
| [test_auth.py](../backend/tests/test_auth.py) | • Verificación RS256, rotación de llave pública, JIT Shadow Sync con `core_user_id`, Redis RBAC y matriz de permisos `403`/`200`. |
| [test_clean_architecture_patterns.py](../backend/tests/test_clean_architecture_patterns.py) | • Patrones Flyweight, Facade, Strategy, exactitud RF y resumen puro de dominio (`summarize_project_design` para PTP, Multi-Hop y PMP). |
| [test_workspace_isolation.mjs](../frontend/scripts/test_workspace_isolation.mjs) | • Aislamiento de `localStorage` por `id:<core_user_id>`, lectura retrocompatible por correo, resiliencia ante cambio de correo, y pruebas de `designSerializer.ts` (exclusión total de claves derivadas e imágenes, huella determinista e hidratación por snapshot fabricante/modelo). |

Ejecutar las pruebas (backend y frontend):

```powershell
cd backend
..\python\python.exe -m pytest -v

cd ..\frontend
npm run test:isolation
```

---

## 12. Cómo se llegó aquí: historia de los cambios

| # | Migración Alembic | Qué cambió | Por qué |
| :---: | :--- | :--- | :--- |
| 1 | `d3e3f70d4f87_initial_schema_radios_antennas_projects` | Tablas iniciales: radios, antenas y proyectos. | Primera versión de herramienta interna. |
| 2 | `c91f8e2b3d10_add_users_table_for_hybrid_auth` | Tabla `users`. | Empezar a identificar usuarios. |
| 3 | `e7b2c4a91f05_add_user_id_to_projects` | Se agrega `user_id` con índice y llave foránea. | Cada proyecto pasa a tener dueño. |
| 4 | `f3a9d1c28b14_scope_project_unique_name_by_user` | Unicidad compuesta `(user_id, nombre)`. | Permitir nombres repetidos entre usuarios distintos. |
| 5 | `a1c4e9f20b71_add_core_user_id_to_users` | Columna única e indexada `core_user_id` en `users`. | **Identidad inmutable** resiliente a cambios de correo/dominio. |
| 6 | `b8d2f4e19c30_evolve_projects_hybrid_cloud_first` | `uuid` público, `organization_id` (Multi-Tenant), metadatos resumen, `version` optimista y `design_payload` JSON (con backfill sin pérdida de datos). | **Persistencia Cloud-First SaaS** para cualquier topología (PTP, Multi-Hop y PMP) en dos velocidades. |

Para aplicar todas las migraciones en una base nueva o existente:

```powershell
cd backend
..\python\python.exe -m alembic upgrade head
```

---

## 13. Pensando en vender la aplicación: hoja de ruta comercial

### 13.1 Lo que ya está listo ✅

- **Flujo Cloud-First completo de extremo a extremo (React + FastAPI + MySQL):** barra superior con estado de guardado en vivo, botón Guardar, gestor visual **"Mis Proyectos"**, confirmación ante cambios sin guardar y resolución amigable de conflictos `409 VERSION_CONFLICT`.
- **Persistencia Cloud-First en Backend:** cualquier topología (PTP, Multi-Hop, PMP con obstáculos y snapshots de equipos) se guarda en MySQL de forma ligera y rápida de listar.
- **Identidad inmutable (`core_user_id`)** en servidor y navegador (`id:<core_user_id>`) + **rutas públicas por `uuid`** (sin exponer conteos secuenciales).
- **Control de concurrencia optimista** (`version` / `expected_version`) listo para edición desde múltiples dispositivos.
- **Semilla Multi-Tenant (`organization_id`)** ya indexada en `projects` para activar espacios compartidos por empresa cliente.
- **Autenticación SSO centralizada (`ans-core`)** y **permisos RBAC** en tiempo real.

### 13.2 Siguiente etapa comercial (Multi-Tenant B2B)

1. **Activar Multi-Tenant por empresa (`organization_id`):** propagar `organization_id` desde `ans-core` en el contexto de sesión (`AuthenticatedSsoContext`), añadir una tabla `organizations` y habilitar proyectos compartidos entre ingenieros de la misma empresa cliente.
2. **Planes comerciales, auditoría y apertura de dominios:** administrar dominios permitidos por empresa en `ans-core`, límites por plan (proyectos/usuarios/reportes) y bitácora de auditoría.
3. **Respaldos y ciclo de vida de cuentas:** programar backups automáticos de `ans_radio` y definir qué ocurre con los proyectos cuando se elimina una cuenta (`ON DELETE SET NULL` vs transferencia al administrador de la empresa).

---

## 14. Guía rápida para desarrolladores: reglas que no se pueden romper

- [ ] **No exponer `Project.id` ni `user_id` en schemas de respuesta**; usar siempre `uuid`.
- [ ] **El dueño viene siempre de `ctx.local_user_id`** (nunca del body o query params).
- [ ] **El repositorio solo expone métodos `*_for_owner`** y el listado (`list_summaries_by_owner`) **nunca** incluye `design_payload` en el `SELECT`.
- [ ] **Toda edición usa `expected_version`** y el incremento `version + 1` ocurre de forma atómica en el `UPDATE ... WHERE version = expected_version`.
- [ ] **Mantener `app/domain/project_design.py` 100% puro** (cero imports de SQLModel, SQLAlchemy, FastAPI o Pydantic).
- [ ] **Respetar la Regla de Ligereza:** no guardar puntos DEM, resultados calculados ni imágenes en `design_payload`.
- [ ] **Si no es del dueño, responder `404`**, nunca `403`.
- [ ] **Toda tabla o columna nueva lleva su migración Alembic idempotente y pruebas con dos usuarios.**

---

## 15. Mapa de archivos importantes

| Área | Archivo | Para qué sirve |
| :--- | :--- | :--- |
| Conexión BD | [database.py](../backend/app/core/database.py) | Pool de conexiones y verificación defensiva al arrancar. |
| Modelo usuario | [user.py](../backend/app/infrastructure/database/models/user.py) | Tabla `users` con `core_user_id` único e indexado. |
| Modelo proyecto | [project.py](../backend/app/infrastructure/database/models/project.py) | Tabla híbrida `projects` (`uuid`, `organization_id`, metadatos, `version`, `design_payload`). |
| Dominio de diseño | [project_design.py](../backend/app/domain/project_design.py) | Cálculo puro de cabecera, topología y distancias WGS-84. |
| Puerto de dominio | [interfaces.py](../backend/app/domain/interfaces.py) | Contrato abstracto `ProjectRepositoryPort`. |
| Validación diseño | [project_design.py (schemas)](../backend/app/api/v1/schemas/project_design.py) | Reglas Pydantic de `design_payload` y bloqueo de datos pesados. |
| Esquemas proyecto | [project.py (schemas)](../backend/app/api/v1/schemas/project.py) | `ProjectCreate`, `ProjectReplace`, `ProjectUpdate`, `ProjectSummaryRead`, `ProjectDetailRead`. |
| Repositorio | [project_repository.py](../backend/app/infrastructure/repositories/project_repository.py) | Consultas en dos velocidades y `UPDATE` atómico optimista. |
| Caso de uso | [project_use_case.py](../backend/app/use_cases/projects/project_use_case.py) | Orquestación CRUD, duplicación y sincronización de cabecera. |
| Endpoints | [projects.py](../backend/app/api/v1/endpoints/projects.py) | API REST `/api/v1/projects`. |
| Seguridad | [security.py](../backend/app/core/security.py) | Verificación SSO RS256, RBAC y contexto de sesión. |
| Usuario espejo | [shadow_user_sync.py](../backend/app/infrastructure/security/shadow_user_sync.py) | Sincronización JIT priorizando `core_user_id` inmutable. |
| Migraciones | [alembic/versions](../backend/alembic/versions) | Historial versionado de la base de datos. |
| Pruebas aislamiento | [test_project_isolation.py](../backend/tests/test_project_isolation.py) | Aislamiento por UUID y resiliencia ante cambio de correo. |
| Pruebas Cloud-First | [test_projects_cloud_persistence.py](../backend/tests/test_projects_cloud_persistence.py) | Multi-Hop, PMP, SQL en dos velocidades, regla de ligereza y bloqueo optimista. |
| Borrador navegador | [workspaceStorageAdapter.ts](../frontend/src/store/persistence/workspaceStorageAdapter.ts) | `localStorage` separado por `id:<core_user_id>`. |
| Traductor de diseño | [designSerializer.ts](../frontend/src/features/project/utils/designSerializer.ts) | Traduce entre Zustand, `design_payload` puro (MySQL) y `.ansp`. |
| Cliente API proyectos | [projectsApi.ts](../frontend/src/features/project/services/projectsApi.ts) | Consumo HTTP de `/api/v1/projects` y detección de `409`. |
| Controlador nube | [useCloudProjects.ts](../frontend/src/features/project/hooks/useCloudProjects.ts) | Orquesta guardado, listado, duplicación, borrado y conflictos. |
| Gestor Mis Proyectos | [MyProjectsModal.tsx](../frontend/src/features/project/components/MyProjectsModal.tsx) | Ventana modal para buscar, filtrar, abrir, duplicar y administrar proyectos. |
| Barra y menú proyecto | [AppNavbar.tsx](../frontend/src/components/AppNavbar.tsx) | Indicador de estado en vivo, botón Guardar y menú de proyecto. |
| Archivos `.ansp` | [projectSlice.ts](../frontend/src/store/slices/projectSlice.ts) | Ciclo de vida Cloud-First, exportación e importación `.ansp`. |

---

## 16. Preguntas frecuentes

**¿Qué pasa si cambian mi correo o el dominio de mi empresa en `ans-core`?**
No pierdes nada. Tu cuenta local está enlazada por tu identificador inmutable `core_user_id`. En tu siguiente ingreso el sistema actualiza automáticamente tu correo y nombre local manteniendo intactos tu `user_id` y todos tus proyectos.

**¿Qué pasa si abro un proyecto en dos computadores a la vez?**
El primero que guarde sube la versión de `1` a `2`. Cuando el segundo intente guardar enviando `expected_version: 1`, el servidor lo frena con `409 Conflict` e informa que el proyecto ya va en la versión `2`, evitando sobrescribir en silencio.

**¿Por qué las rutas usan un UUID largo en vez de `/projects/1` o `/projects/2`?**
Para evitar que alguien pruebe números consecutivos (`1, 2, 3...`) y descubra cuántos proyectos hay en la plataforma o intente sondear proyectos ajenos.

**¿Por qué no se guardan los puntos de elevación ni las imágenes en MySQL?**
Cada perfil puede tener cientos de puntos topográficos y las imágenes pesan demasiado. Guardar solo la configuración pura (`design_payload`) mantiene los proyectos en pocos kilobytes y permite al motor recalcular el perfil exacto al instante al abrirlos.

**¿Dos personas pueden tener un proyecto con el mismo nombre?**
Sí. La unicidad (`uq_projects_user_nombre`) aplica únicamente dentro de los proyectos de cada persona.

**¿Qué ve alguien que intenta abrir un proyecto ajeno?**
Un simple `404 Proyecto no encontrado`. No puede saber si ese UUID existe ni a quién pertenece.
