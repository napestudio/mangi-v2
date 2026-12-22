import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { app, BrowserWindow, dialog, globalShortcut, Menu, net, protocol } from "electron";
import { registerIpcHandlers } from "./ipc-handlers";
import { startLocalServer, type LocalServerHandle } from "./local-server";
import { registerUpdates } from "./updates";

const isDev = process.env["NODE_ENV"] === "development";

let localServer: LocalServerHandle | null = null;

/**
 * La interfaz (build de apps/app) se sirve por un protocolo propio en vez de `file://`:
 * - origen fijo `app://mangiar` → la API lo acepta por CORS (`CORS_ORIGIN`), cosa que con
 *   `file://` (origen `null`) obligaría a abrir el CORS a cualquiera;
 * - rutas que no son archivos caen en index.html, como en un servidor web.
 */
const APP_SCHEME = "app";
const APP_HOST = "mangiar";
const APP_ENTRY_URL = `${APP_SCHEME}://${APP_HOST}/index.html`;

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

  void app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    registerAppProtocol();
    registerIpcHandlers();
    // Modo offline, fase 1: el servidor local se levanta con MANGIAR_LOCAL_SERVER=1 (todavía sin
    // interruptor en la interfaz). Tiene que estar arriba antes de abrir la ventana.
    if (process.env["MANGIAR_LOCAL_SERVER"] === "1") {
      try {
        localServer = await startLocalServer();
      } catch (error) {
        dialog.showErrorBox(
          "No se pudo iniciar el servidor local",
          error instanceof Error ? error.message : String(error),
        );
      }
    }
    // Actualizaciones: las descarga/instala el ADMIN desde Configuración → Versión (ver updates.ts).
    registerUpdates();
    createWindow();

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

// Apaga la API local y Postgres antes de salir: cortar Postgres de golpe arriesga la base local.
let shuttingDown = false;
app.on("before-quit", (event) => {
  if (!localServer || shuttingDown) return;
  event.preventDefault();
  shuttingDown = true;
  const server = localServer;
  localServer = null;
  void server.stop().finally(() => app.quit());
});
