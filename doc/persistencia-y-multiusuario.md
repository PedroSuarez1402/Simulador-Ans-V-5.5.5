# Persistencia de Datos y Arquitectura Multiusuario — Simulador de Radioenlaces (ANSLINKS v2)

**Última actualización:** 2026-12-09
**Para quién es este documento:** cualquier persona del equipo (técnica o no) que necesite entender **dónde se guarda la información**, **cómo se evita que los datos de un usuario se mezclen con los de otro** y **por qué la aplicación ya está lista para crecer y venderse a más clientes**.

> 💡 **En una frase:** cada usuario tiene su propio "cajón" de proyectos. La aplicación comprueba en cada paso quién eres y solo te deja abrir *tu* cajón. Ni siquiera sabiendo el número de un proyecto ajeno puedes verlo, cambiarlo o borrarlo.

---

## Índice

1. [¿Por qué importa esto?](#1-por-qué-importa-esto)
2. [La idea general explicada con una analogía](#2-la-idea-general-explicada-con-una-analogía)
3. [¿Dónde se guardan los datos? (Persistencia)](#3-dónde-se-guardan-los-datos-persistencia)
4. [¿Cómo sabe la aplicación quién eres? (Identidad)](#4-cómo-sabe-la-aplicación-quién-eres-identidad)
5. [¿Cómo se separan los usuarios? (Aislamiento)](#5-cómo-se-separan-los-usuarios-aislamiento)
6. [¿Cómo se evita que dos proyectos se mezclen entre usuarios?](#6-cómo-se-evita-que-dos-proyectos-se-mezclen-entre-usuarios)
7. [El navegador también separa a los usuarios](#7-el-navegador-también-separa-a-los-usuarios)
8. [Permisos: no todos pueden hacer todo](#8-permisos-no-todos-pueden-hacer-todo)
9. [Qué es privado y qué es compartido](#9-qué-es-privado-y-qué-es-compartido)
10. [Cómo se comprobó que funciona (pruebas)](#10-cómo-se-comprobó-que-funciona-pruebas)
11. [Cómo se llegó aquí: historia de los cambios](#11-cómo-se-llegó-aquí-historia-de-los-cambios)
12. [Pensando en vender la aplicación: hoja de ruta comercial](#12-pensando-en-vender-la-aplicación-hoja-de-ruta-comercial)
13. [Guía rápida para desarrolladores: reglas que no se pueden romper](#13-guía-rápida-para-desarrolladores-reglas-que-no-se-pueden-romper)
14. [Mapa de archivos importantes](#14-mapa-de-archivos-importantes)
15. [Preguntas frecuentes](#15-preguntas-frecuentes)

---

## 1. ¿Por qué importa esto?

El simulador nació como una herramienta interna, pero se planea **comercializarlo**. Una aplicación que se vende a varias personas o empresas debe garantizar tres cosas:

| Promesa al cliente | Qué significa en la práctica |
| :--- | :--- |
| **Tus datos no se pierden** | Lo que diseñas queda guardado y lo puedes recuperar después (persistencia). |
| **Tus datos son solo tuyos** | Nadie más puede ver, modificar ni borrar tus proyectos (aislamiento). |
| **La plataforma puede crecer** | Se pueden sumar usuarios nuevos sin rediseñar el sistema (multiusuario). |

Por eso, desde ahora, la aplicación se construyó **pensando en muchos usuarios a la vez**, aunque hoy la use principalmente el equipo de ANS.

---

## 2. La idea general explicada con una analogía

Imagina un **edificio de casilleros** en un gimnasio:

- 🏢 **El edificio** es la base de datos (`ans_radio`). Todos los casilleros están en el mismo lugar.
- 🪪 **La recepción** es el portal **Suite ANS** (`ans-core`). Allí te identificas una sola vez y te dan un **carné** (un token digital firmado).
- 🔑 **Tu casillero** está marcado con tu número de socio (`user_id`). Todo proyecto que creas queda dentro de tu casillero.
- 👮 **El guardia** (el backend) revisa tu carné **cada vez** que pides algo, y solo te abre el casillero que tiene tu número.
- 📛 **Los nombres** de tus proyectos solo tienen que ser únicos *dentro de tu casillero*. Tú y otro usuario pueden tener ambos un proyecto llamado "Enlace Norte" sin chocar.

```mermaid
flowchart LR
    U["👤 Usuario"] -->|"1. Inicia sesión"| P["🪪 Portal Suite ANS (ans-core)"]
    P -->|"2. Entrega carné digital (cookie con token RS256)"| U
    U -->|"3. Pide 'mis proyectos' + carné"| B["👮 Backend Radio Enlaces"]
    B -->|"4. Verifica carné y permisos"| P
    B -->|"5. Busca SOLO proyectos con su user_id"| DB[("🏢 Base de datos ans_radio")]
    DB -->|"6. Devuelve únicamente lo suyo"| B
    B --> U
```

---

## 3. ¿Dónde se guardan los datos? (Persistencia)

"Persistencia" significa simplemente **que la información sobreviva** aunque cierres el navegador o se apague el servidor. En el simulador hay **tres lugares** donde se guarda información, cada uno con un propósito distinto:

### 3.1 La base de datos MySQL (`ans_radio`) — el archivo oficial

Es el almacén principal y permanente, administrado por el backend (FastAPI + SQLModel).

| Tabla | Qué guarda | ¿De quién es? |
| :--- | :--- | :--- |
| `users` | Una "copia espejo" de cada usuario que entra (correo, nombre, foto, estado activo). | Uno por persona. |
| `projects` | Los proyectos de radioenlace: sitios A y B, coordenadas, alturas, frecuencia, potencia, equipos, distancia y azimut calculados. | **De un único dueño** (`user_id`). |
| `radios` | Catálogo de radios (fabricante, modelo, sensibilidades, etc.). | Compartido por todos. |
| `antennas` | Catálogo de antenas (ganancia, diámetro, etc.). | Compartido por todos. |

Detalles técnicos útiles:

- La conexión usa un **pool de conexiones** (varias conexiones reutilizables) configurable desde `.env` (`DB_POOL_SIZE`, `DB_MAX_OVERFLOW`, `DB_POOL_RECYCLE`, `DB_POOL_PRE_PING`). Esto permite atender a muchos usuarios simultáneos sin abrir una conexión nueva por cada clic. Ver [database.py](../backend/app/core/database.py).
- Cada proyecto registra `created_at` y `updated_at` en hora UTC, para saber cuándo se creó y cuándo se modificó por última vez.
- Al crear o mover un sitio, el sistema **recalcula automáticamente** la distancia y los azimuts con geodesia WGS-84, así que estos valores siempre están coherentes con las coordenadas.
- Los cambios en la estructura de la base de datos se hacen con **migraciones Alembic** (carpeta [alembic/versions](../backend/alembic/versions)), que son como "recetas" ordenadas para actualizar la base sin perder datos.

### 3.2 El navegador (`localStorage`) — el borrador automático

Mientras trabajas en el lienzo (sitios, saltos, equipos, obstáculos, zonas de exclusión, etc.), el estado se guarda **automáticamente** en el navegador. Si recargas la página o cierras la pestaña por error, al volver encuentras tu trabajo tal como lo dejaste.

- Lo maneja la librería **Zustand** con su módulo `persist`, en [useLinkStore.ts](../frontend/src/store/useLinkStore.ts).
- Solo se guardan los datos útiles (topología, sitios, equipos, parámetros RF, obstáculos…). Los estados temporales —como "cargando…" o mensajes de error— **no** se guardan.
- 🔐 **Importante:** este borrador **también está separado por usuario** (ver [sección 7](#7-el-navegador-también-separa-a-los-usuarios)).

### 3.3 Archivos de proyecto `.ansp` — tu copia portátil

Desde la interfaz puedes **exportar** el proyecto completo a un archivo `.ansp` (formato JSON `ANSLINKS_PROJECT`, versión 2.1) y **volver a cargarlo** después, en otro computador o compartirlo con un colega a propósito.

- Incluye sitios, saltos, equipos por salto, obstáculos, perfiles calculados y resultados.
- Guarda también el **fabricante y modelo** de los equipos (no solo su número interno), de modo que si el archivo se abre en otra instalación cuyo catálogo tiene otros IDs, el sistema **reconoce el equipo por su nombre**.
- Lógica en [projectSlice.ts](../frontend/src/store/slices/projectSlice.ts).

```mermaid
flowchart TB
    subgraph Navegador["🖥️ Navegador del usuario"]
        L["Lienzo de trabajo (memoria)"]
        LS["Borrador automático (localStorage) - separado por usuario"]
        F["Archivo .ansp (exportar / importar)"]
    end
    subgraph Servidor["🗄️ Servidor"]
        API["Backend FastAPI"]
        DB[("MySQL ans_radio")]
    end
    L <-->|"guardado automático"| LS
    L <-->|"descarga / carga manual"| F
    L <-->|"API con carné SSO"| API
    API <--> DB
```

---

## 4. ¿Cómo sabe la aplicación quién eres? (Identidad)

### 4.1 Un solo inicio de sesión para toda la Suite (SSO)

El simulador **no maneja contraseñas propias** para entrar. La identidad la administra el portal central **Suite ANS (`ans-core`)**. Esto se llama **SSO (Single Sign-On)**: inicias sesión una vez y quedas autenticado en todas las aplicaciones de la Suite.

Cuando inicias sesión, `ans-core` te entrega un **token JWT firmado con RS256**, guardado en una cookie segura `HttpOnly` llamada `ans_access_token`.

- **¿Qué es RS256?** Es una firma digital con dos llaves: `ans-core` firma con su llave **privada** (secreta) y el simulador verifica con la llave **pública**. Así, el simulador puede comprobar que el carné es auténtico **sin poder fabricar carnés falsos**.
- **¿Qué es `HttpOnly`?** Significa que el código JavaScript de la página no puede leer la cookie, lo que protege contra robos de sesión por scripts maliciosos.

### 4.2 El "usuario espejo" (Shadow User / JIT Sync)

El usuario "oficial" vive en `ans-core`, pero el simulador necesita un número local para marcar los proyectos. Para eso existe el **usuario espejo**:

1. Llega una petición con un carné válido.
2. El backend busca en su tabla `users` a alguien con **ese mismo correo**.
3. Si no existe, **lo crea en ese instante** ("Just-In-Time"). Si existe, actualiza su nombre o foto si cambiaron.
4. Ese registro local tiene un `id` que **nunca cambia**: es el número de tu casillero.

Detalles que lo hacen robusto:

- **El correo se normaliza** (sin espacios y en minúsculas), así `Ana@ANS.com` y `ana@ans.com` son la misma persona.
- **Caché de 5 minutos en memoria**, para no consultar la base de datos en cada clic.
- **Protección contra carreras:** si llegan dos peticiones simultáneas del mismo usuario nuevo, un candado por correo evita que se creen dos usuarios duplicados. Y si aun así la base detecta un duplicado, se recupera el registro existente.
- **Verificación cruzada:** si por alguna razón el correo del usuario espejo no coincide con el del carné, la sesión se rechaza con "Desajuste de identidad SSO".

Código: [shadow_user_sync.py](../backend/app/infrastructure/security/shadow_user_sync.py) y [security.py](../backend/app/core/security.py).

```mermaid
sequenceDiagram
    participant N as Navegador
    participant B as Backend Radio
    participant C as ans-core
    participant D as MySQL ans_radio
    N->>B: Petición + cookie ans_access_token
    B->>B: Verifica firma RS256 y vigencia
    B->>C: ¿Usuario activo? ¿Qué permisos tiene? (Redis o /auth/me)
    C-->>B: Activo + permisos
    B->>D: Busca/crea usuario espejo por correo
    D-->>B: user_id local (ej. 42)
    B->>B: Arma el contexto: "esta petición es del usuario 42"
    B->>D: Consulta filtrada por user_id = 42
    D-->>B: Solo datos del usuario 42
    B-->>N: Respuesta
```

---

## 5. ¿Cómo se separan los usuarios? (Aislamiento)

El aislamiento **no depende de una sola barrera**, sino de **varias capas**, como las puertas sucesivas de un banco. Si una fallara, la siguiente sigue protegiendo.

```mermaid
flowchart TB
    R["Petición entrante"] --> C1
    C1["🚪 Capa 1 - Autenticación: ¿el carné es auténtico y está vigente?"] --> C2
    C2["🚪 Capa 2 - Permisos: ¿tiene permiso para usar el módulo?"] --> C3
    C3["🚪 Capa 3 - Identidad local: ¿cuál es su user_id?"] --> C4
    C4["🚪 Capa 4 - Lógica de negocio: el dueño SIEMPRE es el usuario de la sesión"] --> C5
    C5["🚪 Capa 5 - Repositorio: TODA consulta filtra por user_id"] --> C6
    C6["🚪 Capa 6 - Base de datos: llaves foráneas y unicidad por usuario"]
```

### Capa 1 — Autenticación
Sin cookie o token válido, la respuesta es **401 No autenticado**. Si el token está vencido, alterado o firmado por otro emisor, también se rechaza.

### Capa 2 — Permisos (RBAC)
Cada endpoint exige un permiso específico (ver [sección 8](#8-permisos-no-todos-pueden-hacer-todo)). Si no lo tienes: **403 Acceso denegado**.

### Capa 3 — Identidad local
Se resuelve el `user_id` del usuario espejo y se guarda en un "contexto de sesión" inmutable (`AuthenticatedSsoContext`). A partir de aquí, **el backend sabe con certeza quién hace la petición**, y ese dato **nunca viene del navegador**.

### Capa 4 — Lógica de negocio (casos de uso)
En [project_use_case.py](../backend/app/use_cases/projects/project_use_case.py):

- Todas las funciones reciben obligatoriamente el `owner_user_id` de la sesión.
- Si el navegador intenta "colar" un campo `user_id` en los datos enviados, **se descarta**.

### Capa 5 — Repositorio (el que habla con la base de datos)
En [project_repository.py](../backend/app/infrastructure/repositories/project_repository.py), **no existe ninguna función** para "traer todos los proyectos" o "traer un proyecto por ID" sin indicar el dueño. Solo existen versiones "para el dueño":

| Función | Qué hace |
| :--- | :--- |
| `list_by_owner` | Lista solo los proyectos del usuario. |
| `get_by_id_for_owner` | Trae un proyecto **solo si** el ID coincide **y** el dueño también. |
| `get_by_name_for_owner` | Busca por nombre **solo dentro** de los proyectos del usuario. |
| `create_for_owner` | Crea el proyecto y le **asigna a la fuerza** el dueño de la sesión. |
| `update_for_owner` | Modifica solo si es suyo; **ignora** cualquier intento de cambiar `id`, `user_id` o `created_at`. |
| `delete_for_owner` | Borra solo si es suyo. |

Además, si alguien llama a estas funciones con un dueño inválido (vacío, cero o negativo), **se lanza un error** en vez de devolver datos.

### Capa 6 — Base de datos
- `projects.user_id` es una **llave foránea** hacia `users.id`: no puede existir un proyecto apuntando a un usuario inexistente.
- Existe un índice sobre `user_id` para que las búsquedas por dueño sean rápidas aunque haya miles de proyectos.
- La regla de nombres únicos es **por usuario** (ver la siguiente sección).

---

## 6. ¿Cómo se evita que dos proyectos se mezclen entre usuarios?

Este fue uno de los puntos más cuidados. Hay **cinco situaciones** típicas en las que los proyectos podrían "cruzarse", y cada una tiene su solución:

### 6.1 "Ana y Carlos quieren llamar a su proyecto igual"
**Antes:** el nombre del proyecto era único en *toda* la base de datos. Si Ana creaba "Enlace Norte", Carlos no podía usar ese nombre, y peor aún, el error le revelaba que *alguien más* tenía un proyecto con ese nombre.

**Ahora:** la regla es **"nombre único por dueño"**, mediante la restricción compuesta `uq_projects_user_nombre (user_id, nombre)`.

| Usuario | Proyecto | ¿Se permite? |
| :--- | :--- | :---: |
| Ana (id 7) | Enlace Norte | ✅ |
| Carlos (id 9) | Enlace Norte | ✅ (otro casillero) |
| Ana (id 7) | Enlace Norte (otra vez) | ❌ "Ya tienes un proyecto con ese nombre" |

El mensaje de error dice **"Ya tienes…"**, nunca "alguien tiene…", para no filtrar información de otros.

### 6.2 "Carlos adivina el número de un proyecto de Ana"
Si Carlos pide `GET /api/v1/projects/15` y el proyecto 15 es de Ana, la respuesta es **404 "Proyecto no encontrado"**, exactamente igual que si no existiera.

> ¿Por qué 404 y no 403? Porque un 403 ("prohibido") le confirmaría a Carlos que *ese proyecto existe*. Con 404, Carlos no puede saber si hay algo ahí o no.

Lo mismo aplica para **editar** (`PUT`/`PATCH`) y **borrar** (`DELETE`).

### 6.3 "Carlos intenta asignarse el proyecto de Ana o regalarle uno suyo"
Aunque envíe `"user_id": 7` en el cuerpo de la petición, **el campo se ignora**: el dueño siempre lo decide el servidor a partir del carné.

### 6.4 "Proyectos viejos sin dueño"
Antes del modo multiusuario existían proyectos sin `user_id` (huérfanos). Para no exponerlos a cualquiera:

- **No aparecen** en el listado de nadie.
- **No se pueden abrir, editar ni sobrescribir** por ningún usuario.
- Las consultas exigen explícitamente `user_id IS NOT NULL`.

Si se desea recuperarlos, un administrador debe asignarles un dueño manualmente en la base de datos.

### 6.5 "Dos personas usan el mismo computador"
Ver la siguiente sección: el borrador del navegador también está separado por usuario.

---

## 7. El navegador también separa a los usuarios

Un riesgo que muchas aplicaciones olvidan: **dos personas usando el mismo navegador** (por ejemplo, un equipo de oficina compartido). Si el borrador automático se guardara con una clave fija, Carlos vería al iniciar sesión el diseño que Ana dejó a medias.

La solución, en [workspaceStorageAdapter.ts](../frontend/src/store/persistence/workspaceStorageAdapter.ts), tiene cuatro reglas:

1. **Clave con nombre propio.** El borrador se guarda como `anslinks_workspace_v2::correo@empresa.com`. Cada usuario tiene su propia "gaveta" dentro del navegador.
2. **Sin sesión, no se toca nada.** Si nadie ha iniciado sesión, el sistema **no lee, no escribe y no borra** ningún borrador.
3. **Pausa durante el cambio de cuenta.** Mientras se cambia de usuario, la escritura queda **pausada**, para que el lienzo vacío no sobrescriba por accidente el borrador de nadie.
4. **Nunca se lee la clave antigua sin usuario.** Así se evita que un borrador de versiones anteriores "se filtre" a la primera persona que entre.

El flujo al cambiar de cuenta ([useLinkStore.ts](../frontend/src/store/useLinkStore.ts) y [useAuthStore.ts](../frontend/src/store/useAuthStore.ts)):

```mermaid
flowchart TB
    A["Se detecta un usuario diferente"] --> B["Cancela cálculos pendientes del usuario anterior"]
    B --> C["Pausa escrituras en el navegador"]
    C --> D["Vacía el lienzo en memoria"]
    D --> E["Activa la gaveta del nuevo usuario"]
    E --> F["Carga SOLO el borrador del nuevo usuario"]
    F --> G["Reanuda escrituras"]
```

Otros detalles:

- **Cerrar sesión** limpia el lienzo en pantalla, pero **no borra** los borradores guardados: cuando vuelvas a entrar, recuperarás tu trabajo.
- **Cambio de cuenta en otra pestaña:** si cierras sesión o cambias de usuario en el portal Suite ANS desde otra pestaña, el simulador lo detecta (`reconcileSsoSession`) y cambia de gaveta automáticamente.
- **Ventanas desacopladas** (perfil o mapa en otro monitor): se sincronizan por un canal (`BroadcastChannel`) cuyo nombre **también incluye al usuario** (`anslinks_workspace_sync::correo`). Dos usuarios en el mismo navegador no se envían datos entre sí. Ver [workspaceTabSync.ts](../frontend/src/utils/workspaceTabSync.ts).
- **Cálculos en vuelo:** si un cálculo RF o de perfil de un usuario termina *después* del cambio de cuenta, se cancela, para que su resultado no aparezca en la pantalla del siguiente usuario.

---

## 8. Permisos: no todos pueden hacer todo

Además de "quién eres", importa "qué puedes hacer". Los permisos se definen en `ans-core` por **rol** (RBAC: control de acceso basado en roles) y el simulador los consulta en tiempo real.

| Permiso | Qué habilita |
| :--- | :--- |
| `radio.module.access` | Entrar al simulador, calcular perfiles y enlaces, y gestionar **sus propios** proyectos. |
| `radio.catalog.manage` | Crear, editar o eliminar radios y antenas del **catálogo compartido**, e importar fichas técnicas. |
| `radio.reports.export` | Exportar informes PDF, listas de materiales (BOM) y archivos KMZ. |

Definidos en [permissions.py](../backend/app/domain/permissions.py) y aplicados con `require_permission(...)` en cada endpoint.

**Cambios de permisos casi inmediatos:** los permisos se leen desde Redis (si está disponible) o desde `ans-core` (`/auth/me`) con una caché muy corta (5 segundos). Si un administrador quita un permiso o desactiva a un usuario, el cambio se aplica en segundos, sin esperar a que el carné expire. Además, la caché está separada **por token y por rol**, de modo que los permisos de un usuario nunca se confunden con los de otro. Ver [core_permission_resolver.py](../backend/app/infrastructure/security/core_permission_resolver.py).

---

## 9. Qué es privado y qué es compartido

| Información | ¿Privada o compartida? | Motivo |
| :--- | :---: | :--- |
| Proyectos guardados en la base de datos | 🔒 Privada (por usuario) | Es el trabajo de cada ingeniero o cliente. |
| Borrador automático del navegador | 🔒 Privada (por usuario) | Evita fugas en equipos compartidos. |
| Archivos `.ansp` exportados | 📁 De quien los tenga | El usuario decide con quién compartirlos. |
| Catálogo de radios y antenas | 🌐 Compartido | Es una biblioteca técnica común; solo quien tiene `radio.catalog.manage` puede modificarla. |
| Datos de elevación y vegetación (cachés) | 🌐 Compartido | Son datos geográficos públicos; compartirlos acelera los cálculos para todos. |
| Preferencias visuales (tema claro/oscuro, etiquetas) | 💻 Del navegador | No contienen información sensible. |

---

## 10. Cómo se comprobó que funciona (pruebas)

El aislamiento no se da por hecho: se verifica con **pruebas automáticas** en [test_project_isolation.py](../backend/tests/test_project_isolation.py), que simulan dos usuarios reales con carnés RS256 firmados:

| Prueba | Qué demuestra |
| :--- | :--- |
| `test_projects_strict_owner_isolation_and_cross_account_switch` | El usuario A crea proyectos; el usuario B **no los ve en su lista**, recibe **404** al intentar abrirlos, editarlos o borrarlos, y ambos pueden usar el **mismo nombre** de proyecto sin conflicto. Al cambiar de cuenta en el mismo cliente, cada uno ve solo lo suyo. |
| `test_legacy_unowned_projects_remain_inaccessible_and_unoverwritable` | Los proyectos antiguos sin dueño **no son visibles ni modificables** por nadie. |
| `test_permission_resolver_isolates_micro_cache_by_token_and_role` | La caché de permisos **no mezcla** los permisos de un usuario con los de otro. |
| `test_aprendiz_innova_and_innova1_sso_cookie_isolation` | Dos cuentas reales distintas, con sus cookies, quedan totalmente separadas. |

Ejecutarlas:

```powershell
cd backend
..\python\python.exe -m pytest tests/test_project_isolation.py -v
```

> Las pruebas crean usuarios y proyectos temporales marcados con `[ISO-TEST]` y los **eliminan automáticamente** al terminar.

---

## 11. Cómo se llegó aquí: historia de los cambios

La aplicación evolucionó en etapas, cada una registrada como migración de base de datos:

| # | Migración | Qué cambió | Por qué |
| :---: | :--- | :--- | :--- |
| 1 | `d3e3f70d4f87_initial_schema_radios_antennas_projects` | Tablas iniciales: radios, antenas y proyectos. | Primera versión, pensada para un solo usuario. |
| 2 | `c91f8e2b3d10_add_users_table_for_hybrid_auth` | Se crea la tabla `users`. | Empezar a identificar a las personas. |
| 3 | `e7b2c4a91f05_add_user_id_to_projects` | Se agrega `user_id` a los proyectos, con índice y llave foránea. | **Cada proyecto pasa a tener dueño.** |
| 4 | `f3a9d1c28b14_scope_project_unique_name_by_user` | El nombre deja de ser único global y pasa a ser único **por usuario**. | Que dos usuarios puedan usar el mismo nombre sin chocar ni revelar información. |

Cambios complementarios:

- **Integración con Suite ANS (`ans-core`):** el inicio de sesión se centralizó en el portal con tokens RS256, y los permisos pasaron a administrarse por roles.
- **Script de migración de usuarios** ([migrate_users_to_ans_core.py](../backend/scripts/migrate_users_to_ans_core.py)): copió de forma segura (y repetible sin duplicar) los usuarios existentes del simulador hacia `ans-core`, conservando nombre, foto e identificador de Google, y asignando un rol por defecto.
- **Red de seguridad al arrancar:** [database.py](../backend/app/core/database.py) (`init_db`) verifica al iniciar el servidor que existan la columna `user_id`, su índice, su llave foránea y la regla de unicidad por usuario, y las crea si faltan. Así, una instalación que no haya corrido las migraciones queda igualmente protegida.
- **Borrador del navegador separado por usuario** (sección 7) y **canales de sincronización entre ventanas** también separados por usuario.

Para aplicar las migraciones en una instalación nueva:

```powershell
cd backend
..\python\python.exe -m alembic upgrade head
```

---

## 12. Pensando en vender la aplicación: hoja de ruta comercial

### 12.1 Lo que ya está listo ✅

- **Muchos usuarios a la vez**, cada uno con sus proyectos completamente aislados.
- **Inicio de sesión centralizado (SSO)** y **permisos por rol**, administrables sin tocar el código.
- **Revocación de acceso en segundos** (desactivar un usuario o quitarle un permiso).
- **Pool de conexiones** y cachés compartidas para atender carga concurrente (ver [informe-rendimiento-radioenlaces.md](informe-rendimiento-radioenlaces.md)).
- **Arquitectura limpia** (dominio → casos de uso → infraestructura → API): agregar nuevas reglas de negocio no obliga a reescribir lo existente.
- **Pruebas automáticas** que impiden que un cambio futuro rompa el aislamiento sin que nadie lo note.

### 12.2 El siguiente paso natural: separar por empresa (multi-tenant) 🏢

Hoy el aislamiento es **por persona**. Si se vende a **varias empresas cliente**, normalmente se quiere un nivel más: que los ingenieros de una misma empresa puedan **compartir** proyectos entre ellos, pero **nunca** con otra empresa.

La base actual facilita mucho este paso, porque el patrón ya existe; solo hay que añadir un nivel más arriba:

```mermaid
flowchart TB
    T1["🏢 Empresa A (tenant)"] --> U1["👤 Ingeniero A1"]
    T1 --> U2["👤 Ingeniero A2"]
    T2["🏢 Empresa B (tenant)"] --> U3["👤 Ingeniero B1"]
    U1 --> P1["📁 Proyectos de A1"]
    U2 --> P2["📁 Proyectos de A2"]
    U3 --> P3["📁 Proyectos de B1"]
```

Cambios sugeridos (en orden):

1. **Tabla `organizations`** (empresas cliente) y columna `organization_id` en `users` y `projects`, con índice y llave foránea, mediante una nueva migración Alembic.
2. **Propagar la empresa desde `ans-core`** en el token o en `/auth/me`, y añadir `organization_id` al contexto de sesión (`AuthenticatedSsoContext`).
3. **Filtrar en el repositorio** por `organization_id` además de (o en lugar de) `user_id`, siguiendo exactamente el mismo patrón `*_for_owner` actual.
4. **Decidir la política de compartición** dentro de la empresa: privado por defecto, compartido con el equipo, o roles de lectura/edición por proyecto.
5. **Catálogo por empresa (opcional):** mantener el catálogo global y permitir equipos privados por cliente (`organization_id` nulo = global).
6. **Planes y límites comerciales:** número máximo de usuarios, de proyectos o de informes por mes según el plan contratado.
7. **Auditoría:** registrar quién creó, modificó o borró cada proyecto y cuándo (muy valorado en ventas corporativas).
8. **Configuración comercial:** hoy `ALLOWED_EMAIL_DOMAINS` restringe el acceso a dominios de ANS; para clientes externos debe administrarse por empresa en `ans-core`.

### 12.3 Otras recomendaciones antes de comercializar

| Tema | Recomendación |
| :--- | :--- |
| **Proyectos en la nube** | Hoy el trabajo diario vive en el borrador del navegador y en archivos `.ansp`. La API `/api/v1/projects` ya existe y está aislada; conectarla a la interfaz (lista "Mis proyectos", guardar/abrir) permitiría trabajar desde cualquier computador. |
| **Copias de seguridad** | Programar respaldos automáticos de la base `ans_radio`. |
| **Eliminación de cuentas** | Hoy, si se borra un usuario, sus proyectos quedan sin dueño (`ON DELETE SET NULL`) e inaccesibles. Definir una política clara (borrar, transferir o archivar) acorde con la ley de protección de datos (Ley 1581 de 2012 en Colombia). |
| **Secretos en producción** | Cambiar `JWT_SECRET_KEY` y demás claves del `.env` por valores largos y aleatorios; nunca subir `.env` al repositorio. |
| **Errores silenciosos al arrancar** | `init_db` ignora errores para no impedir el arranque; en producción conviene registrarlos en los logs. |

---

## 13. Guía rápida para desarrolladores: reglas que no se pueden romper

Si vas a agregar una nueva funcionalidad que guarde datos de usuario (por ejemplo, "plantillas personales" o "favoritos"), sigue esta lista:

- [ ] **La tabla nueva tiene `user_id`** con llave foránea a `users.id` e índice.
- [ ] **Las reglas de unicidad incluyen `user_id`** (por ejemplo, `UNIQUE (user_id, nombre)`), nunca solo el nombre.
- [ ] **El repositorio solo expone funciones `*_for_owner`** que exigen el dueño. Nada de "traer todo" o "traer por ID" sin dueño.
- [ ] **El dueño sale siempre de `ctx.local_user_id`** (el contexto de sesión), **jamás** del cuerpo de la petición, la URL o una cabecera enviada por el navegador.
- [ ] **Se descartan los campos `id` y `user_id`** que vengan del navegador al crear o actualizar.
- [ ] **Si no es suyo, responde 404**, no 403, y con un mensaje que no revele que existe.
- [ ] **El endpoint usa `require_permission(...)`** con el permiso adecuado.
- [ ] **Si guardas algo en el navegador**, usa `workspaceStorageAdapter` o una clave con el sufijo `::usuario`.
- [ ] **Hay una migración Alembic** para el cambio de estructura.
- [ ] **Hay una prueba con dos usuarios** que demuestra que B no puede ver ni tocar lo de A.

Ejemplo del patrón correcto en un endpoint:

```python
@router.get("/{item_id}")
def get_item(
    item_id: int,
    ctx: AuthenticatedSsoContext = Depends(require_permission(RADIO_MODULE_ACCESS)),
    session: Session = Depends(get_session),
):
    # El dueño SIEMPRE viene del contexto de sesión, nunca del cliente.
    item = repo.get_by_id_for_owner(item_id, ctx.local_user_id)
    if item is None:
        raise HTTPException(status_code=404, detail="No encontrado.")
    return item
```

---

## 14. Mapa de archivos importantes

| Área | Archivo | Para qué sirve |
| :--- | :--- | :--- |
| Conexión BD | [database.py](../backend/app/core/database.py) | Pool de conexiones y verificación de estructura al arrancar. |
| Modelo usuario | [user.py](../backend/app/infrastructure/database/models/user.py) | Tabla `users` (usuario espejo). |
| Modelo proyecto | [project.py](../backend/app/infrastructure/database/models/project.py) | Tabla `projects`, `user_id` y unicidad `(user_id, nombre)`. |
| Repositorio | [project_repository.py](../backend/app/infrastructure/repositories/project_repository.py) | Todas las consultas filtradas por dueño. |
| Caso de uso | [project_use_case.py](../backend/app/use_cases/projects/project_use_case.py) | Reglas de negocio: nombres, geodesia, dueño forzado. |
| Endpoints | [projects.py](../backend/app/api/v1/endpoints/projects.py) | API REST `/api/v1/projects`. |
| Seguridad | [security.py](../backend/app/core/security.py) | Contexto de sesión y `require_permission`. |
| Verificación token | [core_jwt_verifier.py](../backend/app/infrastructure/security/core_jwt_verifier.py) | Valida el carné RS256 de `ans-core`. |
| Permisos | [core_permission_resolver.py](../backend/app/infrastructure/security/core_permission_resolver.py) | Permisos en tiempo real (Redis / `/auth/me`). |
| Usuario espejo | [shadow_user_sync.py](../backend/app/infrastructure/security/shadow_user_sync.py) | Crea/actualiza el usuario local por correo. |
| Lista de permisos | [permissions.py](../backend/app/domain/permissions.py) | Permisos oficiales del módulo. |
| Migraciones | [alembic/versions](../backend/alembic/versions) | Historial de cambios de la base. |
| Pruebas | [test_project_isolation.py](../backend/tests/test_project_isolation.py) | Demuestran el aislamiento. |
| Borrador navegador | [workspaceStorageAdapter.ts](../frontend/src/store/persistence/workspaceStorageAdapter.ts) | `localStorage` separado por usuario. |
| Estado global | [useLinkStore.ts](../frontend/src/store/useLinkStore.ts) | Qué se guarda y cómo se cambia de usuario. |
| Sesión frontend | [useAuthStore.ts](../frontend/src/store/useAuthStore.ts) | Inicio, cambio y cierre de sesión. |
| Archivos `.ansp` | [projectSlice.ts](../frontend/src/store/slices/projectSlice.ts) | Exportar e importar proyectos. |
| Sincronización ventanas | [workspaceTabSync.ts](../frontend/src/utils/workspaceTabSync.ts) | Canal entre pestañas separado por usuario. |

---

## 15. Preguntas frecuentes

**¿Un administrador puede ver los proyectos de todos desde la aplicación?**
No. Hoy ni siquiera un administrador puede ver proyectos ajenos desde la interfaz o la API: el aislamiento aplica a todos por igual. Solo quien tenga acceso directo a la base de datos podría consultarlos. Si en el futuro se necesita un "modo supervisor", debe crearse como un permiso explícito y auditado.

**Si borro el caché del navegador, ¿pierdo mi trabajo?**
Pierdes el **borrador automático** de ese navegador. Por eso se recomienda exportar a `.ansp` los proyectos importantes (y, a futuro, guardarlos en la nube mediante la API de proyectos).

**¿Qué pasa si cambio mi nombre o foto en Google / Suite ANS?**
El usuario espejo se actualiza solo en tu siguiente petición (o a más tardar en 5 minutos). Tus proyectos no se ven afectados, porque están ligados a tu `id` local, que nunca cambia.

**¿Qué pasa si me cambian el correo?**
El sistema identifica a las personas por su correo. Un correo nuevo se trataría como un usuario nuevo. Para conservar los proyectos, un administrador debe actualizar el correo del usuario espejo en la tabla `users` antes del primer ingreso con el correo nuevo.

**¿Dos personas pueden tener un proyecto con el mismo nombre?**
Sí. La regla de nombre único aplica solo dentro de los proyectos de cada persona.

**¿Qué ve alguien que intenta abrir un proyecto ajeno?**
Un simple "Proyecto no encontrado". No puede saber si el proyecto existe ni de quién es.

**¿Cuánto tarda en aplicarse si se le quita el acceso a alguien?**
Unos pocos segundos (caché de permisos de 5 s, o inmediato si se usa Redis con invalidación).
