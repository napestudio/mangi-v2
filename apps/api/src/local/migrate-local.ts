import { createHash, randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";

/**
 * Ejecutor de migraciones del servidor local (modo offline). El CLI de Prisma y su motor de
 * migraciones son demasiado pesados para el instalador, así que esto aplica en orden los
 * `prisma/migrations/<timestamp>_<nombre>/migration.sql` y los registra en `_prisma_migrations`
 * con el MISMO formato que Prisma (checksum = SHA-256 del archivo): la base local queda
 * indistinguible de una migrada con `prisma migrate deploy`.
 *
 * Igual que Prisma, cada migración corre como un script entero sin transacción explícita
 * (hay migraciones con `ALTER TYPE ... ADD VALUE`). Si una falla, queda registrada sin
 * `finished_at` y se corta el arranque: la API no levanta sobre una base a medio migrar.
 */
export interface MigrationResult {
  applied: string[];
  alreadyApplied: number;
}

const CREATE_TABLE = `
CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
  "id" VARCHAR(36) PRIMARY KEY NOT NULL,
  "checksum" VARCHAR(64) NOT NULL,
  "finished_at" TIMESTAMPTZ,
  "migration_name" VARCHAR(255) NOT NULL,
  "logs" TEXT,
  "rolled_back_at" TIMESTAMPTZ,
  "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "applied_steps_count" INTEGER NOT NULL DEFAULT 0
)`;

/**
 * Crea la base de la URL si todavía no existe (primer arranque en la PC). Se conecta a la base de
 * mantenimiento `postgres` del mismo servidor, que initdb crea siempre.
 */
export async function ensureLocalDatabase(databaseUrl: string): Promise<boolean> {
  const target = new URL(databaseUrl);
  const name = decodeURIComponent(target.pathname.replace(/^\//, ""));
  if (!/^[a-z0-9_]+$/.test(name)) throw new Error(`Nombre de base inválido: ${name}`);
  const maintenance = new URL(databaseUrl);
  maintenance.pathname = "/postgres";
  const client = new Client({ connectionString: maintenance.toString() });
  await client.connect();
  try {
    const { rowCount } = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
    if (rowCount) return false;
    await client.query(`CREATE DATABASE "${name}"`);
    return true;
  } finally {
    await client.end();
  }
}

export async function migrateLocalDatabase(databaseUrl: string, migrationsDir: string): Promise<MigrationResult> {
  if (!existsSync(migrationsDir)) {
    throw new Error(`No se encontró la carpeta de migraciones: ${migrationsDir}`);
  }
  const names = readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(path.join(migrationsDir, entry.name, "migration.sql")))
    .map((entry) => entry.name)
    .sort();

  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query(CREATE_TABLE);
    const { rows } = await client.query<{ migration_name: string; finished_at: Date | null }>(
      `SELECT migration_name, finished_at FROM "_prisma_migrations" WHERE rolled_back_at IS NULL`,
    );
    const failed = rows.find((row) => row.finished_at === null);
    if (failed) {
      throw new Error(
        `La migración ${failed.migration_name} quedó a medias en un arranque anterior. Hay que restaurar el backup de la base local.`,
      );
    }
    const done = new Set(rows.map((row) => row.migration_name));

    const applied: string[] = [];
    for (const name of names) {
      if (done.has(name)) continue;
      const sql = readFileSync(path.join(migrationsDir, name, "migration.sql"));
      const id = randomUUID();
      await client.query(
        `INSERT INTO "_prisma_migrations" (id, checksum, migration_name, started_at) VALUES ($1, $2, $3, now())`,
        [id, createHash("sha256").update(sql).digest("hex"), name],
      );
      try {
        await client.query(sql.toString("utf8"));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await client.query(`UPDATE "_prisma_migrations" SET logs = $2 WHERE id = $1`, [id, message]);
        throw new Error(`Falló la migración ${name}: ${message}`);
      }
      await client.query(`UPDATE "_prisma_migrations" SET finished_at = now(), applied_steps_count = 1 WHERE id = $1`, [
        id,
      ]);
      applied.push(name);
    }
    return { applied, alreadyApplied: done.size };
  } finally {
    await client.end();
  }
}
