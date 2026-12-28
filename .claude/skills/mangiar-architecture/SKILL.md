---
name: mangiar-architecture
description: Convenciones transversales de ingeniería de Mangiar v2 (monorepo NestJS + React + Electron + Prisma). Usar antes de migrar el schema, agregar un módulo nuevo, gatear una feature por suscripción, o validar un cambio contra el backend real.
---

# Mangiar v2 — convenciones transversales

Referenciada por las 13 skills de módulo (`mangiar-salon`, `mangiar-cash`, etc.) para no repetir estas reglas en cada una. Monorepo: `apps/api` (NestJS + Prisma 7 + Postgres), `apps/app` (React + TanStack Router, renderer compartido por browser y Electron), `apps/desktop` (Electron shell), `packages/shared` (Zod schemas + enums TS usados por ambos).

## Prisma: cómo migrar

`prisma migrate dev` **no funciona** en sesiones de agente (TTY no interactivo). Nunca usar `migrate dev` ni escribir el SQL de la migración a mano. El flujo que sí funciona, siempre desde `apps/api`:

```bash
pnpm exec prisma format
TS=$(date -u +%Y%m%d%H%M%S)
mkdir -p "prisma/migrations/${TS}_<nombre>"
pnpm exec prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script > "prisma/migrations/${TS}_<nombre>/migration.sql"
pnpm exec prisma migrate deploy
pnpm exec prisma generate
```

(Prisma 7 usa `generator client { provider = "prisma-client" }` con `@prisma/adapter-pg`, no el clásico `prisma-client-js`; por eso `--from-config-datasource` en vez de `--from-url`.)

**Excepción: triggers del registro de cambios del modo offline.** Las tablas con datos de un restaurante tienen triggers que escriben en `SyncChange`. Su SQL **se genera** con `node scripts/generate-sync-triggers.mjs --out prisma/migrations/<timestamp>_sync_triggers/migration.sql`, nunca se escribe a mano. Hay que volver a correrlo después de agregar o cambiar un modelo con datos de un restaurante, en una migración con timestamp posterior a la del schema. `--check` (con `DATABASE_URL`) verifica que una base tenga todos los triggers. Prisma no ve los triggers, así que `migrate diff` y `migrate status` no los marcan como diferencia. Detalle en `mangiar-offline`.

Antes de agregar un valor a un enum compartido (ej. `Module`), grepear el repo por `switch` exhaustivos o `Record<EnumName, ...>` sobre ese enum — un valor nuevo sin branch por default puede romper algo silenciosamente.

## Gestor de paquetes: solo pnpm

Nunca `npm`/`npx`. Siempre `pnpm add`/`pnpm exec <tool>` para CLIs de devDependencies (Prisma, Vite, tsc). Si una dependencia nueva requiere compilar un módulo nativo (node-gyp) y pnpm bloquea el postinstall con `ERR_PNPM_IGNORED_BUILDS`, no aprobar el build sin que el usuario lo pida explícitamente — preferir una alternativa sin dependencias nativas si existe (ver `mangiar-printing` para un caso real de esto).

## Patrón de module-gating (features vendibles por separado)

Cada feature opcional del producto es un valor del enum `Module` (`packages/shared/src/enums.ts` + `apps/api/prisma/schema.prisma`, mantenidos en lockstep manualmente). Un restaurante "compra" módulos vía filas en `Subscription` (`restaurantId`, `module`, `status: TRIAL|ACTIVE|...`).

