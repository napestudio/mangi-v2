/**
 * Punto de entrada del servidor local del modo offline: lo lanza la app de escritorio
 * (`apps/desktop/src/main/local-server.ts`) como proceso hijo, con `DEPLOYMENT_MODE=local`,
 * `DATABASE_URL` apuntando al Postgres embebido y `MIGRATIONS_DIR` con las migraciones.
 * Primero migra la base local y después arranca la misma API que corre en la nube.
 */
import path from "node:path";
import { bootstrap } from "../bootstrap";
import { ensureLocalDatabase, migrateLocalDatabase } from "./migrate-local";

async function start(): Promise<void> {
  const databaseUrl = process.env["DATABASE_URL"];
  if (!databaseUrl) throw new Error("Falta DATABASE_URL");
  const migrationsDir = process.env["MIGRATIONS_DIR"] ?? path.resolve(__dirname, "../../prisma/migrations");

  if (await ensureLocalDatabase(databaseUrl)) console.log("[local] Base de datos creada.");
  const result = await migrateLocalDatabase(databaseUrl, migrationsDir);
  console.log(
    `[local] Migraciones: ${result.applied.length} aplicadas ahora, ${result.alreadyApplied} ya estaban.` +
      (result.applied.length > 0 ? ` Nuevas: ${result.applied.join(", ")}` : ""),
  );

  await bootstrap();
}

start().catch((error: unknown) => {
  console.error("[local] No se pudo iniciar el servidor local:", error instanceof Error ? error.message : error);
  process.exit(1);
});
