/**
 * Núcleo de la sincronización del modo offline (fase 5 de `mangiar-offline`), compartido por la API de
 * la nube (vía Prisma) y el proceso de sincronización de la PC (`local/sync-worker.ts`, vía `pg`).
 *
 * Todo es SQL genérico, sin código por tabla:
 * - leer:   `row_to_json` (columnas tal cual, timestamps sin zona en UTC en las dos bases);
 * - escribir: `json_populate_recordset` + upsert por `id` (Postgres convierte tipos, enums, decimales y JSON);
 * - qué tablas y en qué orden: `sync_tables()`; qué filas son de un restaurante: `sync_scope_<Tabla>(rid)`.
 *   Las dos funciones las genera `scripts/generate-sync-triggers.mjs` (nunca se escriben a mano).
 */

/** Lo mínimo que necesita este módulo para hablar con Postgres (Prisma o `pg`). */
export interface SqlRunner {
  query<T>(sql: string, params?: unknown[]): Promise<T[]>;
}

export interface SyncTable {
  name: string;
  position: number;
  /** false = tiene trigger pero no viaja (ej. FiscalConfiguration, con secretos de AFIP). */
  syncable: boolean;
}

export type SyncRow = Record<string, unknown> & { id: string };

export interface ChangeEntry {
  seq: number;
  tableName: string;
  rowId: string;
  op: "I" | "U" | "D";
}

/**
 * Margen de seguridad del cursor. Un número de secuencia se asigna al escribir pero se ve recién al
 * commitear: una transacción lenta puede hacer visible el cambio 104 después de que la PC leyó el 105.
 * Por eso la PC avanza su cursor solo hasta cambios más viejos que esto y relee la ventana reciente
 * en cada bajada (aplicar dos veces es inofensivo: siempre se escribe el estado actual de la fila).
 */
export const CURSOR_SAFETY_MS = 60_000;

const SAFE_IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

function ident(name: string): string {
  if (!SAFE_IDENTIFIER.test(name)) throw new Error(`Nombre de tabla inválido: ${name}`);
  return `"${name}"`;
}

export async function listSyncTables(db: SqlRunner): Promise<SyncTable[]> {
  const rows = await db.query<{ position: number; tableName: string; syncable: boolean }>(
    `SELECT "position", "tableName", "syncable" FROM sync_tables() ORDER BY "position"`,
  );
  return rows.map((row) => ({ name: row.tableName, position: Number(row.position), syncable: row.syncable }));
}

function parseRows(rows: { row: string }[]): SyncRow[] {
  return rows.map((row) => JSON.parse(row.row) as SyncRow);
}

/** Una página de la copia completa de una tabla para un restaurante, ordenada por id. */
export async function readScopePage(
  db: SqlRunner,
  table: string,
  restaurantId: string,
  afterId: string | null,
  limit: number,
): Promise<SyncRow[]> {
  const rows = await db.query<{ row: string }>(
    `SELECT row_to_json(t)::text AS "row" FROM ${ident(table)} t
      WHERE t."id" IN (SELECT "id" FROM ${ident(`sync_scope_${table}`)}($1))
        AND ($2::text IS NULL OR t."id" > $2::text)
      ORDER BY t."id" LIMIT $3`,
    [restaurantId, afterId, limit],
  );
  return parseRows(rows);
}

export async function readRowsById(db: SqlRunner, table: string, ids: string[]): Promise<SyncRow[]> {
  if (ids.length === 0) return [];
  const rows = await db.query<{ row: string }>(
    `SELECT row_to_json(t)::text AS "row" FROM ${ident(table)} t WHERE t."id" = ANY($1::text[])`,
    [ids],
  );
  return parseRows(rows);
}

const columnCache = new Map<string, string[]>();

