import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { app, BrowserWindow, dialog, globalShortcut, Menu, net, protocol } from "electron";
import { registerIpcHandlers } from "./ipc-handlers";
import { startLocalServer, stopLocalPostgres, type LocalServerHandle } from "./local-server";
import { isMirrorEnabled, registerMirrorHandlers, startSyncWorker, stopSyncWorker } from "./mirror";
import {
  registerServerModeHandlers,
  requestedServerMode,
  runtimeArgument,
  type RuntimeConfig,
} from "./server-mode";
import { registerUpdates } from "./updates";

const isDev = process.env["NODE_ENV"] === "development";

let localServer: LocalServerHandle | null = null;
/** Con qué API habla la interfaz en este arranque (ver server-mode.ts). */
let runtimeConfig: RuntimeConfig = { mode: "cloud", apiBaseUrl: null };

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
      // El preload lee de acá el modo y la URL de la API, antes de que cargue la interfaz.
      additionalArguments: [runtimeArgument(runtimeConfig)],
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
    registerServerModeHandlers();
    registerMirrorHandlers(() => runtimeConfig.mode);
    // Modo offline: si este arranque es en modo local, el servidor local tiene que estar arriba antes
    // de abrir la ventana. Si no levanta, se avisa y se sigue en modo nube (nunca una app inservible).
    if (requestedServerMode() === "local") {
      try {
        localServer = await startLocalServer();
        runtimeConfig = { mode: "local", apiBaseUrl: localServer.apiUrl };
      } catch (error) {
        dialog.showErrorBox(
          "No se pudo iniciar el servidor local",
          `${error instanceof Error ? error.message : String(error)}

La app va a usar el servidor en la nube.`,
        );
      }
    }
    // Actualizaciones: las descarga/instala el ADMIN desde Configuración → Versión (ver updates.ts).
    registerUpdates();
    createWindow();
    // Copia local siempre al día (si un ADMIN preparó esta PC): después de abrir la ventana, para no
    // demorarla. En modo offline el proceso solo espera la orden de subir.
    if (isMirrorEnabled()) {
      void startSyncWorker(runtimeConfig.mode === "local" ? "local" : "mirror").catch((error: unknown) => {
        console.error("No se pudo iniciar la sincronización:", error);
      });
    }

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

// Antes de salir: frena la sincronización y la API local, y después apaga Postgres en limpio (cortarlo
// de golpe arriesga la base local). Si nada de eso arrancó, sale directo.
let shuttingDown = false;
app.on("before-quit", (event) => {
  if (shuttingDown || (!localServer && !isMirrorEnabled())) return;
  event.preventDefault();
  shuttingDown = true;
  const server = localServer;
  localServer = null;
  void (async () => {
    await stopSyncWorker().catch(() => undefined);
    await server?.stop().catch(() => undefined);
    await stopLocalPostgres().catch(() => undefined);
  })().finally(() => app.quit());
});