- **Backend**: todo controller de una feature opcional lleva `@UseGuards(JwtAuthGuard, ModuleGuard)` + `@RequiresModule(Module.X)` (decorators en `apps/api/src/common/`). `ModuleGuard` lee `user.activeModules` — resuelto **en cada request** vía `SubscriptionsService.getActiveModules(restaurantId)` en el JWT strategy, nunca cacheado en el token, así que desactivar un módulo tiene efecto inmediato.
- **Frontend**: `useModules()` hook (`hasModule(Module.X)`) + componente `<ModuleGuard module={Module.X}>` envolviendo la página. Ítems de nav se filtran con `!item.module || hasModule(item.module)`.
- **Degradación graceful**: cuando una feature CORE (orders, por ejemplo) tiene un paso opcionalmente potenciado por otro módulo (CASH, DELIVERY, PRINTING), el service chequea `activeModules.includes(Module.X)` el mismo y hace un no-op o un fallback simple si no está activo — nunca un 403 duro en un flujo CORE. Ejemplos reales: `OrdersService.checkout()` solo exige `sessionId` si CASH está activo; `PrintJobsService` no-opea silenciosamente si PRINTING no está activo.
- **Todo restaurante nuevo arranca con los 12 módulos en `TRIAL`, no solo `CORE`** (`AuthService.register()`, decisión de negocio explícita del usuario: "probá todo primero, elegís después qué te quedás" — no es un trial mínimo). `trialEndsAt` es el mismo para los 12 (14 días desde el registro, `createMany` dentro de la misma transacción que crea `Restaurant`+`User`). `getActiveModules()` trata `TRIAL` igual que `ACTIVE` (ambos en el filtro `status: {in: ["TRIAL","ACTIVE"]}`) — **no hay ningún job/cron que venza un trial automáticamente todavía**, así que hoy un trial nunca expira solo con el paso del tiempo; si se pide esa lógica (downgrade automático al pasar `trialEndsAt`), es trabajo nuevo.
- Para activar/reactivar un módulo puntual en dev/testing contra un restaurant que ya existía antes de este cambio (o si se pide instalar el flujo real de compra): insertar una fila en `Subscription` por SQL directo, o reactivar una existente con `status='ACTIVE'`. No hay UI de compra/downgrade de módulos todavía.

## Patrón de role-gating (permisos por tipo de usuario)

Espejo del module-gating de arriba, pero por `UserRole` (`SUPERADMIN`/`ADMIN`/`MANAGER`/`EMPLOYEE`/`WAITER`) en vez de por módulo comprado. Matriz completa de qué puede hacer cada rol en `mangiar-auth` — cargar esa skill antes de agregar un `@Roles()` nuevo o decidir si un endpoint/pantalla debe restringirse.

- **Backend**: `@UseGuards(..., RolesGuard)` + `@Roles(UserRole.X, UserRole.Y)` (decorators en `apps/api/src/common/`), a nivel de clase si el controller entero es de un tier (ej. `expenses.controller.ts` → `ADMIN+MANAGER`) o a nivel de método si solo algunos endpoints son sensibles y el resto queda abierto a cualquier rol autenticado (ej. `cash-sessions.controller.ts`: abrir/cerrar sesión abierto a todos, listar historial solo `ADMIN+MANAGER`, reabrir solo `ADMIN`). `RolesGuard` se puede combinar con `ModuleGuard` en el mismo controller (ambos corren, ninguno pisa al otro).
- **Frontend**: `useRole()` hook (`hasRole(...roles)`) + `<RoleGuard roles={[...]}>` envolviendo una página, mismo mecanismo que `<ModuleGuard>`. `SETTINGS_NAV_ITEMS` soporta `roles?: UserRole[]` además de `module?: Module`.
- **Default es abierto, no cerrado**: un endpoint sin `@Roles()` es accesible a cualquier rol autenticado del restaurant (sujeto a `JwtAuthGuard`/`ModuleGuard`/`RestaurantGuard` igual) — restringir por rol es la excepción explícita, no lo contrario. Antes de asumir que algo "ya está protegido", grepear `@Roles(` en el controller.
- **Ningún endpoint "a medias" por rol**: si una acción es sensible para `WAITER` pero no para `MANAGER`, separar el endpoint o el método del controller en vez de meter un `if (user.role === ...)` dentro del service — el service no debería conocer el rol del actor salvo que sea estrictamente necesario para una regla de negocio (ej. `UsersService.assertAssignableRole`, que sí es una regla de negocio real, no un simple gate de acceso).

