---
name: mangiar-offline
description: Modo offline de Mangiar v2 (locales sin internet, ej. bares de playa) — diseño decidido, sincronización nube↔PC local, servidor local dentro de Electron. Usar al implementar cualquier parte del modo offline, Y TAMBIÉN al agregar un modelo de Prisma nuevo, una dependencia de un servicio externo (mails, AFIP, pagos, mapas), un uso nuevo de Redis, o código que lea la URL de la API — hay reglas que rigen desde ya para no romper la viabilidad del modo offline.
---

# Mangiar v2 — Modo offline

> **Estado (2026-12-28): fases 1 a 6 IMPLEMENTADAS** (servidor local, URL de la API al ejecutar, bloqueo en la nube, registro de cambios, copia siempre al día con pase a offline y vuelta, y la pantalla en Configuración). Pendiente: backups locales automáticos, avisos de facturación en checkout/`/invoices` y actualizaciones manuales (fases 7 a 10). Plan completo: `C:\Users\renzo\.claude\plans\mangiar-modo-offline.md`.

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

## Bloqueo en la nube (fase 3)

- **`Restaurant`**: `offlineDeviceId` (PC que tiene el control; `null` = en la nube), `offlineSince`, `offlineByUserId` (sin FK, informativo) y `lastOfflineSyncAt`. Auditoría: `OFFLINE_MODE_ENABLED`, `OFFLINE_MODE_DISABLED`, `OFFLINE_FORCE_RELEASED`.
- **Módulo `apps/api/src/modules/offline/`**, todo `@AllowWhileOffline()`:
  - `GET /offline/status`: cualquier rol.
  - `POST /offline/lease { deviceId }`: ADMIN. Toma el control; repetido desde la misma PC no hace nada nuevo; si lo tiene otra PC, 409.
  - `POST /offline/release { deviceId }`: ADMIN. Solo la PC que tiene el control; si ya está en la nube, no hace nada.
  - `POST /offline/force-release`: ADMIN. Para una PC perdida o rota; lo que esa PC no sincronizó queda afuera.
  - Tomar y liberar son `updateMany` condicionales sobre `offlineDeviceId`: si dos PCs lo intentan a la vez, gana una sola.
  - En el servidor local, estos endpoints devuelven 400: el bloqueo es un concepto de la nube.
- **`OfflineLockInterceptor`** (global, `APP_INTERCEPTOR` registrado en `OfflineModule`):
  - Con el restaurante bloqueado, **todo** request autenticado responde `423` con `code: "RESTAURANT_OFFLINE"` (`RESTAURANT_OFFLINE_ERROR_CODE` en shared) y `details: OfflineStatus`.
  - Corre después de los guards. El estado viene en `req.user.restaurantOffline`, que `JwtAccessStrategy` resuelve **en la misma consulta del usuario**: no suma consultas.
  - Los endpoints públicos (sin usuario, como las cartas QR) no se tocan.
  - En el servidor local (`isLocal`) no hace nada. Esto importa: la copia de la fase 5 va a traer la fila del restaurante **con** la marca de offline puesta.
- **`HttpExceptionFilter`** ahora pasa `code` y `details` cuando una `HttpException` los trae en su respuesta (nunca de errores internos). Patrón para cualquier error al que el cliente deba reaccionar sin parsear el mensaje.
- **WebSocket**: en la nube, `EventsGateway` rechaza la conexión de un restaurante bloqueado (en el servidor local no).
- **Web**: el interceptor de `api-client.ts` detecta el `423 RESTAURANT_OFFLINE` y activa `useOfflineLockStore`. `AppShell` muestra `RestaurantOfflineNotice` a pantalla completa, con desde cuándo, la última sincronización, "Reintentar" (consulta `/offline/status` y, si ya volvió a la nube, limpia el bloqueo e invalida las queries) y "Cerrar sesión".

## Registro de cambios (fase 4)

