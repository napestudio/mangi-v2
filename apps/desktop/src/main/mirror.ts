import { createWriteStream, type WriteStream } from "node:fs";
import path from "node:path";
import { BrowserWindow, ipcMain, net, utilityProcess, type UtilityProcess } from "electron";
import { apiBundleDir, ensureLocalPostgres, logsDir } from "./local-server";
import { switchServerMode, type ServerMode } from "./server-mode";
import { store } from "./store";

/**
 * Copia local siempre al día + pasar a offline y volver (fase 5 de `mangiar-offline`).
 *
 * Maneja el proceso de sincronización (`sync-worker.cjs`, empaquetado junto a la API local) con
 * `utilityProcess`: nunca corre en el main ni en la interfaz. En modo nube mantiene la copia (rol
 * `mirror`); en modo offline espera la orden de subir (rol `local`). El estado del proceso se reenvía a
 * la interfaz por `mirror:status`. La pantalla de Configuración que usa todo esto llega en la fase 6.
 *
 * Mantener `MirrorWorkerStatus` en sync con `WorkerStatus` de apps/api/src/local/sync-worker.ts y con
 * su espejo en apps/app/src/lib/electron.d.ts.
 */
export interface MirrorWorkerStatus {
  role: "mirror" | "local";
  phase: "starting" | "idle" | "snapshot" | "pulling" | "uploading" | "error";
  cursor: number;
  snapshotDone: boolean;
  offlineMarker: number | null;
  lastPullAt: string | null;
  lastUploadAt: string | null;
  lastError: string | null;
  pendingLocalChanges: number;
}

export interface MirrorState {
  /** Esta PC está preparada para el modo offline (tiene token de dispositivo). */
  enabled: boolean;
  cloudApiUrl: string | null;
  status: MirrorWorkerStatus | null;
}

interface MirrorConfig {
  deviceToken: string;
  cloudApiUrl: string;
  enabledAt: string;
}

type WorkerReply = { id: number; ok: true; result: unknown } | { id: number; ok: false; error: string };
type WorkerMessage = WorkerReply | { type: "status"; status: MirrorWorkerStatus };

const MIRROR_KEY = "mirror";
/** Una subida grande por hotspot puede tardar: margen amplio antes de darla por fallida. */
const COMMAND_TIMEOUT_MS = 15 * 60 * 1000;

let worker: UtilityProcess | null = null;
let workerLog: WriteStream | null = null;
let lastStatus: MirrorWorkerStatus | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();

function config(): MirrorConfig | null {
  return (store.get(MIRROR_KEY) as MirrorConfig | undefined) ?? null;
}

export function isMirrorEnabled(): boolean {
  return config() !== null;
}

function broadcast(): void {
  const state = currentState();
  for (const window of BrowserWindow.getAllWindows()) window.webContents.send("mirror:status", state);
}

function currentState(): MirrorState {
  const current = config();
  return { enabled: current !== null, cloudApiUrl: current?.cloudApiUrl ?? null, status: lastStatus };
}

/** Lanza el proceso de sincronización si esta PC está preparada (no hace nada si no). */
export async function startSyncWorker(role: "mirror" | "local"): Promise<void> {
  const current = config();
  if (!current || worker) return;
  const database = await ensureLocalPostgres();
  workerLog ??= createWriteStream(path.join(logsDir(), "sync-worker.log"), { flags: "a" });
  const child = utilityProcess.fork(path.join(apiBundleDir(), "sync-worker.cjs"), [], {
    serviceName: "mangiar-sync",
    stdio: "pipe",
    env: {
      ...process.env,
      DATABASE_URL: database.databaseUrl,
      MIGRATIONS_DIR: database.migrationsDir,
      CLOUD_API_URL: current.cloudApiUrl,
      DEVICE_TOKEN: current.deviceToken,
      SYNC_ROLE: role,
    },
  });
  child.stdout?.on("data", (chunk: Buffer) => workerLog?.write(chunk));
  child.stderr?.on("data", (chunk: Buffer) => workerLog?.write(chunk));
  child.on("message", (message: WorkerMessage) => {
    if ("type" in message) {
      lastStatus = message.status;
      broadcast();
      return;
    }
    const waiting = pending.get(message.id);
    if (!waiting) return;
    pending.delete(message.id);
    if (message.ok) waiting.resolve(message.result);
    else waiting.reject(new Error(message.error));
  });
  child.on("exit", (code) => {
    workerLog?.write(`[mirror] El proceso de sincronización terminó con código ${code}\n`);
    worker = null;
    for (const waiting of pending.values()) waiting.reject(new Error("El proceso de sincronización se cerró"));
    pending.clear();
  });
  worker = child;
}