## Patrón de auditoría (`AuditLog`)

Modelo genérico (`restaurantId`, `actorId`, `action: AuditAction`, `entityType`, `entityId`, `metadata: Json`) + `AuditLogService` (`apps/api/src/common/audit/`, `@Global()` como `PrismaModule` — se inyecta directo, sin importar `AuditModule` en el módulo feature). Es la v1 de un objetivo más grande del usuario ("auditar todo lo posible" con el tiempo) — hoy cubre `CASH_SESSION_REOPENED`/`CASH_SESSION_CLOSED`, `EXPENSE_UPDATED`/`EXPENSE_DELETED`, y `USER_CREATED`/`USER_UPDATED`/`USER_ROLE_CHANGED`/`USER_DEACTIVATED`/`USER_REACTIVATED`/`USER_DELETED` (ver `mangiar-auth`). Al agregar una acción sensible nueva (cambios de precio, cancelación de reservas, ajustes de stock, pagos a proveedores...): agregar el valor a `AuditAction` en schema.prisma + `packages/shared/src/enums.ts`, migrar, inyectar `AuditLogService`, loguear con snapshot de "antes" cuando aplique. Pendiente: UI para visualizarlo, y soporte para loguear dentro de una transacción Prisma (`tx`) cuando haga falta atomicidad.
- `actorId` en `AuditLog` es `onDelete: SetNull` hacia `User` (igual que casi toda otra FK de `User`, ver `mangiar-auth`) — borrar un usuario nunca falla por su propio historial de auditoría como actor, pero si se agrega lógica que dependa de poder reconstruir "quién hizo esto" indefinidamente, tenerlo en cuenta: el nombre del actor puede desaparecer sin que el registro se borre.

## Metodología de validación (seguida en cada stage construido)

1. `pnpm turbo run typecheck` en la raíz — debe quedar limpio en los 5 paquetes antes de considerar algo terminado.
2. Si se tocó `apps/app`: `cd apps/app && pnpm exec vite build` — regenera `routeTree.gen.ts` (TanStack Router) y confirma que el bundle compila. **Nunca** `pnpm turbo run build` para todo el monorepo mientras `apps/api` tiene `nest start --watch` corriendo — pisa el `dist` que el watcher espera y deja dos supervisores peleando por el puerto 3000.
3. Validar en vivo contra el Postgres/Redis dockerizado real (`docker exec v2-postgres-1 psql -U postgres -d mangiar -c "..."` para inspeccionar/sembrar datos), nunca asumir que algo funciona por el typecheck solo. Reproducir el escenario exacto con `curl` autenticado (login → token → request), confirmar en la base, y limpiar los datos de prueba al final (o dejarlos si son configuración legítima reusada entre sesiones, como las cajas de prueba).
4. Para activar/desactivar un módulo durante el test: ver sección de module-gating arriba.
5. Recordar que `apps/desktop` (Electron) es la plataforma prioritaria — un cambio de UI debe funcionar igual en `apps/app` servido por browser y dentro de Electron. Esta sesión de agente no puede abrir una ventana Electron real; cuando el cambio es visual, pedirle al usuario que lo confirme en `pnpm run dev` dentro de `apps/desktop`.

## Trampa de procesos duplicados (Windows)

Si el dev server de la API no responde o muestra logs viejos, probablemente hay dos `nest start --watch` compitiendo por el puerto 3000. Diagnosticar con PowerShell:

```powershell
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Select-Object ProcessId, ParentProcessId, CreationDate, CommandLine
```

