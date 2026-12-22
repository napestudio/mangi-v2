---
name: mangiar-offline
description: Modo offline de Mangiar v2 (locales sin internet, ej. bares de playa) — diseño decidido, sincronización nube↔PC local, servidor local dentro de Electron. Usar al implementar cualquier parte del modo offline, Y TAMBIÉN al agregar un modelo de Prisma nuevo, una dependencia de un servicio externo (mails, AFIP, pagos, mapas), un uso nuevo de Redis, o código que lea la URL de la API — hay reglas que rigen desde ya para no romper la viabilidad del modo offline.
---

# Mangiar v2 — Modo offline

> **Estado (2026-12-22): diseño aprobado, SIN IMPLEMENTAR.** Plan completo, con fases y verificación: `C:\Users\renzo\.claude\plans\mangiar-modo-offline.md`. Al empezar a implementar, actualizar esta skill con lo que se construya. No asumir que nada de lo descrito acá existe en el código hasta que esta nota cambie.

## Para qué

Vender Mangiar a locales **sin internet** (bares de playa alejados). Algunos clientes tienen internet de vez en cuando; otros **nunca**, y para esos hay un servicio de instalación y mantenimiento manual (un técnico).

**La versión offline tiene funcionalidades reducidas a propósito** (confirmado por el usuario). No intentar replicar todo.

## Diseño: traspaso de autoridad, no detección de internet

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

## Arquitectura del servidor local (decidida)

- La **misma API de Nest** corre en la PC del local, dentro de Electron (proceso hijo con `ELECTRON_RUN_AS_NODE`). **No** se duplica lógica de negocio en el cliente.
- Base local: **Postgres embebido** en el instalador, **no SQLite**. Hay SQL crudo con `FOR UPDATE` (`orders.service.ts`) y `pg_advisory_xact_lock` (`reservations.service.ts`), y Prisma sigue con `@prisma/adapter-pg` sin cambios. El esqueleto SQLite/Drizzle de `apps/desktop/src/main/db.ts` **se descarta** cuando se implemente esto.
- Redis se reemplaza por un **store en memoria** en el servidor local. Bull está registrado en `app.module.ts` pero ninguna cola lo usa, así que se puede sacar.
- **Los secretos de AFIP no bajan a la PC:** la copia excluye `certificate`, `privateKey`, `wsaaToken` y `wsaaSign`. La nube nunca los pisa al recibir la subida, y el servidor local no necesita `FISCAL_ENCRYPTION_KEY`.

## Reglas que rigen DESDE YA para todo código nuevo

Sirven para que el modo offline siga siendo viable sin reescrituras. Romper alguna es una decisión que hay que consultar, no un detalle.

1. **Todo modelo de Prisma con datos de un restaurante lleva `restaurantId`** (con FK e índice), o cuelga de uno que lo tiene, como `OrderItem` de `Order`. Es el alcance de la copia y de la subida. Un modelo hijo nuevo **sin** `restaurantId` hay que sumarlo explícitamente a la exportación cuando exista.
2. **IDs `cuid()`** (`@id @default(cuid())`) en todo lo que se sincroniza. Nunca `autoincrement`: chocaría entre la PC y la nube.
3. **Nada de dependencias duras nuevas de Redis, Bull ni servicios externos en flujos CORE.** Redis hoy se usa solo en auth (revocación y `valid-after`) y en el lock de WSAA; un uso nuevo tiene que poder funcionar con un store en memoria.
4. **Toda funcionalidad que necesite internet** (mails, AFIP, pagos como MercadoPago, mapas o geocoding, webhooks) tiene que **degradarse con un mensaje claro** en modo offline y **nunca bloquear el cierre de una venta**. Es el mismo criterio que la degradación por módulos de `mangiar-architecture`.
5. **Postgres sí, extensiones no:** el SQL crudo con funciones estándar de Postgres está bien, pero nada de extensiones (PostGIS, `pg_trgm`, etc.) sin confirmar que el Postgres embebido las trae.
6. **Solo `apps/app/src/lib/api-client.ts` y `socket.ts` leen `VITE_API_URL`.** Todo lo demás usa `apiClient`, `absoluteApiBaseUrl()` o el socket singleton. En el modo offline esa URL pasa a definirse al ejecutar, y tiene que cambiarse en un solo lugar.
7. **No guardar archivos en el disco del servidor** (uploads) sin un plan de sincronización. Hoy no hay ninguno.
8. **Un secreto nuevo, por defecto, no baja a la PC del local.** Si hace falta offline, justificarlo en esta skill.
