---
name: mangiar-versioning
description: Versionado y actualizaciones de Mangiar v2 — de dónde sale la versión del producto, cómo se publica una release del escritorio, la pantalla Configuración → Versión (buscar/descargar/instalar actualizaciones, solo ADMIN) y la compatibilidad entre versiones. Usar al subir la versión, publicar un instalador, tocar electron-updater / `apps/desktop/src/main/updates.ts` / `settings/version.tsx`, o al cambiar la API de forma que una versión vieja del escritorio pueda romperse.
---

# Mangiar v2 — Versionado y actualizaciones

## Fuente de verdad de la versión

- **La versión del producto es el campo `"version"` de `apps/desktop/package.json`** (semver; arrancó en `1.0.0`). Es la que:
  - usan `electron-builder` y `electron-updater` (nombre del instalador, `latest.yml`, comparación para saber si hay versión nueva);
  - devuelve `app.getVersion()` en el escritorio;
  - **inyecta Vite en el build de la web** como `__APP_VERSION__` (`apps/app/vite.config.ts` lee ese `package.json`; la constante está declarada en `apps/app/src/lib/electron.d.ts`).
- La web y el escritorio muestran la misma versión siempre que se buildeen desde el mismo commit (`deploy/deploy.sh` y el script `release` lo hacen).
- `apps/api/package.json` y el resto de los `package.json` **no** son la versión del producto: no tocarlos al hacer una release.

## Cuándo subir qué número

| Cambio | Ejemplo | Qué subir |
|---|---|---|
| Corrección sin cambios visibles de funcionalidad | arreglo de un bug, ajuste visual | PATCH (`1.0.0` → `1.0.1`) |
| Funcionalidad nueva compatible | pantalla nueva, campo opcional nuevo | MINOR (`1.0.1` → `1.1.0`) |
| Cambio que rompe compatibilidad con instalaciones viejas | formato de sincronización offline nuevo, endpoint eliminado | MAJOR (`1.x` → `2.0.0`), y planificarlo (ver "Compatibilidad") |

- **Sin subir la versión, nadie se actualiza**: `electron-updater` solo ofrece versiones mayores a la instalada (rechaza bajar de versión).
- No reutilizar un número ya publicado.

## Publicar una release del escritorio

Pasos completos en `deploy/README.md` (sección "Publicar una versión del escritorio"). Resumen:

1. Subir `"version"` en `apps/desktop/package.json`.
2. Opcional: escribir las novedades en `apps/desktop/build/release-notes.md`. `electron-builder` las incluye en `latest.yml` y la pantalla Configuración → Versión las muestra como "Novedades". **Actualizar o borrar ese archivo en cada release**, si no se repiten las del release anterior. (Verificar en la primera release que aparezcan en `latest.yml`.)
3. `MANGIAR_API_URL=https://api.<dominio> MANGIAR_UPDATES_URL=https://app.<dominio>/downloads pnpm --filter desktop release` (falla si falta alguna de las dos).
4. Subir al servidor (`/srv/mangiar/downloads`) el `.exe`, el `.exe.blockmap` y **por último** `latest.yml`.

## Cómo se actualiza una PC: Configuración → Versión

**Las actualizaciones las controla el ADMIN, no se instalan solas** (decisión del usuario, 2026-12-22). El botón "Sincronizar ahora" del modo offline es solo para datos y no actualiza (ver `mangiar-offline`).

- **Proceso main** (`apps/desktop/src/main/updates.ts`, registrado en `main/index.ts` con `registerUpdates()`):
  - `autoDownload = false`: al abrir la app **busca** si hay versión nueva, pero no descarga.
  - `autoInstallOnAppQuit = true`: si el admin descargó y no reinició, se instala al cerrar la app.
  - Estados (`UpdateStatus`): `unsupported` (dev sin feed) · `idle` · `checking` · `available` · `not-available` · `downloading` · `downloaded` · `error`.
  - IPC: `updates:get-state`, `updates:check`, `updates:download` (solo si `available`), `updates:install` (solo si `downloaded`; `quitAndInstall(true, true)` = instalador silencioso y reabre la app). Cada cambio de estado se empuja a todas las ventanas por `updates:state`.