**Cuidado real:** si el usuario tiene `pnpm run dev` (turbo, lanza api+app+desktop+Electron juntos) corriendo en su propia terminal, esos procesos pueden compartir el mismo grupo de consola de Windows que un proceso que el agente mata — `Stop-Process` sobre un PID de ese árbol puede cascadear y matar **todo** el stack del usuario, incluyendo una ventana de Electron que tenía abierta. Antes de matar cualquier `node.exe`, revisar `ParentProcessId`/`CreationDate` para identificar cuál es realmente el proceso redundante (el que el agente mismo lanzó en este turno) y evitar tocar los que el usuario inició. Si pasa igual, avisar inmediatamente — no relanzar el stack del usuario por su cuenta sin que lo pida.

## Producción: deploy, configuración y escritorio (2026-12)

Detalle operativo completo en `deploy/README.md` (servidor Linode São Paulo, Docker Compose + Caddy, invitaciones, backups, releases del escritorio). Lo que hay que saber al tocar código:

- **Variables de entorno nuevas** (validadas en `config/env.validation.ts`): `NODE_ENV`, `APP_URL` (base de los links de mails), `RESEND_API_KEY`/`MAIL_FROM` (obligatorias en producción), `FISCAL_ENCRYPTION_KEY` (obligatoria siempre, 32 bytes base64). `CORS_ORIGIN` es una **lista separada por comas** (`app.corsOrigins`); en prod incluye `app://mangiar` (origen del escritorio). En producción además exige secretos JWT ≥ 32 caracteres.
- **Arranque de la API**: `src/bootstrap.ts` exporta `bootstrap()`; `src/main.ts` (nube) solo lo llama, y `src/local/main-local.ts` (servidor local del modo offline) primero crea y migra la base local y después lo llama. Cualquier configuración de arranque (pipes, CORS, adapters) va en `bootstrap.ts`, no en `main.ts`.
- **`DEPLOYMENT_MODE=cloud|local`** (`app.isLocal`) y **`HOST`** (interfaz de escucha; vacía = todas). En `local` no se exigen las variables de mails ni de URLs públicas y se ignora cualquier `.env` (ver `mangiar-offline`).
- **Errores con código estable**: `HttpExceptionFilter` pasa `code`/`details` cuando la `HttpException` los trae (`throw new HttpException({ message, code, details }, status)`). Usarlo para errores a los que el cliente reacciona sin parsear el mensaje (hoy: `423 RESTAURANT_OFFLINE`, ver `mangiar-offline`).
- **`RequestUser.restaurantOffline`** (estado del modo offline del restaurante) viene en la misma consulta del JWT: no consultarlo aparte. Un interceptor global bloquea con 423 en la nube; los endpoints nuevos quedan cubiertos solos.
- **Estado efímero = `KeyValueStore`** (`src/common/kv/`, `@Global()`): se inyecta la clase abstracta `KeyValueStore`, **nunca** un cliente Redis. Con `REDIS_URL=memory://` usa memoria (servidor local) y si no, Redis. Bull se eliminó (no había colas).
- **Sin módulos nativos en la API** (`bcryptjs`, no `bcrypt`): la misma API corre con el Node de Electron en el servidor local, empaquetada con esbuild (`scripts/bundle-local.mjs`).
- **El entry compilado es `dist/src/main.js`** (no `dist/main.js`): el código importa `generated/` (cliente Prisma) desde fuera de `src/`, así que tsc mantiene la estructura. `start:prod` y los CLI (`dist/src/cli/*.js`) usan esa ruta. Los CLI no corren con `ts-node` (no resuelve los imports `.js` del cliente Prisma 7): hace falta build.
- **En producción** Swagger no se monta, `HttpExceptionFilter` devuelve "Error interno del servidor" en vez del `message` de errores no-HTTP (suelen ser de Prisma), y `trust proxy` = 1 (detrás de Caddy) para que el throttler vea la IP real.
- **CORS del socket**: lo pone `ConfiguredIoAdapter` (`common/adapters/`, registrado en `bootstrap.ts`) con la misma lista que HTTP — `@WebSocketGateway({ cors })` se evalúa al importar, antes de que ConfigModule cargue el `.env`.
- **Imagen Docker de la API** (`apps/api/Dockerfile`, build desde la raíz): una sola etapa con devDependencies (el CLI de Prisma corre `migrate deploy` en cada arranque) + `python3 make g++` porque `prisma` declara `better-sqlite3` como peer opcional y, como `apps/desktop` lo usa, pnpm lo instala y compila también para la API.
- **Escritorio**: la UI va dentro del instalador (`extraResources` → `resources/ui`) y se sirve por el protocolo propio `app://mangiar` (`protocol.handle` en `main/index.ts`), no `file://`. Actualizaciones con `electron-updater` (provider genérico, `MANGIAR_UPDATES_URL`): se buscan al abrir, pero las descarga e instala un ADMIN desde Configuración → Versión — ver `mangiar-versioning`, que también define la fuente de verdad de la versión y la compatibilidad entre versiones. Release: `MANGIAR_API_URL=… MANGIAR_UPDATES_URL=… pnpm --filter desktop release` — falla si falta alguna. Subir `version` en `apps/desktop/package.json` en cada release. Ícono: `build/icon-512.png` (Windows exige ≥ 256 px).
- **Gotcha de Windows**: si `electron-builder` falla con `spawn powershell.exe ENOENT`, la carpeta de Windows PowerShell no está en el PATH de esa terminal (`$env:Path = "$env:SystemRoot\System32\WindowsPowerShell\v1.0;$env:Path"`).
- **Puerto 5173 compartido**: Playwright usa `reuseExistingServer`, así que si otro proyecto tiene un Vite en 5173 los e2e prueban esa app (página en blanco / botones ajenos). Verificar el puerto o usar `E2E_APP_URL=http://localhost:5174`.