async function columnsOf(db: SqlRunner, table: string): Promise<string[]> {
  const cached = columnCache.get(table);
  if (cached) return cached;
  const rows = await db.query<{ column_name: string }>(
    `SELECT column_name FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = $1 ORDER BY ordinal_position`,
    [table],
  );
  const columns = rows.map((row) => row.column_name);
  columnCache.set(table, columns);
  return columns;
}

/** Alta o reemplazo por id de filas completas (estado actual), en una sola sentencia. */
export async function upsertRows(db: SqlRunner, table: string, rows: SyncRow[]): Promise<void> {
  if (rows.length === 0) return;
  const columns = (await columnsOf(db, table)).filter((column) => column !== "id");
  const updates = columns.map((column) => `${ident(column)} = EXCLUDED.${ident(column)}`).join(", ");
  await db.query(
    `INSERT INTO ${ident(table)} SELECT * FROM json_populate_recordset(NULL::${ident(table)}, $1::json)
     ON CONFLICT ("id") DO ${updates ? `UPDATE SET ${updates}` : "NOTHING"}`,
    [JSON.stringify(rows)],
  );
}

export async function deleteRows(db: SqlRunner, table: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await db.query(`DELETE FROM ${ident(table)} WHERE "id" = ANY($1::text[])`, [ids]);
}

/** Ids de la lista que NO pertenecen al restaurante (control de seguridad de la subida). */
export async function idsOutsideScope(
  db: SqlRunner,
  table: string,
  restaurantId: string,
  ids: string[],
): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await db.query<{ id: string }>(
    `SELECT u."id" FROM unnest($1::text[]) AS u("id")
      WHERE u."id" IN (SELECT "id" FROM ${ident(table)})
        AND u."id" NOT IN (SELECT "id" FROM ${ident(`sync_scope_${table}`)}($2))`,
    [ids, restaurantId],
  );
  return rows.map((row) => row.id);
}

/**
 * De una lista de cambios (puede repetir filas), el estado a aplicar: por tabla, las filas que existen
 * hoy (upsert) y los ids que ya no existen (borrar). Se mira el estado actual, no la operación: así
 * aplicar dos veces o fuera de orden da siempre el mismo resultado.
 */
export async function resolveChanges(
  db: SqlRunner,
  changes: Pick<ChangeEntry, "tableName" | "rowId">[],
  tables: SyncTable[],
): Promise<{ upserts: Record<string, SyncRow[]>; deletes: Record<string, string[]> }> {
  const syncable = new Set(tables.filter((table) => table.syncable).map((table) => table.name));
  const idsByTable = new Map<string, Set<string>>();
  for (const change of changes) {
    if (!syncable.has(change.tableName)) continue;
    const ids = idsByTable.get(change.tableName) ?? new Set<string>();
    ids.add(change.rowId);
    idsByTable.set(change.tableName, ids);
  }
  const upserts: Record<string, SyncRow[]> = {};
  const deletes: Record<string, string[]> = {};
  for (const [table, idSet] of idsByTable) {
    const ids = [...idSet];
    const rows = await readRowsById(db, table, ids);
    const found = new Set(rows.map((row) => row.id));
    if (rows.length > 0) upserts[table] = rows;
    const gone = ids.filter((id) => !found.has(id));
    if (gone.length > 0) deletes[table] = gone;
  }
  return { upserts, deletes };
}

/** Aplica upserts (padres primero) y borrados (hijos primero) en el orden de `sync_tables()`. */
export async function applyChanges(
  db: SqlRunner,
  tables: SyncTable[],
  upserts: Record<string, SyncRow[]>,
  deletes: Record<string, string[]>,
): Promise<void> {
  const ordered = tables.filter((table) => table.syncable);
  for (const table of ordered) {
    const rows = upserts[table.name];
    if (rows?.length) await upsertRows(db, table.name, rows);
  }
  for (const table of [...ordered].reverse()) {
    const ids = deletes[table.name];
    if (ids?.length) await deleteRows(db, table.name, ids);
  }
}
