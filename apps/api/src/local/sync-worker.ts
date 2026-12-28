/**
 * Proceso de sincronización de la PC (fase 5 de `mangiar-offline`). Lo lanza la app de escritorio
 * (`apps/desktop/src/main/mirror.ts`) con `utilityProcess`; corre aparte del main y de la interfaz,
 * así nunca los frena. Habla con la base LOCAL (Postgres embebido) y con la API de la NUBE con el
 * token de dispositivo.
 *
 * Roles:
 * - `mirror` (app en modo nube): mantiene la copia local al día — copia completa la primera vez y
 *   después baja solo lo nuevo cuando la nube avisa (`sync:changes`) o cada 10 minutos.
 * - `local` (app en modo offline): no baja nada; espera la orden de subir (con hotspot).
 *
 * Al aplicar datos que vienen de la nube usa `session_replication_role = replica`: los triggers locales
 * no se disparan, así el registro de cambios LOCAL contiene solo lo que se hizo en esta PC — exactamente
 * lo que hay que subir al volver.
 *
 * Órdenes (mensajes del main): `status`, `pull`, `go-offline`, `upload { release }`.
 */
import { Client } from "pg";
import { io, type Socket } from "socket.io-client";
import {
  applyChanges,
  listSyncTables,
  resolveChanges,
  type SqlRunner,
  type SyncRow,
  type SyncTable,
  upsertRows,
} from "../sync-core/sync-sql";
import { ensureLocalDatabase, migrateLocalDatabase } from "./migrate-local";

type Role = "mirror" | "local";

interface WorkerState {
  /** Cursor (seq de la nube) hasta donde la copia está garantizada. */
  cursor: number;
  snapshotDone: boolean;
  /** seq LOCAL desde el que empiezan los cambios hechos offline (null = no está en modo offline). */
  offlineMarker: number | null;
  lastPullAt: string | null;
  lastUploadAt: string | null;
}

export interface WorkerStatus extends WorkerState {
  role: Role;
  phase: "starting" | "idle" | "snapshot" | "pulling" | "uploading" | "error";
  lastError: string | null;
  /** Filas cambiadas en la PC que todavía no se subieron (solo con offlineMarker). */
  pendingLocalChanges: number;
}

interface Command {
  id: number;
  cmd: "status" | "pull" | "go-offline" | "upload";
  release?: boolean;
}

type Reply = { id: number; ok: true; result: unknown } | { id: number; ok: false; error: string };
type Outgoing = Reply | { type: "status"; status: WorkerStatus };

/** Puerto de mensajes de Electron (`utilityProcess`) o de `child_process.fork` (pruebas). */
interface MessagePort {
  send(message: Outgoing): void;
  onMessage(handler: (message: Command) => void): void;
}