## Modo offline (fases 1–5 construidas, falta la pantalla)

Ver `mangiar-offline`. Ya existen el servidor local, el bloqueo, el registro de cambios y la sincronización (`src/sync-core/sync-sql.ts`, compartido por la nube y el proceso de la PC). Falta la pantalla en Configuración. **Sus reglas ya aplican a todo código nuevo**: modelos con `restaurantId`, IDs `cuid()`, nada de dependencias duras nuevas de Redis/Bull/servicios externos en flujos CORE, degradación con mensaje (sin bloquear el cierre de una venta) para lo que necesita internet, sin extensiones de Postgres, y solo `api-client.ts`/`socket.ts` leen `VITE_API_URL`. Cargar `mangiar-offline` antes de agregar un modelo, un servicio externo o un uso nuevo de Redis.

## WebSockets en tiempo real

`EventsGateway` (`apps/api/src/modules/websockets/events.gateway.ts`) — **el tenant sale del usuario autenticado, nunca del payload**: `authenticatedRestaurantId(client)` resuelve una vez por socket (JWT + `User.restaurantId`/`isActive`) y cachea la *promesa* en `client.data`; `subscribe:restaurant` y `table:update_status` la esperan con `await` y rechazan un `restaurantId` ajeno. Es una promesa y no un valor porque el cliente emite `subscribe:restaurant` apenas conecta, antes de que termine la consulta de `handleConnection` — leer un valor plano lo descartaba en silencio y rompía el tiempo real. Todo handler nuevo que reciba un `restaurantId` tiene que validarlo igual. Además, todos los gateways necesitan `@SkipThrottle()` porque el `ThrottlerGuard` global (vía `APP_GUARD`) crashea en contexto WS (no hay `res` de Express). Un evento nuevo (`emitX`) se suscribe en el cliente conectando el socket singleton (`apps/app/src/lib/socket.ts`) y agregando un `.on("evento", handler)` — el listener global de impresión vive en `AppShell.tsx` para que funcione sin importar qué pantalla esté abierta, no solo en la página dueña del feature.
