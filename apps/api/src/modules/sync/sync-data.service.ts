import { BadRequestException, ConflictException, ForbiddenException, Injectable } from "@nestjs/common";
import { AuditAction } from "@mangiar/shared";
import { AuditLogService } from "../../common/audit/audit-log.service";
import { PrismaService } from "../../prisma/prisma.service";
import {
  applyChanges,
  type ChangeEntry,
  CURSOR_SAFETY_MS,
  idsOutsideScope,
  listSyncTables,
  readScopePage,
  resolveChanges,
  type SqlRunner,
  type SyncRow,
  type SyncTable,
} from "../../sync-core/sync-sql";
import type { SyncDevice } from "./sync-device.service";

const CHANGES_PAGE = 1000;
const SNAPSHOT_PAGE_MAX = 2000;

/** Campos de Restaurant que manda la nube: una subida desde la PC nunca los pisa. */
const CLOUD_OWNED_RESTAURANT_FIELDS = [
  "offlineDeviceId",
  "offlineSince",
  "offlineByUserId",
  "lastOfflineSyncAt",
  "mirrorDeviceId",
  "mirrorEnabledAt",
] as const;

type PrismaLike = Pick<PrismaService, "$queryRawUnsafe">;

function runner(db: PrismaLike): SqlRunner {
  return {
    query: async <T>(sql: string, params: unknown[] = []) => (await db.$queryRawUnsafe(sql, ...params)) as T[],
  };
}

export interface ChangesPage {
  /** true: la PC quedó atrás de la retención del registro → tiene que volver a bajar la copia completa. */
  reset: boolean;
  upserts: Record<string, SyncRow[]>;
  deletes: Record<string, string[]>;
  /** Último seq de esta página (para pedir la siguiente si `hasMore`). */
  lastSeq: number;
  /** Hasta dónde la PC puede avanzar su cursor sin riesgo de perder cambios (ver CURSOR_SAFETY_MS). */
  safeSeq: number;
  hasMore: boolean;
}

export interface UploadPayload {
  upserts: Record<string, SyncRow[]>;
  deletes: Record<string, string[]>;
}

/** Copia completa, delta y subida de la copia local (fase 5 de `mangiar-offline`). */
@Injectable()
export class SyncDataService {
  private tablesCache: SyncTable[] | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  async tables(): Promise<SyncTable[]> {
    this.tablesCache ??= await listSyncTables(runner(this.prisma));
    return this.tablesCache;
  }

  private async syncableTable(name: string): Promise<SyncTable> {
    const table = (await this.tables()).find((entry) => entry.name === name && entry.syncable);
    if (!table) throw new BadRequestException(`La tabla ${name} no se sincroniza`);
    return table;
  }

  /** Inicio de una copia completa: el cursor desde el que después se piden los cambios. */
  async snapshotStart(device: SyncDevice): Promise<{ startSeq: number; tables: SyncTable[] }> {
    const [row] = await this.prisma.$queryRawUnsafe<{ seq: bigint | null }[]>(
      `SELECT max("seq") AS "seq" FROM "SyncChange"
        WHERE "restaurantId" = $1 AND "changedAt" < now() - ($2::int * interval '1 millisecond')`,
      device.restaurantId,
      CURSOR_SAFETY_MS,
    );
    return { startSeq: Number(row?.seq ?? 0), tables: (await this.tables()).filter((table) => table.syncable) };
  }

  async snapshotPage(
    device: SyncDevice,
    table: string,
    afterId: string | null,
    limit: number,
  ): Promise<{ rows: SyncRow[]; nextAfter: string | null }> {
    await this.syncableTable(table);
    const pageSize = Math.min(Math.max(limit, 1), SNAPSHOT_PAGE_MAX);
    const rows = await readScopePage(runner(this.prisma), table, device.restaurantId, afterId, pageSize);
    return { rows, nextAfter: rows.length === pageSize ? rows[rows.length - 1].id : null };
  }

  async changes(device: SyncDevice, after: number): Promise<ChangesPage> {
    const db = runner(this.prisma);
    if (await this.cursorWasPurged(after)) {
      return { reset: true, upserts: {}, deletes: {}, lastSeq: after, safeSeq: after, hasMore: false };
    }
    const rows = await this.prisma.$queryRawUnsafe<
      { seq: bigint; tableName: string; rowId: string; op: ChangeEntry["op"]; safe: boolean }[]
    >(
      `SELECT "seq", "tableName", "rowId", "op",
              "changedAt" < now() - ($3::int * interval '1 millisecond') AS "safe"
         FROM "SyncChange" WHERE "restaurantId" = $1 AND "seq" > $2 ORDER BY "seq" LIMIT $4`,
      device.restaurantId,
      after,
      CURSOR_SAFETY_MS,
      CHANGES_PAGE,
    );
    const { upserts, deletes } = await resolveChanges(db, rows, await this.tables());
    const lastSeq = rows.length > 0 ? Number(rows[rows.length - 1].seq) : after;
    const firstUnsafe = rows.find((row) => !row.safe);
    const safeSeq = firstUnsafe ? Math.max(after, Number(firstUnsafe.seq) - 1) : lastSeq;
    return { reset: false, upserts, deletes, lastSeq, safeSeq, hasMore: rows.length === CHANGES_PAGE };
  }

