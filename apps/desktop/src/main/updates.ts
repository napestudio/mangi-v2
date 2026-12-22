import { app, BrowserWindow, ipcMain } from "electron";
import { autoUpdater, type ProgressInfo, type UpdateInfo } from "electron-updater";

/**
 * Actualizaciones del escritorio, controladas por el ADMIN desde Configuración → Versión
 * (`apps/app/src/routes/_app/settings/version.tsx`). Ver la skill `mangiar-versioning`.
 *
 * - Al abrir la app se BUSCA si hay versión nueva, pero NO se descarga sola: la descarga y la
 *   instalación las dispara el admin desde esa pantalla.
 * - Una vez descargada, si el admin no reinicia, se instala sola al cerrar la app.
 *
 * Mantener `UpdateState` en sync con su espejo en `apps/app/src/lib/electron.d.ts`.
 */
export type UpdateStatus =
  | "unsupported"
  | "idle"
  | "checking"
  | "available"
  | "not-available"
  | "downloading"
  | "downloaded"
  | "error";

export interface UpdateState {
  status: UpdateStatus;
  currentVersion: string;
  availableVersion: string | null;
  releaseNotes: string | null;
  releaseDate: string | null;
  progressPercent: number | null;
  error: string | null;
  lastCheckedAt: string | null;
}

// Solo para probar en desarrollo contra un servidor local con un latest.yml (ver la skill).
const devFeedUrl = app.isPackaged ? undefined : process.env["MANGIAR_DEV_UPDATE_URL"];
const supported = app.isPackaged || Boolean(devFeedUrl);

let state: UpdateState = {
  status: supported ? "idle" : "unsupported",
  currentVersion: app.getVersion(),
  availableVersion: null,
  releaseNotes: null,
  releaseDate: null,
  progressPercent: null,
  error: null,
  lastCheckedAt: null,
};

function setState(patch: Partial<UpdateState>): void {
  state = { ...state, ...patch };
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send("updates:state", state);
  }
}

function normalizeReleaseNotes(notes: UpdateInfo["releaseNotes"]): string | null {
  if (!notes) return null;
  if (typeof notes === "string") return notes;
  const joined = notes
    .map((entry) => entry.note)
    .filter((note): note is string => Boolean(note))
    .join("\n\n");
  return joined || null;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function check(): Promise<UpdateState> {
  if (!supported || state.status === "checking" || state.status === "downloading") return state;
  try {
    await autoUpdater.checkForUpdates();
  } catch (error) {
    setState({ status: "error", error: describeError(error), lastCheckedAt: new Date().toISOString() });
  }
  return state;
}

export function registerUpdates(): void {
  ipcMain.handle("updates:get-state", () => state);
  ipcMain.handle("updates:check", () => check());
  ipcMain.handle("updates:download", async () => {
    if (state.status !== "available") return state;
    try {
      await autoUpdater.downloadUpdate();
    } catch (error) {
      setState({ status: "error", error: describeError(error) });
    }
    return state;
  });
  ipcMain.handle("updates:install", () => {
    if (state.status !== "downloaded") return state;
    // isSilent: el instalador NSIS corre sin ventanas; isForceRunAfter: reabre la app al terminar.
    autoUpdater.quitAndInstall(true, true);
    return state;
  });

  if (!supported) return;

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  if (devFeedUrl) {
    autoUpdater.forceDevUpdateConfig = true;
    autoUpdater.setFeedURL({ provider: "generic", url: devFeedUrl });
  }

  autoUpdater.on("checking-for-update", () => setState({ status: "checking", error: null }));
  autoUpdater.on("update-available", (info: UpdateInfo) =>
    setState({
      status: "available",
      availableVersion: info.version,
      releaseNotes: normalizeReleaseNotes(info.releaseNotes),
      releaseDate: info.releaseDate ?? null,
      lastCheckedAt: new Date().toISOString(),
    }),
  );
  autoUpdater.on("update-not-available", () =>
    setState({
      status: "not-available",
      availableVersion: null,
      releaseNotes: null,
      releaseDate: null,
      lastCheckedAt: new Date().toISOString(),
    }),
  );
  autoUpdater.on("download-progress", (progress: ProgressInfo) =>
    setState({ status: "downloading", progressPercent: Math.round(progress.percent) }),
  );
  autoUpdater.on("update-downloaded", (info: UpdateInfo) =>
    setState({ status: "downloaded", availableVersion: info.version, progressPercent: 100 }),
  );
  autoUpdater.on("error", (error: Error) => setState({ status: "error", error: error.message }));

  // Búsqueda inicial (sin descargar) para que la pantalla ya tenga el estado al abrirse.
  void check();
}
