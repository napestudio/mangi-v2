import { randomBytes } from "node:crypto";
import { createWriteStream, mkdirSync, type WriteStream } from "node:fs";
import path from "node:path";
import { app, net, utilityProcess, type UtilityProcess } from "electron";
import { LocalPostgres } from "./postgres";
import { store } from "./store";

/**
 * Servidor local del modo offline (fase 1 — ver la skill `mangiar-offline`):
 * Postgres embebido + la MISMA API de Nest (`apps/api`, empaquetada con `pnpm --filter api bundle:local`)
 * corriendo como proceso hijo de Electron. Todo escucha solo en 127.0.0.1 (v1: una sola terminal).
 *
 * Lo arranca `index.ts` cuando el modo de este arranque es `local` (`server-mode.ts`: `MANGIAR_LOCAL_SERVER=1`
 * o `serverMode` guardado en electron-store). El interruptor en la interfaz llega en la fase 6.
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

/** API empaquetada: en el instalador va en resources/api; sin empaquetar, el dist-local de apps/api. */
function apiBundleDir(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, "api")
    : path.join(__dirname, "../../../api/dist-local");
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

export async function startLocalServer(): Promise<LocalServerHandle> {
  const config = loadConfig();
  const dataRoot = path.join(app.getPath("userData"), "local-server");
  const logsDir = path.join(app.getPath("userData"), "logs");
  mkdirSync(dataRoot, { recursive: true });
  mkdirSync(logsDir, { recursive: true });
  const apiLog: WriteStream = createWriteStream(path.join(logsDir, "local-api.log"), { flags: "a" });

  const pg = new LocalPostgres({
    dataDir: path.join(dataRoot, "pgdata"),
    logFile: path.join(logsDir, "local-postgres.log"),
    port: config.pgPort,
    user: DATABASE_USER,
    password: config.pgPassword,
  });
  await pg.initialize();
  await pg.start();
  // La base `mangiar` la crea el propio servidor local al arrancar (main-local.ts), antes de migrar.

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
      DATABASE_URL: `postgresql://${DATABASE_USER}:${config.pgPassword}@127.0.0.1:${config.pgPort}/${DATABASE_NAME}`,
      REDIS_URL: "memory://",
      MIGRATIONS_DIR: path.join(bundleDir, "migrations"),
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
    await pg.stop();
    throw error;
  }

  let stopped = false;
  return {
    apiUrl,
    stop: async () => {
      if (stopped) return;
      stopped = true;
      if (alive) child.kill();
      await pg.stop();
      apiLog.end();
    },
  };
}
