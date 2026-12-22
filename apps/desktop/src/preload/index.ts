import { contextBridge, ipcRenderer, shell, type IpcRendererEvent } from "electron";
import type { UpdateState } from "../main/updates";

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
  platform: process.platform,
});
