import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../../prisma/prisma.service";

const RUN_EVERY_MS = 60 * 60 * 1000;
const FIRST_RUN_AFTER_MS = 60 * 1000;
const BATCH_SIZE = 5_000;
/**
 * Nube: 7 días. Una PC que estuvo más tiempo sin bajar cambios vuelve a bajar la copia completa.
 * Local: 30 días, porque de ahí sale lo que se sube a la nube al volver (fase 5).
 */
const RETENTION_DAYS = { cloud: 7, local: 30 } as const;

/** Borra en lotes chicos el registro de cambios viejo (`SyncChange`), sin bloquear la base. */
@Injectable()
export class SyncRetentionService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SyncRetentionService.name);
  private timers: NodeJS.Timeout[] = [];

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  onModuleInit(): void {
    const first = setTimeout(() => void this.purge(), FIRST_RUN_AFTER_MS);
    const every = setInterval(() => void this.purge(), RUN_EVERY_MS);
    first.unref();
    every.unref();
    this.timers = [first, every];
  }

  onModuleDestroy(): void {
    for (const timer of this.timers) clearTimeout(timer);
  }

  /** Marca de offline de la PC (seq local desde el que hay cambios sin subir), o null si no está offline. */
  private async localOfflineMarker(): Promise<number | null> {
    const [exists] = await this.prisma.$queryRaw<{ table: string | null }[]>`
      SELECT to_regclass('"_mangiar_sync_state"')::text AS "table"`;
    if (!exists?.table) return null;
    const [row] = await this.prisma.$queryRaw<{ marker: string | null }[]>`
      SELECT "value"->>'offlineMarker' AS "marker" FROM "_mangiar_sync_state" WHERE "key" = 'state'`;
    return row?.marker ? Number(row.marker) : null;
  }

  async purge(now = new Date()): Promise<number> {
    const days = this.configService.get<boolean>("app.isLocal", false) ? RETENTION_DAYS.local : RETENTION_DAYS.cloud;
    const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    let total = 0;
    try {
      // En la PC, nunca borrar cambios todavía no subidos: lo posterior a la marca de offline del
      // proceso de sincronización (`_mangiar_sync_state`, ver local/sync-worker.ts) se conserva siempre.
      const keepAfter = this.configService.get<boolean>("app.isLocal", false) ? await this.localOfflineMarker() : null;
      const maxSeq = keepAfter ?? Number.MAX_SAFE_INTEGER;
      for (;;) {
        const deleted = await this.prisma.$executeRaw`
          DELETE FROM "SyncChange" WHERE "seq" IN (
            SELECT "seq" FROM "SyncChange" WHERE "changedAt" < ${cutoff} AND "seq" <= ${maxSeq}
            ORDER BY "seq" LIMIT ${BATCH_SIZE}
          )`;
        total += deleted;
        if (deleted < BATCH_SIZE) break;
      }
    } catch (error) {
      this.logger.warn(
        `No se pudo limpiar el registro de cambios: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    if (total > 0) this.logger.log(`Registro de cambios: ${total} filas de más de ${days} días borradas.`);
    return total;
  }
}
