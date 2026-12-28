import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Client } from "pg";
import { EventsGateway } from "../websockets/events.gateway";

/** Canal que usa el trigger de `SyncChange` (ver scripts/generate-sync-triggers.mjs). */
const NOTIFY_CHANNEL = "mangiar_sync";
/** Los avisos se juntan por restaurante y salen como mucho una vez por intervalo, aunque haya cien escrituras. */
const FLUSH_INTERVAL_MS = 15_000;
const RECONNECT_DELAY_MS = 5_000;

/**
 * Modo offline (fase 4 de `mangiar-offline`): en la NUBE escucha `LISTEN mangiar_sync` (el trigger de
 * `SyncChange` hace `pg_notify` con el restaurantId) y, agrupando cada 15 s, avisa por WebSocket
 * (`sync:changes`) a la PC que mantiene la copia de ese restaurante. Sin movimiento no hay ningún costo:
 * no consulta la base, solo espera avisos. En el servidor local no corre.
 */
@Injectable()
export class SyncNotifierService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SyncNotifierService.name);
  private readonly pending = new Set<string>();
  private client: Client | null = null;
  private flushTimer: NodeJS.Timeout | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private stopped = false;

  constructor(
    private readonly configService: ConfigService,
    private readonly gateway: EventsGateway,
  ) {}

  onModuleInit(): void {
    if (this.configService.get<boolean>("app.isLocal", false)) return;
    void this.connect();
    this.flushTimer = setInterval(() => this.flush(), FLUSH_INTERVAL_MS);
    this.flushTimer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    if (this.flushTimer) clearInterval(this.flushTimer);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    await this.client?.end().catch(() => undefined);
  }

  /** Para pruebas y para la fase 5: cuántos restaurantes tienen avisos esperando salir. */
  get pendingCount(): number {
    return this.pending.size;
  }

  private async connect(): Promise<void> {
    // Conexión dedicada (LISTEN necesita una conexión fija; el pool de Prisma no sirve para esto).
    const client = new Client({ connectionString: this.configService.getOrThrow<string>("DATABASE_URL") });
    client.on("notification", (message) => {
      if (message.channel === NOTIFY_CHANNEL && message.payload) this.pending.add(message.payload);
    });
    client.on("error", (error) => {
      this.logger.warn(`Se cortó la escucha de cambios: ${error.message}`);
      this.scheduleReconnect(client);
    });
    try {
      await client.connect();
      await client.query(`LISTEN ${NOTIFY_CHANNEL}`);
      this.client = client;
    } catch (error) {
      this.logger.warn(`No se pudo escuchar cambios: ${error instanceof Error ? error.message : String(error)}`);
      this.scheduleReconnect(client);
    }
  }

  private scheduleReconnect(client: Client): void {
    if (this.client === client) this.client = null;
    void client.end().catch(() => undefined);
    if (this.stopped || this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect();
    }, RECONNECT_DELAY_MS);
    this.reconnectTimer.unref();
  }

  private flush(): void {
    if (this.pending.size === 0) return;
    for (const restaurantId of this.pending) this.gateway.emitSyncChanges(restaurantId);
    this.pending.clear();
  }
}
