import { contextBridge, ipcRenderer, shell, type IpcRendererEvent } from "electron";
import type { MirrorState, MirrorWorkerStatus } from "../main/mirror";
import type { RuntimeConfig, ServerMode } from "../main/server-mode";
import type { UpdateState } from "../main/updates";

// Config de este arranque que manda el main (server-mode.ts). Se repite el prefijo en vez de importarlo
// para no arrastrar código del main (y electron-store) al preload.
const RUNTIME_ARG_PREFIX = "--mangiar-runtime=";
function readRuntimeConfig(): RuntimeConfig {
  const arg = process.argv.find((value) => value.startsWith(RUNTIME_ARG_PREFIX));
  if (!arg) return { mode: "cloud", apiBaseUrl: null };
  try {
    return JSON.parse(decodeURIComponent(arg.slice(RUNTIME_ARG_PREFIX.length))) as RuntimeConfig;
  } catch {
    return { mode: "cloud", apiBaseUrl: null };
  }
}
const runtimeConfig = readRuntimeConfig();

// Superficie mínima expuesta a la interfaz. El SQLite local (src/main/db.ts) NO se expone a
// propósito: es el esqueleto del modo offline (v2) y aceptar SQL crudo desde el renderer sería
// darle la base entera a cualquier script que corra en la página.
contextBridge.exposeInMainWorld("electron", {
  store: {
    get: (key: string) => ipcRenderer.invoke("store:get", key),
    set: (key: string, value: unknown) => ipcRenderer.invoke("store:set", key, value),
  },
  shell: {
    openExternal: (url: string) => {
      const protocol = new URL(url).protocol;
      if (protocol !== "https:" && protocol !== "http:") {
        return Promise.reject(new Error(`openExternal solo acepta http(s), no ${protocol}`));
      }
      return shell.openExternal(url);
    },
  },
  print: {
    job: (printJob: unknown, accessToken: string | null, apiBaseUrl: string) =>
      ipcRenderer.invoke("print:job", printJob, accessToken, apiBaseUrl),
  },
  // Configuración → Versión (solo ADMIN en la interfaz). Ver src/main/updates.ts.
  updates: {
    getState: (): Promise<UpdateState> => ipcRenderer.invoke("updates:get-state"),
    check: (): Promise<UpdateState> => ipcRenderer.invoke("updates:check"),
    download: (): Promise<UpdateState> => ipcRenderer.invoke("updates:download"),
    install: (): Promise<UpdateState> => ipcRenderer.invoke("updates:install"),
    onState: (listener: (state: UpdateState) => void): (() => void) => {
      const handler = (_event: IpcRendererEvent, state: UpdateState): void => listener(state);
      ipcRenderer.on("updates:state", handler);
      return () => ipcRenderer.removeListener("updates:state", handler);
    },
  },
  // Modo offline: con qué API habla la interfaz en este arranque. Ver src/main/server-mode.ts.
  runtime: {
    mode: runtimeConfig.mode,
    apiBaseUrl: runtimeConfig.apiBaseUrl,
    setMode: (mode: ServerMode): Promise<void> => ipcRenderer.invoke("runtime:set-mode", mode),
  },
  // Modo offline: copia local, pasar a offline y volver (fase 5; la pantalla llega en la fase 6). Ver src/main/mirror.ts.
  mirror: {
    getState: (): Promise<MirrorState> => ipcRenderer.invoke("mirror:get-state"),
    enable: (accessToken: string, apiBaseUrl: string): Promise<MirrorState> =>
      ipcRenderer.invoke("mirror:enable", accessToken, apiBaseUrl),
    disable: (accessToken: string): Promise<MirrorState> => ipcRenderer.invoke("mirror:disable", accessToken),
    syncNow: (): Promise<MirrorWorkerStatus> => ipcRenderer.invoke("mirror:sync-now"),
    goOffline: (): Promise<MirrorWorkerStatus> => ipcRenderer.invoke("mirror:go-offline"),
    goOnline: (): Promise<MirrorWorkerStatus> => ipcRenderer.invoke("mirror:go-online"),
    onState: (listener: (state: MirrorState) => void): (() => void) => {
      const handler = (_event: IpcRendererEvent, state: MirrorState): void => listener(state);
      ipcRenderer.on("mirror:status", handler);
      return () => ipcRenderer.removeListener("mirror:status", handler);
    },
  },
  platform: process.platform,
});
