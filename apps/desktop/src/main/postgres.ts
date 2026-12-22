import { execFile, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { app } from "electron";

const execFileAsync = promisify(execFile);

/**
 * Corre un comando sin conectar su stdout/stderr. Hace falta para `pg_ctl start`: el `postgres` que
 * deja corriendo en segundo plano hereda esos handles, así que con execFile la promesa nunca resuelve
 * (la salida nunca se cierra). La salida del server va al archivo de `--log`.
 */
function runWithoutOutput(command: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "ignore", windowsHide: true });
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${path.basename(command)} salió con código ${code}`))));
  });
}

/**
 * Postgres embebido del servidor local (modo offline), manejado directo con `initdb`/`pg_ctl`.
 *
 * Los binarios salen del paquete `@embedded-postgres/windows-x64` (dependencia de build): en el
 * instalador se copian a `resources/postgres` (extraResources, FUERA de app.asar: un .exe dentro del
 * asar no se puede ejecutar). No se usa la librería `embedded-postgres` porque en Windows frena
 * Postgres con `taskkill /f` (un corte de luz en cada cierre) y calcula las rutas desde el asar.
 */
export interface LocalPostgresOptions {
  dataDir: string;
  logFile: string;
  port: number;
  user: string;
  password: string;
}

function binDir(): string {
  const nativeDir = app.isPackaged
    ? path.join(process.resourcesPath, "postgres")
    : path.join(__dirname, "../../node_modules/@embedded-postgres/windows-x64/native");
  return path.join(nativeDir, "bin");
}

function exe(name: "initdb" | "pg_ctl"): string {
  return path.join(binDir(), process.platform === "win32" ? `${name}.exe` : name);
}

/**
 * Flags con los que corre el server. `timezone=UTC` es obligatorio: igual que el Postgres de la nube.
 * Sin esto toma la zona de Windows (-03) y lo que la base fecha sola (`@default(now())` →
 * CURRENT_TIMESTAMP en columnas `timestamp` sin zona) queda 3 h corrido, porque Prisma lee esas
 * columnas como UTC. Rompe fechas de pedidos, numeración diaria y reportes de caja.
 */
function serverOptions(port: number): string {
  return [
    `-p ${port}`,
    // Solo conexiones locales: la base nunca queda expuesta a la red del local (v1: una sola terminal).
    "-c listen_addresses=127.0.0.1",
    "-c timezone=UTC",
    "-c log_timezone=UTC",
  ].join(" ");
}

export class LocalPostgres {
  constructor(private readonly options: LocalPostgresOptions) {}

  get isInitialized(): boolean {
    return existsSync(path.join(this.options.dataDir, "PG_VERSION"));
  }

  /** Primer arranque en esta PC: crea el cluster (UTF-8, orden alfabético en español vía ICU). */
  async initialize(): Promise<void> {
    if (this.isInitialized) return;
    // initdb pide la contraseña por archivo; se borra apenas termina.
    const passwordFile = path.join(tmpdir(), `mangiar-pg-${randomBytes(8).toString("hex")}`);
    writeFileSync(passwordFile, `${this.options.password}\n`, { mode: 0o600 });
    try {
      await execFileAsync(exe("initdb"), [
        `--pgdata=${this.options.dataDir}`,
        `--username=${this.options.user}`,
        `--pwfile=${passwordFile}`,
        "--auth=scram-sha-256",
        "--encoding=UTF8",
        "--locale=C",
        "--locale-provider=icu",
        "--icu-locale=es-AR",
      ]);
    } finally {
      rmSync(passwordFile, { force: true });
    }
  }

  async isRunning(): Promise<boolean> {
    try {
      await execFileAsync(exe("pg_ctl"), ["status", `--pgdata=${this.options.dataDir}`]);
      return true;
    } catch {
      return false; // pg_ctl status sale con código 3 si no está corriendo.
    }
  }

  /**
   * Arranca y espera a que acepte conexiones (`-w`). Si quedó corriendo de una sesión anterior
   * (la app se cerró mal), lo reutiliza: mismo cluster, mismo puerto, mismas credenciales.
   */
  async start(): Promise<void> {
    if (await this.isRunning()) return;
    await runWithoutOutput(exe("pg_ctl"), [
      "start",
      "-w",
      "-t",
      "60",
      `--pgdata=${this.options.dataDir}`,
      `--log=${this.options.logFile}`,
      `-o`,
      serverOptions(this.options.port),
    ]);
  }

  /** Apagado limpio (`-m fast`): cierra conexiones y hace checkpoint. Nunca matar el proceso. */
  async stop(): Promise<void> {
    if (!(await this.isRunning())) return;
    await execFileAsync(exe("pg_ctl"), ["stop", "-w", "-t", "30", "-m", "fast", `--pgdata=${this.options.dataDir}`]);
  }
}
