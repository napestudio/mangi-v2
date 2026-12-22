import { ipcMain } from "electron";
import { handlePrintJob, type IncomingPrintJob } from "./printing";
import { store } from "./store";

export function registerIpcHandlers(): void {
  ipcMain.handle("store:get", (_event, key: string) => store.get(key));

  ipcMain.handle("store:set", (_event, key: string, value: unknown) => {
    if (value === undefined) {
      store.delete(key);
      return;
    }
    store.set(key, value);
  });

  ipcMain.handle("print:job", (_event, printJob: IncomingPrintJob, accessToken: string | null, apiBaseUrl: string) =>
    handlePrintJob(printJob, accessToken, apiBaseUrl),
  );
}
