---
name: mangiar-offline
description: Modo offline de Mangiar v2 (locales sin internet, ej. bares de playa) — diseño decidido, sincronización nube↔PC local, servidor local dentro de Electron. Usar al implementar cualquier parte del modo offline, Y TAMBIÉN al agregar un modelo de Prisma nuevo, una dependencia de un servicio externo (mails, AFIP, pagos, mapas), un uso nuevo de Redis, o código que lea la URL de la API — hay reglas que rigen desde ya para no romper la viabilidad del modo offline.
---

# Mangiar v2 — Modo offline

> **Estado (2026-12-23): fases 1 (servidor local) y 2 (URL de la API al ejecutar) IMPLEMENTADAS** (ramas `feat/offline-fase1` y `feat/offline-fase2`). Hoy la app de escritorio puede arrancar en modo `cloud` o `local`. **No** existen todavía: el interruptor en Configuración, el bloqueo en la nube, el registro de cambios, la copia siempre al día ni la sincronización. Plan completo: `C:\Users\renzo\.claude\plans\mangiar-modo-offline.md`.

## Para qué

Vender Mangiar a locales **sin internet** (bares de playa alejados). Algunos clientes tienen internet de vez en cuando; otros **nunca**, y para esos hay un servicio de instalación y mantenimiento manual (un técnico).

**La versión offline tiene funcionalidades reducidas a propósito** (confirmado por el usuario). No intentar replicar todo.

## Diseño: traspaso de autoridad, no detección de internet

> **Revisión 2026-12-23: sistema HÍBRIDO** (decisión del usuario). El caso principal no es el cliente 100 % offline (es una excepción), sino **el cliente online que sufre un corte** y tiene que seguir vendiendo. Por eso:
> - **Copia local siempre al día** (opt-in, ADMIN: "preparar esta PC para modo offline"). Mientras hay internet, la PC principal mantiene su Postgres local actualizado en segundo plano. Pasar a offline (con hotspot) es tomar el bloqueo y bajar el último delta: segundos. Volver es subir solo lo que cambió localmente.
> - **Registro de cambios con triggers de Postgres** (`SyncChange`, triggers por sentencia con tablas de transición, `NOTIFY`), en la nube y en la base local. Es la **excepción documentada** a la regla de no escribir SQL de migración a mano: el SQL lo **genera un script** a partir del schema, no se escribe a mano.
> - **Aviso en vez de consulta periódica:** `NOTIFY` → la API agrupa por restaurante cada 15–30 s → evento `sync:changes` por WebSocket a la PC. Sin movimiento, la carga es cero. Más una verificación cada 10 minutos.
> - **Opción A:** pasar a offline siempre requiere conectarse un momento, aunque sea con hotspot. El offline de emergencia sin ninguna conexión (con reglas de conflicto) queda para más adelante.
> - **Nunca ralentizar la interfaz ni sobrecargar la nube:** la copia corre en el main de Electron, en lotes; en la nube son consultas por índice, avisos agrupados, una sola PC por restaurante y retención de 7 días.
> - **Interruptor manual (ADMIN)**, más el aviso "Sin conexión con el servidor. ¿Pasar a modo offline?" cuando un pedido falla por red. Reacciona al error, sin consultar la conexión todo el tiempo.
>
> Lo de abajo describe el flujo base (bloqueo y autoridad única), que sigue vigente. Lo que cambia es **cómo** se mueven los datos: incremental, no "copia completa / subida completa". Detalle y fases en el plan.

- Un interruptor **"Modo offline"** en la configuración del restaurante: **solo ADMIN**, solo desde Electron, en la PC principal del local.
- **Activarlo** (requiere internet, ya sea en la oficina del técnico o con hotspot):
  - La nube marca el restaurante como "en modo offline en el dispositivo D desde la fecha T".
  - La PC baja una copia completa de los datos del restaurante.
  - La PC pasa a ser el **único escritor**.
