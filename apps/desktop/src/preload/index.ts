import { contextBridge, ipcRenderer, shell } from "electron";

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
  platform: process.platform,
});