- **Preload**: `window.electron.updates` (`getState`, `check`, `download`, `install`, `onState` → devuelve la función para desuscribirse).
- **`UpdateState` está duplicado a propósito**: en `apps/desktop/src/main/updates.ts` y como `DesktopUpdateState` en `apps/app/src/lib/electron.d.ts`, porque el escritorio no depende de `packages/shared`. **Cambiar uno obliga a cambiar el otro.**
- **Interfaz**:
  - `apps/app/src/hooks/useAppUpdates.ts`: refleja el estado que empuja el main; en el navegador devuelve `isDesktop: false` y la versión de la web.
  - `apps/app/src/routes/_app/settings/version.tsx`: `<RoleGuard roles={[UserRole.ADMIN]}>`. Muestra la versión instalada y, según el estado: "Buscar actualizaciones", "Descargar actualización" (con novedades y fecha), barra de progreso, "Reiniciar e instalar" con **confirmación inline** (corta la app; mismo patrón de confirmación que los borrados) o el error con "Buscar actualizaciones" para reintentar.
  - En el navegador la página solo muestra la versión de la web y explica que se actualiza sola con cada deploy.
  - El link "Versión" del menú lateral de Configuración (`settings/route.tsx`, `roles: [UserRole.ADMIN]`) muestra un **punto** cuando hay una versión `available` o `downloaded`.
- El main **no verifica el rol** (el token vive en el renderer): la restricción a ADMIN es de interfaz. En el peor caso, alguien sin permisos dispara una descarga, que es inofensivo.

## Probar actualizaciones en desarrollo

- Con la app sin empaquetar el actualizador queda `unsupported`, salvo que se defina `MANGIAR_DEV_UPDATE_URL` (ej. `http://127.0.0.1:8765/`): entonces usa `forceDevUpdateConfig` y ese feed.
- Servir una carpeta con un `latest.yml` de versión mayor (por ejemplo, `python -m http.server 8765`) y abrir Configuración → Versión: tiene que aparecer "Hay una versión nueva disponible". La descarga falla con un instalador falso (sha512 o 404), y eso sirve para ver el estado de error.
- **Lanzar Electron con la carpeta de la app** (`electron .` desde `apps/desktop`, o `args: [DESKTOP_ROOT]` en Playwright), **no con `dist/main/index.js`**: con la ruta del archivo, Electron no encuentra el `package.json` y `app.getVersion()` devuelve la versión de Electron (ej. `44.4.3`), así que la release parece un downgrade.
- Por el **bloqueo de instancia única**, una segunda instancia (Playwright, pruebas) se cierra sola si el desarrollador tiene `pnpm dev` abierto. Lanzarla con `--user-data-dir=<carpeta temporal>`; `apps/e2e/electron/fixtures.ts` ya lo hace.
- Instalar y actualizar de verdad (descarga real e instalador NSIS) solo se puede validar con dos releases publicadas: lo confirma el usuario.

## Compatibilidad entre versiones (rige desde ya)

Como las PCs se actualizan **cuando el admin quiere**, siempre puede haber escritorios con versiones viejas hablando con la API más nueva:

- **La API tiene que seguir funcionando con versiones anteriores del escritorio.** No eliminar ni renombrar endpoints o campos que una versión publicada usa, y no volver obligatorio un campo nuevo en un request. Primero se agrega lo nuevo y lo viejo se saca varias versiones después.
- **Migraciones compatibles hacia atrás**: columnas nuevas opcionales o con valor por defecto. Renombrar o eliminar columnas en dos pasos separados por varias releases. Esto también lo exige el modo offline (`mangiar-offline`), donde la nube recibe datos de PCs con versiones anteriores.
- Si en algún momento hace falta cortar versiones viejas, la idea es que el escritorio mande su versión en un header y la API responda "actualizá desde Configuración → Versión" por debajo de una versión mínima. **No existe todavía**: es trabajo nuevo.