  /** ¿La retención ya borró cambios posteriores a `after`? (entonces la PC tiene que rehacer la copia) */
  private async cursorWasPurged(after: number): Promise<boolean> {
    if (after <= 0) return false;
    const [row] = await this.prisma.$queryRawUnsafe<{ min: bigint | null; last: bigint }[]>(
      `SELECT (SELECT min("seq") FROM "SyncChange") AS "min",
              (SELECT last_value FROM "SyncChange_seq_seq") AS "last"`,
    );
    if (row.min === null) return after < Number(row.last);
    return after < Number(row.min) - 1;
  }

  /**
   * Aplica un lote de cambios hechos en la PC durante el modo offline, en UNA transacción.
   * Solo la PC que tiene el control, solo tablas que viajan y solo filas de su restaurante: si una fila
   * existente es de otro restaurante, o una fila subida no queda dentro del restaurante, se rechaza todo.
   * Idempotente: reintentar el mismo lote da el mismo resultado.
   */
  async upload(device: SyncDevice, payload: UploadPayload): Promise<{ upserted: number; deleted: number }> {
    if (device.offlineDeviceId !== device.deviceId) {
      throw new ConflictException("Para subir cambios esta PC tiene que tener el modo offline activo.");
    }
    const tables = await this.tables();
    const tableNames = [...Object.keys(payload.upserts), ...Object.keys(payload.deletes)];
    for (const name of tableNames) await this.syncableTable(name);

    let upserted = 0;
    let deleted = 0;
    await this.prisma.$transaction(
      async (tx) => {
        const db = runner(tx);
        const upserts: Record<string, SyncRow[]> = {};
        for (const [table, rows] of Object.entries(payload.upserts)) {
          const ids = rows.map((row) => this.rowId(row));
          if ((await idsOutsideScope(db, table, device.restaurantId, ids)).length > 0) {
            throw new ForbiddenException(`La subida incluye filas de ${table} que no son de este restaurante.`);
          }
          upserts[table] = table === "Restaurant" ? await this.keepCloudOwnedFields(db, rows) : rows;
          upserted += rows.length;
        }
        const deletes: Record<string, string[]> = {};
        for (const [table, ids] of Object.entries(payload.deletes)) {
          const outside = await idsOutsideScope(db, table, device.restaurantId, ids);
          deletes[table] = ids.filter((id) => !outside.includes(id));
          deleted += deletes[table].length;
        }
        await applyChanges(db, tables, upserts, deletes);
        // Control final: todo lo subido tiene que haber quedado dentro de este restaurante.
        for (const [table, rows] of Object.entries(upserts)) {
          const outside = await idsOutsideScope(
            db,
            table,
            device.restaurantId,
            rows.map((row) => row.id),
          );
          if (outside.length > 0) {
            throw new ForbiddenException(`La subida dejaría filas de ${table} fuera de este restaurante.`);
          }
        }
      },
      { timeout: 120_000 },
    );
    return { upserted, deleted };
  }

  /** Cierra una subida completa: actualiza la fecha de última sincronización y deja registro. */
  async uploadComplete(device: SyncDevice, stats: { upserted: number; deleted: number }): Promise<{ at: string }> {
    const at = new Date();
    await this.prisma.restaurant.update({ where: { id: device.restaurantId }, data: { lastOfflineSyncAt: at } });
    await this.audit.record({
      restaurantId: device.restaurantId,
      action: AuditAction.OFFLINE_SYNC_UPLOADED,
      entityType: "Restaurant",
      entityId: device.restaurantId,
      metadata: { deviceId: device.deviceId, ...stats },
    });
    return { at: at.toISOString() };
  }

  private rowId(row: SyncRow): string {
    if (typeof row.id !== "string" || row.id.length === 0) throw new BadRequestException("Fila sin id");
    return row.id;
  }

  private async keepCloudOwnedFields(db: SqlRunner, rows: SyncRow[]): Promise<SyncRow[]> {
    const current = await db.query<{ row: string }>(
      `SELECT row_to_json(r)::text AS "row" FROM "Restaurant" r WHERE r."id" = ANY($1::text[])`,
      [rows.map((row) => row.id)],
    );
    const byId = new Map(current.map((entry) => JSON.parse(entry.row) as SyncRow).map((row) => [row.id, row]));
    return rows.map((row) => {
      const cloud = byId.get(row.id);
      if (!cloud) return row;
      const merged: SyncRow = { ...row };
      for (const field of CLOUD_OWNED_RESTAURANT_FIELDS) merged[field] = cloud[field];
      return merged;
    });
  }
}
