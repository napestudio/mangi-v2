import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { app, BrowserWindow, globalShortcut, Menu, net, protocol } from "electron";
import { autoUpdater } from "electron-updater";
import { registerIpcHandlers } from "./ipc-handlers";

const isDev = process.env["NODE_ENV"] === "development";

/**
 * La interfaz (build de apps/app) se sirve por un protocolo propio en vez de `file://`:
 * - origen fijo `app://mangiar` → la API lo acepta por CORS (`CORS_ORIGIN`), cosa que con
 *   `file://` (origen `null`) obligaría a abrir el CORS a cualquiera;
 * - rutas que no son archivos caen en index.html, como en un servidor web.
 */
const APP_SCHEME = "app";
const APP_HOST = "mangiar";
const APP_ENTRY_URL = `${APP_SCHEME}://${APP_HOST}/index.html`;

/** Cada cuánto vuelve a buscar actualizaciones: un POS suele quedar abierto todo el día. */
const UPDATE_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;

protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
  },
]);

function uiRoot(): string {
  // Empaquetada: electron-builder copia apps/app/dist a resources/ui (extraResources).
  // `pnpm start` sin empaquetar: el dist de apps/app directo.
  return app.isPackaged ? path.join(process.resourcesPath, "ui") : path.join(__dirname, "../../../app/dist");
}

function registerAppProtocol(): void {
  const root = uiRoot();
  protocol.handle(APP_SCHEME, (request) => {
    const { pathname } = new URL(request.url);
    const requested = path.normalize(path.join(root, decodeURIComponent(pathname)));
    // Nada fuera de la carpeta de la interfaz (ej. app://mangiar/../../algo).
    const insideRoot = requested.startsWith(root + path.sep);
    const isFile = insideRoot && existsSync(requested) && statSync(requested).isFile();
    const file = isFile ? requested : path.join(root, "index.html");
    return net.fetch(pathToFileURL(file).toString());
  });
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    title: "Mangi.ar",
    icon: path.join(__dirname, "../../build/icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (isDev) {
    void win.loadURL("http://localhost:5173");
  } else {
    void win.loadURL(APP_ENTRY_URL);
  }
}

function startAutoUpdates(): void {
  // Solo en la app instalada: busca en `publish.url` de electron-builder.json (el servidor),
  // descarga en segundo plano y la versión nueva se instala al cerrar la app.
  if (!app.isPackaged) return;
  const check = (): void => {
    autoUpdater.checkForUpdatesAndNotify().catch((error: unknown) => {
      console.error("Auto-update check failed:", error);
    });
  };
  check();
  setInterval(check, UPDATE_CHECK_INTERVAL_MS);
}

// Una sola instancia: con dos ventanas abiertas, las dos reciben cada `print:job` por el socket
// y el ticket sale impreso dos veces.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    const [win] = BrowserWindow.getAllWindows();
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  void app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    registerAppProtocol();
    registerIpcHandlers();
    createWindow();
    startAutoUpdates();

    if (isDev) {
      globalShortcut.register("F12", () => {
        BrowserWindow.getFocusedWindow()?.webContents.toggleDevTools();
      });
    }

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  });
}

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
});