const SAFETY_PULL_MS = 10 * 60 * 1000;
const UPLOAD_BATCH_ROWS = 300;
const SNAPSHOT_PAGE = 1000;
const STATE_TABLE = `"_mangiar_sync_state"`;

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Falta ${name}`);
  return value;
}

function messagePort(): MessagePort {
  const electronPort = (
    process as unknown as {
      parentPort?: {
        postMessage(message: unknown): void;
        on(event: "message", listener: (event: { data: unknown }) => void): void;
      };
    }
  ).parentPort;
  if (electronPort) {
    return {
      send: (message) => electronPort.postMessage(message),
      onMessage: (handler) => electronPort.on("message", (event) => handler(event.data as Command)),
    };
  }
  return {
    send: (message) => process.send?.(message),
    onMessage: (handler) => process.on("message", (message) => handler(message as Command)),
  };
}

class SyncWorker {
  private readonly db: Client;
  private readonly local: SqlRunner;
  /**
   * Conexión aparte para consultar el estado: la principal puede estar adentro de una transacción
   * aplicando cambios, y una lectura de estado no tiene que mezclarse con ella.
   */
  private readonly statusDb: Client;
  private state: WorkerState = {
    cursor: 0,
    snapshotDone: false,
    offlineMarker: null,
    lastPullAt: null,
    lastUploadAt: null,
  };
  private phase: WorkerStatus["phase"] = "starting";
  private lastError: string | null = null;
  private tables: SyncTable[] = [];
  private socket: Socket | null = null;
  private safetyTimer: NodeJS.Timeout | null = null;
  private pulling: Promise<void> | null = null;
  private pullAgain = false;
  private busy: Promise<unknown> = Promise.resolve();

  constructor(
    private role: Role,
    private readonly cloudUrl: string,
    private readonly deviceToken: string,
    private readonly port: MessagePort,
  ) {
    this.db = new Client({ connectionString: env("DATABASE_URL") });
    this.local = {
      query: async <T>(sql: string, params: unknown[] = []) => (await this.db.query(sql, params)).rows as T[],
    };
    this.statusDb = new Client({ connectionString: env("DATABASE_URL") });
  }

  async start(): Promise<void> {
    await ensureLocalDatabase(env("DATABASE_URL"));
    await migrateLocalDatabase(env("DATABASE_URL"), env("MIGRATIONS_DIR"));
    await this.db.connect();
    await this.statusDb.connect();
    await this.db.query(`CREATE TABLE IF NOT EXISTS ${STATE_TABLE} ("key" text PRIMARY KEY, "value" jsonb NOT NULL)`);
    const [saved] = await this.local.query<{ value: WorkerState }>(
      `SELECT "value" FROM ${STATE_TABLE} WHERE "key" = 'state'`,
    );
    if (saved) this.state = { ...this.state, ...saved.value };
    this.tables = await listSyncTables(this.local);
    this.phase = "idle";
    this.port.onMessage((command) => void this.handle(command));
    await this.emitStatus();
    if (this.role === "mirror" && this.state.offlineMarker === null) this.startMirror();
  }

  // ---------- estado ----------

  private async saveState(): Promise<void> {
    await this.db.query(
      `INSERT INTO ${STATE_TABLE} ("key", "value") VALUES ('state', $1::jsonb)
       ON CONFLICT ("key") DO UPDATE SET "value" = EXCLUDED."value"`,
      [JSON.stringify(this.state)],
    );
  }

  private async status(): Promise<WorkerStatus> {
    let pending = 0;
    if (this.state.offlineMarker !== null) {
      const { rows } = await this.statusDb.query<{ n: string }>(
        `SELECT count(DISTINCT ("tableName", "rowId"))::text AS "n" FROM "SyncChange" WHERE "seq" > $1`,
        [this.state.offlineMarker],
      );
      pending = Number(rows[0]?.n ?? 0);
    }
    return {
      ...this.state,
      role: this.role,
      phase: this.phase,
      lastError: this.lastError,
      pendingLocalChanges: pending,
    };
  }

  private async emitStatus(): Promise<void> {
    this.port.send({ type: "status", status: await this.status() });
  }

  // ---------- nube ----------

  private async cloud<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    const response = await fetch(`${this.cloudUrl}${path}`, {
      method,
      headers: { Authorization: `Bearer ${this.deviceToken}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = (await response.json().catch(() => null)) as { data?: T; error?: string } | null;
    if (!response.ok) throw new Error(json?.error ?? `La nube respondió ${response.status} a ${path}`);
    return json?.data as T;
  }

  /** Aplica datos de la nube sin disparar los triggers locales (ver comentario del archivo). */
  private async applyFromCloud(apply: () => Promise<void>): Promise<void> {
    await this.db.query("BEGIN");
    try {
      await this.db.query("SET LOCAL session_replication_role = replica");
      await apply();
      await this.db.query("COMMIT");
    } catch (error) {
      await this.db.query("ROLLBACK");
      throw error;
    }
  }

  // ---------- copia ----------

  private async snapshot(): Promise<void> {
    this.phase = "snapshot";
    await this.emitStatus();
    const start = await this.cloud<{ startSeq: number; tables: SyncTable[] }>("GET", "/sync/snapshot");
    const syncable = this.tables.filter((table) => table.syncable);
    await this.applyFromCloud(async () => {
      // Copia limpia: TRUNCATE no dispara los triggers de fila/sentencia del registro de cambios.
      await this.db.query(`TRUNCATE ${syncable.map((table) => `"${table.name}"`).join(", ")} CASCADE`);
      for (const table of syncable) {
        let after: string | null = null;
        do {
          const page: { rows: SyncRow[]; nextAfter: string | null } = await this.cloud(
            "GET",
            `/sync/snapshot/${table.name}?limit=${SNAPSHOT_PAGE}${after ? `&after=${encodeURIComponent(after)}` : ""}`,
          );
          await upsertRows(this.local, table.name, page.rows);
          after = page.nextAfter;
        } while (after);
      }
    });
    this.state = { ...this.state, cursor: start.startSeq, snapshotDone: true, lastPullAt: new Date().toISOString() };
    await this.saveState();
  }

  /** Baja lo nuevo desde el cursor (paginado). Si la nube dice que el cursor quedó viejo, rehace la copia. */
  private async pullOnce(): Promise<void> {
    if (!this.state.snapshotDone) {
      await this.snapshot();
    }
    this.phase = "pulling";
    let after = this.state.cursor;
    let cursor = this.state.cursor;
    for (;;) {
      const page = await this.cloud<{
        reset: boolean;
        upserts: Record<string, SyncRow[]>;
        deletes: Record<string, string[]>;
        lastSeq: number;
        safeSeq: number;
        hasMore: boolean;
      }>("GET", `/sync/changes?after=${after}`);
      if (page.reset) {
        this.state = { ...this.state, snapshotDone: false };
        await this.snapshot();
        return;
      }
      await this.applyFromCloud(() => applyChanges(this.local, this.tables, page.upserts, page.deletes));
      cursor = Math.max(cursor, page.safeSeq);
      if (!page.hasMore) break;
      after = page.lastSeq;
    }
    this.state = { ...this.state, cursor, lastPullAt: new Date().toISOString() };
    await this.saveState();
  }

  /** Una bajada a la vez; si llega otro aviso mientras tanto, se hace una más al terminar. */
  private pull(): Promise<void> {
    if (this.pulling) {
      this.pullAgain = true;
      return this.pulling;
    }
    this.pulling = (async () => {
      try {
        do {
          this.pullAgain = false;
          await this.pullOnce();
        } while (this.pullAgain);
        this.lastError = null;
        this.phase = "idle";
      } catch (error) {
        this.lastError = error instanceof Error ? error.message : String(error);
        this.phase = "error";
      } finally {
        this.pulling = null;
        await this.emitStatus();
      }
    })();
    return this.pulling;
  }

  private startMirror(): void {
    this.socket = io(this.cloudUrl, {
      auth: { token: this.deviceToken },
      transports: ["websocket"],
      reconnectionDelayMax: 30_000,
    });
    this.socket.on("connect", () => {
      this.socket?.emit("subscribe:mirror");
      void this.pull(); // al (re)conectar puede haber cambios de mientras no había conexión
    });
    this.socket.on("sync:changes", () => void this.pull());
    this.safetyTimer = setInterval(() => void this.pull(), SAFETY_PULL_MS);
    void this.pull();
  }

  private stopMirror(): void {
    this.socket?.close();
    this.socket = null;
    if (this.safetyTimer) clearInterval(this.safetyTimer);
    this.safetyTimer = null;
  }

  // ---------- modo offline ----------

  /** Tomar el control en la nube, bajar el último delta y marcar desde dónde empiezan los cambios locales. */
  private async goOffline(): Promise<WorkerStatus> {
    await this.cloud("POST", "/sync/lease");
    this.stopMirror();
    await this.pull();
    if (this.phase === "error") throw new Error(this.lastError ?? "No se pudo bajar el último delta");
    const [row] = await this.local.query<{ seq: string | null }>(`SELECT max("seq")::text AS "seq" FROM "SyncChange"`);
    this.state = { ...this.state, offlineMarker: Number(row?.seq ?? 0) };
    this.role = "local";
    await this.saveState();
    return this.status();
  }

  /**
   * Sube lo que cambió en la PC desde la marca (estado actual de cada fila, en lotes idempotentes:
   * altas padres primero, bajas hijos primero). Con `release`, al terminar devuelve el control a la nube.
   */
  private async upload(release: boolean): Promise<WorkerStatus> {
    if (this.state.offlineMarker === null) throw new Error("Esta PC no está en modo offline");
    this.phase = "uploading";
    await this.emitStatus();
    try {
      const [top] = await this.local.query<{ seq: string | null }>(
        `SELECT max("seq")::text AS "seq" FROM "SyncChange"`,
      );
      const upTo = Number(top?.seq ?? 0);
      const changes = await this.local.query<{ tableName: string; rowId: string }>(
        `SELECT DISTINCT "tableName", "rowId" FROM "SyncChange" WHERE "seq" > $1 AND "seq" <= $2`,
        [this.state.offlineMarker, upTo],
      );
      const { upserts, deletes } = await resolveChanges(this.local, changes, this.tables);
      const ordered = this.tables.filter((table) => table.syncable);
      let upserted = 0;
      let deleted = 0;
      for (const table of ordered) {
        const rows = upserts[table.name] ?? [];
        for (let index = 0; index < rows.length; index += UPLOAD_BATCH_ROWS) {
          const batch = rows.slice(index, index + UPLOAD_BATCH_ROWS);
          await this.cloud("POST", "/sync/upload", { upserts: { [table.name]: batch }, deletes: {} });
          upserted += batch.length;
        }
      }
      for (const table of [...ordered].reverse()) {
        const ids = deletes[table.name] ?? [];
        for (let index = 0; index < ids.length; index += UPLOAD_BATCH_ROWS) {
          const batch = ids.slice(index, index + UPLOAD_BATCH_ROWS);
          await this.cloud("POST", "/sync/upload", { upserts: {}, deletes: { [table.name]: batch } });
          deleted += batch.length;
        }
      }
      await this.cloud("POST", "/sync/upload/complete", { upserted, deleted });
      this.state = { ...this.state, offlineMarker: upTo, lastUploadAt: new Date().toISOString() };
      if (release) {
        await this.cloud("POST", "/sync/release");
        this.state = { ...this.state, offlineMarker: null };
        this.role = "mirror";
      }
      await this.saveState();
      this.lastError = null;
      this.phase = "idle";
      if (release) this.startMirror();
      return await this.status();
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : String(error);
      this.phase = "error";
      await this.emitStatus();
      throw error;
    }
  }

  // ---------- órdenes ----------

  private async handle(command: Command): Promise<void> {
    // Las órdenes se ejecutan de a una (nunca una subida en medio de un pase a offline).
    this.busy = this.busy.then(async () => {
      try {
        let result: unknown;
        if (command.cmd === "status") result = await this.status();
        else if (command.cmd === "pull") {
          await this.pull();
          result = await this.status();
        } else if (command.cmd === "go-offline") result = await this.goOffline();
        else if (command.cmd === "upload") result = await this.upload(Boolean(command.release));
        else throw new Error(`Orden desconocida: ${String(command.cmd)}`);
        this.port.send({ id: command.id, ok: true, result });
      } catch (error) {
        this.port.send({ id: command.id, ok: false, error: error instanceof Error ? error.message : String(error) });
      }
      await this.emitStatus();
    });
    await this.busy;
  }
}

const role: Role = process.env["SYNC_ROLE"] === "local" ? "local" : "mirror";
const worker = new SyncWorker(role, env("CLOUD_API_URL").replace(/\/+$/, ""), env("DEVICE_TOKEN"), messagePort());
worker.start().catch((error: unknown) => {
  console.error("[sync-worker] No se pudo iniciar:", error instanceof Error ? error.message : error);
  process.exit(1);
});