- **`SyncChange`** (`seq BIGSERIAL`, `restaurantId`, `tableName`, `rowId`, `op` I/U/D, `changedAt`; índices `(restaurantId, seq)` y `(changedAt)`). Sin FK a `Restaurant` a propósito. Existe en la nube **y** en la base local (las migraciones son las mismas).
- **Triggers generados por `apps/api/scripts/generate-sync-triggers.mjs`** a partir de `schema.prisma` (migración `*_sync_triggers`). Es la **excepción documentada** a "no escribir SQL de migración a mano": el SQL lo genera el script.
  - **Por sentencia, con tablas de transición:** un `createMany` de mil filas cuesta un solo `INSERT` en el registro.
  - **Las tablas hijas sin `restaurantId`** llegan al restaurante por el camino más corto de claves obligatorias. Por ejemplo, `CashMovement`: `sessionId → CashRegisterSession → cashRegisterId → CashRegister`. El encabezado de la migración generada lista el camino de cada tabla.
  - **Borrados en cascada:** cuando cae el padre, las hijas no se registran (el padre ya no existe para resolver el restaurante). No hace falta: el borrado del padre sí queda y la copia local borra en cascada igual, porque tiene las mismas FKs.
  - **Excluidas** (con el motivo, en el script): `PasswordResetToken`, `RegistrationInvite`, `ReservedSlug`, `SyncChange` y `SyncLog`. **Cualquier modelo nuevo entra solo** al regenerar.
  - **Todo es idempotente** (`CREATE OR REPLACE`, `DROP TRIGGER IF EXISTS`): cada migración generada reinstala todos los triggers.
  - **`--check`** (con `DATABASE_URL`) falla si alguna tabla registrada no tiene sus tres triggers. Prisma no ve los triggers: `migrate diff` y `migrate status` siguen limpios.
- **Aviso:** un único trigger sobre `SyncChange` hace `pg_notify('mangiar_sync', restaurantId)` una vez por restaurante y por sentencia (Postgres además junta los repetidos de una transacción).
  - En la **nube**, `SyncNotifierService` (`modules/sync/`) tiene una conexión dedicada con `LISTEN` (con reconexión), junta los avisos por restaurante y cada **15 s** emite `sync:changes { restaurantId }` a la sala `mirror:<restaurantId>`.
  - La PC con la copia entra a esa sala con el mensaje `subscribe:mirror`, para no mandarle esos avisos a cada tablet.
  - En el servidor local no corre.
- **Retención** (`SyncRetentionService`): borra en lotes de 5.000 las filas de más de **7 días en la nube** y **30 en el servidor local**. Corre al minuto de arrancar y después cada hora.
- **Medido (2026-12-28, Postgres 16):**
  - Una inserción típica de una request: **+0,1 ms**.
  - 5.000 filas en una sentencia: **+40 ms** en total (unos 8 µs por fila).
  - La consulta "lo posterior a N" de un restaurante usa el índice `SyncChange_restaurantId_seq_idx`.
  - Por WebSocket llega **un** aviso para toda una ráfaga de cambios.
  - Los cambios de un restaurante no aparecen como de otro.
- **Probar sin Docker:** con los binarios de `apps/desktop/node_modules/@embedded-postgres/windows-x64/native/bin` se puede levantar un Postgres temporal (`initdb --auth=trust`, `pg_ctl start -o "-p 39190 -c timezone=UTC"`, con la salida redirigida a un archivo). Algunos puertos altos (por ejemplo 55432) los reserva Windows cuando Docker o Hyper-V están activos y dan "Permission denied": usar uno del rango 391xx.

## Copia siempre al día y pase a offline (fase 5)

**Token de la PC (nube, `modules/sync/sync-device.service.ts`).**
- `POST /sync/devices { deviceId }` (ADMIN, con su sesión) registra la PC en `Restaurant.mirrorDeviceId`/`mirrorEnabledAt` y devuelve un **token de dispositivo**. `DELETE /sync/devices` la da de baja.
- El token se firma con `accessSecret + ":sync-device"`, así nunca sirve como token de usuario ni al revés (verificado: 401 en los dos sentidos).
- Vale mientras la PC siga registrada: registrar otra lo revoca.
- `SyncDeviceGuard` lo valida y, con el restaurante en modo offline, deja pasar **solo** a la PC que tiene el control (423 para cualquier otra).

**Endpoints de la PC (`SyncController`, token de dispositivo, 600 req/min).**
- `GET /sync/snapshot`: `{ startSeq, tables }`.
- `GET /sync/snapshot/:table?after&limit`: copia completa, paginada por id.
- `GET /sync/changes?after`: `{ reset, upserts, deletes, lastSeq, safeSeq, hasMore }`.
- `POST /sync/lease` y `/sync/release`.
- `POST /sync/upload { upserts, deletes }`.
- `POST /sync/upload/complete`: marca `lastOfflineSyncAt` y audita `OFFLINE_SYNC_UPLOADED`.
- No pasan por el 423 de usuarios, porque no hay `req.user`. El body JSON admite hasta 10 MB (`bootstrap.ts`).

