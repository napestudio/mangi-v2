import { randomBytes } from "node:crypto";
import { createWriteStream, mkdirSync, type WriteStream } from "node:fs";
import path from "node:path";
import { app, net, utilityProcess, type UtilityProcess } from "electron";
import { LocalPostgres } from "./postgres";
import { store } from "./store";

/**
 * Servidor local del modo offline (ver la skill `mangiar-offline`):
 * - Postgres embebido (`ensureLocalPostgres`): lo comparten el servidor local (modo offline) y el
 *   proceso de sincronización que mantiene la copia al día (modo nube, `mirror.ts`).
 * - La MISMA API de Nest (`apps/api`, empaquetada con `bundle:local`) como proceso hijo, solo en modo
 *   offline (`startLocalServer`). Todo escucha solo en 127.0.0.1 (v1: una sola terminal).
 */

interface LocalServerConfig {
  pgPort: number;
  pgPassword: string;
  apiPort: number;
  jwtAccessSecret: string;
  jwtRefreshSecret: string;
  /** La API la exige al arrancar; en modo offline no se factura, así que nunca cifra nada real. */
  fiscalEncryptionKey: string;
}

export interface LocalServerHandle {
  apiUrl: string;
  stop: () => Promise<void>;
}

const CONFIG_KEY = "localServer";
const DATABASE_NAME = "mangiar";
const DATABASE_USER = "mangiar";
const HEALTH_TIMEOUT_MS = 60_000;

/** Puertos y secretos se generan una vez por PC y quedan en electron-store (nunca salen de la máquina). */
function loadConfig(): LocalServerConfig {
  const existing = store.get(CONFIG_KEY) as LocalServerConfig | undefined;
  if (existing) return existing;
  const config: LocalServerConfig = {
    pgPort: 39101,
    pgPassword: randomBytes(24).toString("hex"),
    apiPort: 39100,
    jwtAccessSecret: randomBytes(32).toString("hex"),
    jwtRefreshSecret: randomBytes(32).toString("hex"),
    fiscalEncryptionKey: randomBytes(32).toString("base64"),
  };
  store.set(CONFIG_KEY, config);
  return config;
}

/** API empaquetada (y el proceso de sincronización): en el instalador, resources/api; sin empaquetar, el dist-local de apps/api. */
export function apiBundleDir(): string {
  return app.isPackaged ? path.join(process.resourcesPath, "api") : path.join(__dirname, "../../../api/dist-local");
}

export function logsDir(): string {
  const dir = path.join(app.getPath("userData"), "logs");
  mkdirSync(dir, { recursive: true });
  return dir;
}

export interface LocalDatabase {
  databaseUrl: string;
  migrationsDir: string;
}

let postgres: LocalPostgres | null = null;
let postgresReady: Promise<LocalDatabase> | null = null;

/** Arranca (una sola vez por sesión de la app) el Postgres embebido y devuelve cómo conectarse. */
export function ensureLocalPostgres(): Promise<LocalDatabase> {
  postgresReady ??= (async () => {
    const config = loadConfig();
    const dataRoot = path.join(app.getPath("userData"), "local-server");
    mkdirSync(dataRoot, { recursive: true });
    postgres = new LocalPostgres({
      dataDir: path.join(dataRoot, "pgdata"),
      logFile: path.join(logsDir(), "local-postgres.log"),
      port: config.pgPort,
      user: DATABASE_USER,
      password: config.pgPassword,
    });
    await postgres.initialize();
    await postgres.start();
    // La base `mangiar` la crean el servidor local o el proceso de sincronización al arrancar, antes de migrar.
    return {
      databaseUrl: `postgresql://${DATABASE_USER}:${config.pgPassword}@127.0.0.1:${config.pgPort}/${DATABASE_NAME}`,
      migrationsDir: path.join(apiBundleDir(), "migrations"),
    };
  })();
  postgresReady.catch(() => {
    postgresReady = null;
  });
  return postgresReady;
}

/** Apagado limpio de Postgres (después de frenar todo lo que lo usa). */
export async function stopLocalPostgres(): Promise<void> {
  const current = postgres;
  postgres = null;
  postgresReady = null;
  await current?.stop();
}

async function waitForHealth(url: string, isAlive: () => boolean): Promise<void> {
  const deadline = Date.now() + HEALTH_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (!isAlive()) throw new Error("El servidor local se cerró al arrancar (ver logs/local-api.log)");
    try {
      const response = await net.fetch(`${url}/health`);
      if (response.ok) return;
    } catch {
      // Todavía no escucha.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`El servidor local no respondió en ${HEALTH_TIMEOUT_MS / 1000} segundos`);
}

/** Levanta la API local sobre el Postgres embebido. `stop` frena solo la API (Postgres lo frena el main). */
export async function startLocalServer(): Promise<LocalServerHandle> {
  const config = loadConfig();
  const database = await ensureLocalPostgres();
  const apiLog: WriteStream = createWriteStream(path.join(logsDir(), "local-api.log"), { flags: "a" });

  const bundleDir = apiBundleDir();
  const apiUrl = `http://127.0.0.1:${config.apiPort}`;
  const child: UtilityProcess = utilityProcess.fork(path.join(bundleDir, "main-local.cjs"), [], {
    serviceName: "mangiar-local-api",
    stdio: "pipe",
    env: {
      ...process.env,
      DEPLOYMENT_MODE: "local",
      NODE_ENV: "production",
      HOST: "127.0.0.1",
      PORT: String(config.apiPort),
      DATABASE_URL: database.databaseUrl,
      REDIS_URL: "memory://",
      MIGRATIONS_DIR: database.migrationsDir,
      JWT_ACCESS_SECRET: config.jwtAccessSecret,
      JWT_REFRESH_SECRET: config.jwtRefreshSecret,
      JWT_ACCESS_EXPIRES: "15m",
      JWT_REFRESH_EXPIRES: "30d",
      // Interfaz empaquetada (app://) y Vite en desarrollo.
      CORS_ORIGIN: "app://mangiar,http://localhost:5173",
      FISCAL_ENCRYPTION_KEY: config.fiscalEncryptionKey,
    },
  });
  let alive = true;
  child.stdout?.on("data", (chunk: Buffer) => apiLog.write(chunk));
  child.stderr?.on("data", (chunk: Buffer) => apiLog.write(chunk));
  child.on("exit", (code) => {
    alive = false;
    apiLog.write(`[local-server] La API local terminó con código ${code}\n`);
  });

  try {
    await waitForHealth(apiUrl, () => alive);
  } catch (error) {
    if (alive) child.kill();
    throw error;
  }

  let stopped = false;
  return {
    apiUrl,
    stop: async () => {
      if (stopped) return;
      stopped = true;
      if (alive) child.kill();
      apiLog.end();
    },
  };
}