export async function stopSyncWorker(): Promise<void> {
  const current = worker;
  if (!current) return;
  await new Promise<void>((resolve) => {
    current.once("exit", () => resolve());
    current.kill();
  });
}

function request<T>(cmd: "status" | "pull" | "go-offline" | "upload", extra: Record<string, unknown> = {}): Promise<T> {
  const current = worker;
  if (!current) return Promise.reject(new Error("El proceso de sincronización no está corriendo"));
  const id = nextId++;
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error("La sincronización tardó demasiado"));
    }, COMMAND_TIMEOUT_MS);
    pending.set(id, {
      resolve: (value) => {
        clearTimeout(timer);
        resolve(value as T);
      },
      reject: (error) => {
        clearTimeout(timer);
        reject(error);
      },
    });
    current.postMessage({ id, cmd, ...extra });
  });
}

async function cloudRequest(url: string, method: "POST" | "DELETE", accessToken: string, body?: unknown): Promise<unknown> {
  const response = await net.fetch(url, {
    method,
    headers: { Authorization: `Bearer ${accessToken}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = (await response.json().catch(() => null)) as { data?: unknown; error?: string } | null;
  if (!response.ok) throw new Error(json?.error ?? `La nube respondió ${response.status}`);
  return json?.data;
}

/**
 * IPC para la interfaz (ADMIN, Configuración → Modo offline, fase 6). `mode` es el modo de este
 * arranque: pasar a offline solo tiene sentido en `cloud`, y volver solo en `local`.
 */
export function registerMirrorHandlers(mode: () => ServerMode): void {
  // Estado fresco (no el último informado): en modo offline el proceso no se entera de las ventas
  // nuevas, así que "pendientes de subir" hay que pedírselo cada vez.
  ipcMain.handle("mirror:get-state", async () => {
    if (worker) {
      lastStatus = await request<MirrorWorkerStatus>("status").catch(() => lastStatus);
    }
    return currentState();
  });

  /** Prepara esta PC: la nube le da su token de dispositivo y arranca la copia. */
  ipcMain.handle("mirror:enable", async (_event, accessToken: string, apiBaseUrl: string) => {
    if (mode() !== "cloud") throw new Error("La PC se prepara para el modo offline estando conectada a la nube.");
    const deviceId = store.get("deviceId") as string;
    const result = (await cloudRequest(`${apiBaseUrl}/sync/devices`, "POST", accessToken, { deviceId })) as {
      deviceToken: string;
    };
    const next: MirrorConfig = { deviceToken: result.deviceToken, cloudApiUrl: apiBaseUrl, enabledAt: new Date().toISOString() };
    store.set(MIRROR_KEY, next);
    await stopSyncWorker();
    await startSyncWorker("mirror");
    broadcast();
    return currentState();
  });

  /** Deja de mantener la copia en esta PC. Nunca con cambios offline sin subir. */
  ipcMain.handle("mirror:disable", async (_event, accessToken: string) => {
    if (lastStatus?.offlineMarker !== null && lastStatus?.offlineMarker !== undefined) {
      throw new Error("Esta PC está en modo offline: primero hay que volver a la nube y subir los cambios.");
    }
    const current = config();
    await stopSyncWorker();
    if (current) await cloudRequest(`${current.cloudApiUrl}/sync/devices`, "DELETE", accessToken).catch(() => undefined);
    store.delete(MIRROR_KEY);
    lastStatus = null;
    broadcast();
    return currentState();
  });

  ipcMain.handle("mirror:sync-now", () => request<MirrorWorkerStatus>("upload", { release: false }));

  /** Toma el control, baja el último delta y reinicia la app en modo offline. */
  ipcMain.handle("mirror:go-offline", async () => {
    if (mode() !== "cloud") throw new Error("Esta PC ya está en modo offline.");
    const status = await request<MirrorWorkerStatus>("go-offline");
    setTimeout(() => switchServerMode("local"), 300);
    return status;
  });

  /** Sube los cambios, devuelve el control a la nube y reinicia la app en modo nube. */
  ipcMain.handle("mirror:go-online", async () => {
    if (mode() !== "local") throw new Error("Esta PC no está en modo offline.");
    const status = await request<MirrorWorkerStatus>("upload", { release: true });
    setTimeout(() => switchServerMode("cloud"), 300);
    return status;
  });
}