**Núcleo compartido (`apps/api/src/sync-core/sync-sql.ts`).** Lo usan la nube (Prisma `$queryRawUnsafe`) y la PC (`pg`).
- **Sin código por tabla:** lee con `row_to_json` y escribe con `json_populate_recordset` + upsert por `id`.
- **Tablas y orden:** salen de `sync_tables()`; **qué filas son de un restaurante:** de `sync_scope_<Tabla>(rid)`. Las dos funciones las genera el mismo script que los triggers.
- **Se aplica el estado actual de cada fila, no la operación:** reintentar o aplicar fuera de orden da el mismo resultado.
- **Cursor seguro** (`CURSOR_SAFETY_MS` = 60 s): un seq se asigna al escribir pero se ve recién al commitear. Por eso la PC avanza el cursor solo hasta `safeSeq` (cambios de hace más de 60 s) y relee esa ventana en cada bajada.
- **`reset: true`** si la retención ya borró cambios posteriores al cursor: la PC rehace la copia completa.

**Seguridad de la subida (`SyncDataService.upload`).** Va en una transacción por lote.
- Solo la PC con el control.
- Solo tablas `syncable` (`FiscalConfiguration` → 400).
- Si una fila **existente** es de otro restaurante, o una fila subida queda fuera del restaurante, se rechaza todo (403).
- De `Restaurant`, la nube conserva siempre sus campos (`CLOUD_OWNED_RESTAURANT_FIELDS`: offline* y mirror*).
- Todo esto está verificado con pruebas de ataque reales.

**Proceso de sincronización de la PC (`apps/api/src/local/sync-worker.ts`, empaquetado como `dist-local/sync-worker.cjs`).**
- Lo lanza el escritorio con `utilityProcess` (`apps/desktop/src/main/mirror.ts`): nunca corre en el main ni en la interfaz.
- Su estado (cursor, `snapshotDone`, `offlineMarker`) va en la tabla local `_mangiar_sync_state`, que **no es un modelo de Prisma**: solo existe en la base de la PC.
- **Rol `mirror` (modo nube):** la primera vez hace `TRUNCATE` + copia completa. Después escucha `sync:changes` en la sala `mirror:<rid>` (con su token de dispositivo; el gateway no deja que un dispositivo entre a la sala del restaurante) y hace una bajada de respaldo cada 10 minutos. Las bajadas no se pisan entre sí.
- **Rol `local` (modo offline):** espera órdenes.
- **Todo lo que viene de la nube se aplica con `SET LOCAL session_replication_role = replica`:** los triggers locales no se disparan, así **el registro local contiene solo lo hecho en la PC**, que es exactamente lo que hay que subir. Es la pieza clave: verificado que queda vacío mientras solo se baja.
- **`go-offline`:** `POST /sync/lease` → baja el último delta → `offlineMarker` = máximo seq local.
- **`upload { release }`:** sube el estado actual de lo cambiado desde la marca, en lotes de 300 (altas padres primero, bajas hijos primero) → `complete` → con `release`, libera el control y vuelve al rol `mirror`.
- Usa **dos conexiones**: una para aplicar (transacciones) y otra para leer el estado.
- La retención **local** nunca borra cambios posteriores a `offlineMarker`.

**Escritorio (`mirror.ts`).**
- El Postgres embebido arranca una sola vez (`ensureLocalPostgres` en `local-server.ts`) y lo comparten la API local y el proceso de sincronización. En modo nube, con la PC preparada, también arranca, para mantener la copia.
- **IPC y preload `window.electron.mirror`:**
  - `getState()`: pide el estado **fresco** al proceso; si no, "pendientes de subir" queda viejo.
  - `enable(accessToken, apiBaseUrl)`: solo en modo nube.
  - `disable(accessToken)`: se niega con cambios sin subir.
  - `syncNow()`.
  - `goOffline()`: toma el control y reinicia la app en local.
  - `goOnline()`: sube, libera y reinicia en nube.
  - `onState(cb)`.
- **Al salir:** proceso de sincronización → API local → `pg_ctl stop` limpio.
- **`MANGIAR_TEST_NO_RELAUNCH=1`** (solo pruebas): cambiar de modo cierra la app sin reabrirla, porque Playwright lanza la siguiente instancia (si no, la instancia reabierta queda fuera del control de la prueba y la de la prueba se cierra por la instancia única).

**Medido y probado (2026-12-28), en desarrollo y con el `.exe` empaquetado:**
- PC preparada → copia completa → un cambio en la nube llega a la copia en 4–10 s.
- Pasar a offline (nube en 423) → la app se reabre en modo local → venta offline con la misma cuenta de la nube → "Sincronizar ahora" la sube → volver a la nube → reabre en modo nube.
- **Nube y copia idénticas fila por fila** (hash de `row_to_json` de cada fila del restaurante).