- **Mientras dura**, la nube **bloquea todo lo de ese restaurante** (no solo las escrituras), salvo auth, el estado offline y los endpoints de sincronización. La web muestra una pantalla completa: "Este restaurante está en modo offline. Los datos están en la PC del local", con la fecha de la última sincronización (D5).
- **"Sincronizar ahora"** sube una copia de respaldo a la nube sin salir del modo offline. **Solo mueve datos, nunca actualiza la app** (decisión del usuario): las actualizaciones van por Configuración → Versión (`mangiar-versioning`).
- **Desactivarlo** sube todo, libera el bloqueo y la app vuelve a la nube.
- Como hay un solo escritor, **no hay resolución de conflictos**. La subida es "la copia local es la verdad": upsert de todo y borrado en la nube de lo que ya no existe local, en una sola transacción e idempotente.
- **Clientes que nunca tienen internet:** sincronizan con el **hotspot del celular del técnico**, usando el mismo botón (P1). No hay sincronización por archivo.
- **Nada de detectar la conexión automáticamente ni sincronizar en los dos sentidos.** Es una decisión, no una limitación pendiente.

## Alcance por versión

| | Esta versión (offline v1) | v3 |
|---|---|---|
| Terminales | **Una sola**: la PC principal, con el servidor local escuchando en `127.0.0.1` | Varias por la red local (D1) |
| Celulares de los mozos | No: solo funcionan con la nube (D4) | Sí, con el servidor local sirviendo la interfaz por WiFi |
| Facturación AFIP | **Deshabilitada.** Aviso en `/invoices` y al cerrar una venta; botón "Facturar" deshabilitado; la venta se cierra igual (D3) | A definir (CAEA, cola de pendientes) |
| Mails | No salen. El reseteo de contraseña lo hace el ADMIN desde `/settings/users` | — |
| Actualizaciones | **Separadas de la sincronización**: "Sincronizar ahora" mueve solo datos. La versión se actualiza desde Configuración → Versión (ADMIN, cuando hay internet; ver `mangiar-versioning`) o, sin internet, con el instalador en un pendrive. El servidor local corre las migraciones al arrancar | — |

"Dejar todo preparado para v3" significa: la dirección de escucha del servidor local, la URL de la API (definida al ejecutar) y el CORS quedan **parametrizados**, aunque en v1 solo se use `localhost`.

**Web pública y cartas QR** (`apps/web`, `mangiar-web`/`mangiar-carta`): necesitan internet por definición (el comensal escanea desde su celular contra la nube). En modo offline la carta QR no está disponible y no hay nada que degradar dentro de la venta. Las cartas (`Menu`/`MenuSection`/`MenuItem`) sí son datos del restaurante: `Menu` tiene `restaurantId` y los hijos cuelgan de él, así que entran en la copia o subida como el resto.

## Servidor local: lo que está construido (fase 1)

**Cómo probarlo hoy:**
1. `pnpm --filter api bundle:local` (`nest build` + esbuild). Si ya corre el watcher de `pnpm dev`, **no** usar `bundle:local`, que corre `nest build` y le pisa el `dist`: correr solo `node apps/api/scripts/bundle-local.mjs`. Sale en `apps/api/dist-local/`.
2. `pnpm --filter desktop build` y lanzar Electron con `MANGIAR_LOCAL_SERVER=1` (sirve tanto `pnpm dev`/`electron .` con Vite como el `.exe` empaquetado). **No hace falta recompilar la interfaz**: la URL del servidor local se define al ejecutar (fase 2).
3. Con `pnpm dev` abierto, lanzar la segunda instancia con `--user-data-dir=<temporal>` (bloqueo de instancia única).
4. La base local arranca vacía: para entrar hay que crear una cuenta con una invitación insertada en esa base (la copia desde la nube llega en la fase 5).

**Modo del arranque (fase 2, `apps/desktop/src/main/server-mode.ts`):**
- El main decide **al arrancar** `cloud` o `local`: con `MANGIAR_LOCAL_SERVER=1`, o con `serverMode: "local"` guardado en electron-store (`mangiar-config.json`), que es lo que va a escribir el interruptor.
- Si es `local`, levanta el servidor local **antes** de abrir la ventana. Si no levanta, avisa y sigue en `cloud`: nunca deja una app inservible.
- La config viaja al preload por `webPreferences.additionalArguments` (`--mangiar-runtime=<json>`). El preload expone `window.electron.runtime = { mode, apiBaseUrl, setMode }`; `setMode` guarda el modo y **reinicia la app** (`runtime:set-mode`). Cambiar de modo siempre implica reiniciar: nunca queda una pantalla a medio camino entre dos bases.
- `api-client.ts` y `socket.ts` resuelven la URL así: `window.electron.runtime.apiBaseUrl` → `VITE_API_URL` → relativa. **Un mismo build sirve para la nube y para el servidor local** (verificado con el `.exe`: compilado con una URL de nube inventada, en modo local REST y WebSocket fueron solo a `127.0.0.1:39100`).
- **La sesión se guarda separada por modo:** `mangiar-auth` (nube, la clave de siempre) y `mangiar-auth:local`. Un token de un lado no sirve en el otro (otras claves JWT), y al volver a la nube la sesión sigue ahí.

