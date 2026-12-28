import { app, ipcMain } from "electron";
import { store } from "./store";

/**
 * Con qué API habla la interfaz (modo offline, fase 2 — ver la skill `mangiar-offline`):
 * - `cloud`: la API de la nube. La URL es la que quedó en el build de apps/app (`VITE_API_URL`).
 * - `local`: el servidor local de esta PC (Postgres embebido + API, `local-server.ts`).
 *
 * El modo se decide AL ARRANCAR y la interfaz lo recibe antes de cargar (preload). Cambiarlo
 * implica reiniciar la app: así nunca queda una pantalla a medio camino entre dos bases distintas.
 */
export type ServerMode = "cloud" | "local";

export interface RuntimeConfig {
  mode: ServerMode;
  /** URL absoluta de la API para este arranque; `null` = usar la del build (modo nube). */
  apiBaseUrl: string | null;
}

const MODE_KEY = "serverMode";
/** Argumento con el que el main le pasa la config al preload (`webPreferences.additionalArguments`). */
export const RUNTIME_ARG_PREFIX = "--mangiar-runtime=";

/** Modo pedido para este arranque. `MANGIAR_LOCAL_SERVER=1` lo fuerza (desarrollo y pruebas). */
export function requestedServerMode(): ServerMode {
  if (process.env["MANGIAR_LOCAL_SERVER"] === "1") return "local";
  return store.get(MODE_KEY) === "local" ? "local" : "cloud";
}

export function runtimeArgument(config: RuntimeConfig): string {
  return `${RUNTIME_ARG_PREFIX}${encodeURIComponent(JSON.stringify(config))}`;
}

/** Guarda el modo elegido y reinicia la app para aplicarlo. */
export function switchServerMode(mode: ServerMode): void {
  store.set(MODE_KEY, mode);
  // Solo pruebas automáticas: cerrar sin reabrir (Playwright lanza la siguiente instancia él mismo).
  if (process.env["MANGIAR_TEST_NO_RELAUNCH"] !== "1") app.relaunch();
  app.quit();
}

export function registerServerModeHandlers(): void {
  ipcMain.handle("runtime:set-mode", (_event, mode: ServerMode) => {
    if (mode !== "cloud" && mode !== "local") return;
    switchServerMode(mode);
  });
}