**Para probar sin Electron:** `child_process.fork(dist-local/sync-worker.cjs)` acepta el mismo protocolo de mensajes (`{ id, cmd }` → `{ id, ok, result }`, más `{ type: "status" }`).

**Para borrar un restaurante de prueba completo:** recorrer `sync_tables()` en orden inverso y hacer `DELETE … WHERE id IN (SELECT id FROM sync_scope_<T>(rid))`, más `RegistrationInvite`, `PasswordResetToken` y `SyncChange` de ese restaurante.

## Pantalla (fase 6)

- **Configuración → Modo offline** (`apps/app/src/routes/_app/settings/offline.tsx`, `<RoleGuard roles={[ADMIN]}>`). Usa el hook `useMirror({ poll: true })` (`hooks/useMirror.ts`), que refresca el estado cada 5 s mientras la pantalla está abierta. Estados:
  1. **Navegador:** solo explica que se configura desde la app de escritorio de la PC principal.
  2. **Escritorio, PC sin preparar:** explicación y "Preparar esta PC para modo offline". Llama a `mirror.enable` con la sesión actual y `absoluteApiBaseUrl()`.
  3. **Preparada, en la nube:**
     - Estado de la copia: iniciando, bajando la copia completa, al día (con la última actualización) o error (se reintenta sola).
     - **"Pasar a modo offline"**, con confirmación inline: explica que la nube y las otras terminales quedan bloqueadas y que no hay facturación. Se habilita recién cuando terminó la primera copia.
     - "Dejar de usar esta PC", también con confirmación.
  4. **Modo offline:** cambios pendientes de subir, última sincronización, **"Sincronizar ahora"** y **"Volver a la nube"** (con confirmación).
  - **Pasar a offline y volver reinician la app solos:** la pantalla muestra "la app se va a reiniciar" mientras tanto.
- **Indicador "Modo offline"** (ámbar, ícono `CloudOff`) en la barra superior de `AppShell`, para **todos los roles** y también en ventanas angostas. Para ADMIN es un link a la página.
- **Aviso de conexión** (`components/layout/ConnectionBanner.tsx` + `stores/connection.store.ts`):
  - El interceptor de `api-client.ts` marca "sin conexión" cuando un pedido falla **sin respuesta** (error de red) y lo limpia con la siguiente respuesta. No consulta la conexión todo el tiempo.
  - En la nube, si la PC está preparada: el ADMIN ve "Para seguir vendiendo podés pasar a modo offline" con el link "Ir a Modo offline"; los demás roles, "un administrador puede pasar la app a modo offline".
  - En modo offline: "La app no puede comunicarse con el servidor de esta PC. Cerrá y volvé a abrir la app".
- **Bloqueo con esta PC como dueña:** si la app se abre en modo nube en la PC que tiene el control, `RestaurantOfflineNotice` compara `details.deviceId` con el `deviceId` de electron-store y ofrece **"Volver al modo offline en esta PC"** (`runtime.setMode("local")`), en vez de dejarla trabada.
- **Probado (2026-12-28) con clics reales en Electron**, capturando cada estado: preparar → copia al día → nube apagada (aviso con link) → nube de vuelta (aviso se va) → pasar a offline (confirmación) → reabre con el indicador → venta → pendientes → sincronizar → volver a la nube → bloqueo con esta PC como dueña. Más la vista del navegador.
- **Gotcha de pruebas:** una captura justo después de que cambia el estado puede agarrar la animación de colores (`transition-colors`) de un botón a mitad de camino y hacerlo parecer deshabilitado. Antes de dar un estilo por roto, mirar `isDisabled()` y las clases, o capturar de nuevo.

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
11. **Modelo nuevo (o cambiado) con datos de un restaurante → volver a correr el generador de triggers**: `node scripts/generate-sync-triggers.mjs --out prisma/migrations/<timestamp>_sync_triggers/migration.sql`, con timestamp posterior a la migración del schema. Sin trigger, los cambios de esa tabla no llegan a la copia local. Una tabla que no deba sincronizarse va a `EXCLUDED` en el script, con el motivo.
12. **Todo endpoint nuevo queda bloqueado automáticamente** cuando el restaurante está en modo offline (interceptor global): no hay que hacer nada. `@AllowWhileOffline()` es **solo** para endpoints de control del modo offline (y, en la fase 5, la sincronización); nunca en uno que lea o escriba datos del restaurante.
13. **Tabla nueva con secretos** → agregarla a `NOT_SYNCABLE` en `scripts/generate-sync-triggers.mjs` (no viaja ni se acepta en una subida). **Columna nueva de `Restaurant` que maneja solo la nube** → agregarla a `CLOUD_OWNED_RESTAURANT_FIELDS` en `sync-data.service.ts`.