**Piezas** (todo escucha solo en `127.0.0.1`):

- **Desktop**
  - `apps/desktop/src/main/local-server.ts`: arranca Postgres y después la API con `utilityProcess.fork` (Node de Electron), espera `/health` y apaga todo en `before-quit`.
  - Puertos (API **39100**, Postgres **39101**), contraseña de Postgres y secretos JWT: se generan una vez por PC y quedan en `electron-store` (`mangiar-config.json`, clave `localServer`).
  - Logs en `userData/logs/local-api.log` y `local-postgres.log`. Datos en `userData/local-server/pgdata`.
- **`apps/desktop/src/main/postgres.ts`**: maneja **`initdb`/`pg_ctl` directo**. Se probó y **se descartó la librería `embedded-postgres`**: en Windows frena con `taskkill /f` (un corte de luz en cada cierre) y calcula las rutas de los binarios desde el asar.
  - Binarios: paquete `@embedded-postgres/windows-x64@16.9.0-beta.15` (Postgres 16.9, como producción; el `-beta.N` es la numeración del paquete), como **devDependency**.
  - Empaquetado: `extraResources` → `resources/postgres`, **fuera del asar** (un `.exe` dentro del asar no se ejecuta), sin `share/locale`.
  - Su postinstall está en `false` en `allowBuilds`: en Windows solo recrea symlinks de una lista vacía.
- **Gotchas de `postgres.ts` (no tocar sin entenderlos):**
  - **`timezone=UTC` obligatorio:** sin él, initdb toma la zona de Windows (−03) y todo lo que la base fecha sola (`@default(now())` → `CURRENT_TIMESTAMP` en columnas `timestamp` sin zona) queda 3 h corrido, porque Prisma las lee como UTC. Se detectó en las pruebas.
  - **`pg_ctl start` se lanza con `stdio: "ignore"`:** el `postgres` que queda corriendo hereda la salida, y con `execFile` la promesa nunca resuelve.
  - **Apagado siempre con `pg_ctl stop -m fast`** (checkpoint limpio). Si quedó corriendo de una sesión anterior, `start()` lo reutiliza.
  - **initdb con UTF-8 y orden alfabético en español:** `--locale=C --locale-provider=icu --icu-locale=es-AR`, así que "Álamo" va después de "agua" y "ñandú" después de "naranja".
- **API (`apps/api`)**
  - `src/local/main-local.ts`: crea la base si falta (`ensureLocalDatabase`), migra (`migrate-local.ts`) y llama a `bootstrap()` (`src/bootstrap.ts`; la nube entra por `src/main.ts`, que solo llama a `bootstrap()`).
  - `migrate-local.ts`: aplica `prisma/migrations/*/migration.sql` en orden y los registra en `_prisma_migrations` con el **mismo formato que Prisma** (checksum = SHA-256 del archivo). Verificado: `prisma migrate status` y `migrate diff` contra una base migrada así dan "up to date" y vacío.
  - `scripts/bundle-local.mjs`: un solo `.cjs` con esbuild.
    - Externos: los opcionales de Nest/pg y `facturas`, que en local no se usa.
    - `import.meta.url` se define desde `__filename`, porque `@nestjs/swagger` lo usa al importarse.
- **Modo de la API: `DEPLOYMENT_MODE=local`** (`app.isLocal`):
  - No exige `APP_URL`, `PUBLIC_WEB_URL` ni Resend.
  - Ignora cualquier `.env` (`ignoreEnvFile`).
  - Facturar devuelve 409 "La facturación electrónica no está disponible en modo offline…" (`InvoicesService.createForOrder`).
  - `HOST=127.0.0.1` fija la interfaz de escucha (nueva variable `HOST`; en la nube queda vacía y escucha en todas).
- **`KeyValueStore`** (`src/common/kv/`) reemplazó al cliente Redis directo: `REDIS_URL=memory://` usa memoria y cualquier otra URL usa Redis. **Bull se eliminó** (no tenía colas). **`bcrypt` → `bcryptjs`** (JS puro; verificado que valida los hashes existentes en los dos sentidos). Es lo que permite correr la API con el Node de Electron sin módulos nativos.
- **Interfaz:** el logo viene de `apps/app/src/assets/logo.svg`, no de Cloudinary. **La app no puede cargar nada de internet** (imágenes, fuentes, CDNs), porque offline se ve rota. Las pruebas registran todos los hosts contactados por la ventana: tiene que dar solo `app://mangiar` y `127.0.0.1`.
- **Se eliminó el esqueleto SQLite/Drizzle** (`db.ts`, `schema.ts`, `better-sqlite3`, `drizzle-*`, el postinstall de `electron-rebuild`).

**Medido (2026-12-23):**
- Primer arranque (initdb + 24 migraciones): unos 14–24 s. Arranques siguientes: unos 7 s.
- App empaquetada sin comprimir: 461 MB, de los cuales unos 330 son Electron, 78 Postgres y 13 la API.
- Probado en desarrollo y con el `.exe` empaquetado: alta, login por la interfaz, producto, caja, pedido y cobro, persistencia entre arranques y apagado limpio.
- **Falta la prueba con la red realmente desconectada:** la hace el usuario.

**Decisiones del diseño que siguen vigentes:**
- Los secretos de AFIP no bajan a la PC (fase 4: la copia excluye `certificate`, `privateKey`, `wsaaToken` y `wsaaSign`).
- La `FISCAL_ENCRYPTION_KEY` del servidor local es aleatoria por PC y nunca cifra nada real.

## Reglas que rigen DESDE YA para todo código nuevo

Sirven para que el modo offline siga siendo viable sin reescrituras. Romper alguna es una decisión que hay que consultar, no un detalle.

1. **Todo modelo de Prisma con datos de un restaurante lleva `restaurantId`** (con FK e índice), o cuelga de uno que lo tiene, como `OrderItem` de `Order`. Es el alcance de la copia y de la subida. Un modelo hijo nuevo **sin** `restaurantId` hay que sumarlo explícitamente a la exportación cuando exista.
2. **IDs `cuid()`** (`@id @default(cuid())`) en todo lo que se sincroniza. Nunca `autoincrement`: chocaría entre la PC y la nube.
3. **Nada de dependencias duras nuevas de Redis, Bull ni servicios externos en flujos CORE.** El estado efímero va por `KeyValueStore` (`src/common/kv/`), nunca por un cliente Redis directo: si algo no entra en esa interfaz (`get`, `setWithTtl`, `setIfAbsent`, `compareAndDelete`), no va. Bull ya no existe.
4. **Toda funcionalidad que necesite internet** (mails, AFIP, pagos como MercadoPago, mapas o geocoding, webhooks) tiene que **degradarse con un mensaje claro** en modo offline y **nunca bloquear el cierre de una venta**. Es el mismo criterio que la degradación por módulos de `mangiar-architecture`.
5. **Postgres sí, extensiones no:** el SQL crudo con funciones estándar de Postgres está bien, pero nada de extensiones (PostGIS, `pg_trgm`, etc.) sin confirmar que el Postgres embebido las trae.
6. **Solo `apps/app/src/lib/api-client.ts` y `socket.ts` resuelven la URL de la API** (`window.electron.runtime.apiBaseUrl` → `VITE_API_URL`). Todo lo demás usa `apiClient`, `absoluteApiBaseUrl()` o el socket singleton. Lo mismo para todo estado persistido que dependa del servidor: si queda guardado en el escritorio, va separado por modo, como la sesión.
7. **No guardar archivos en el disco del servidor** (uploads) sin un plan de sincronización. Hoy no hay ninguno.
8. **Un secreto nuevo, por defecto, no baja a la PC del local.** Si hace falta offline, justificarlo en esta skill.
9. **La app de escritorio no carga recursos de internet** (imágenes, fuentes, scripts de CDN): todo va incluido en el build de `apps/app`. La web pública (`apps/web`) sí puede, porque necesita internet igual.
10. **Nada de módulos nativos nuevos en la API**: corre con el Node de Electron en el servidor local. Por eso `bcryptjs` y no `bcrypt`.
11. **Modelo nuevo con datos de un restaurante → volver a correr el generador de triggers** (`apps/api/scripts/generate-sync-triggers`, cuando exista — fase 4) y sumar la migración que sale. Sin trigger, los cambios de esa tabla no llegan a la copia local.
