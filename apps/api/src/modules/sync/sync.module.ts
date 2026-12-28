import { Module } from "@nestjs/common";
import { WebsocketsModule } from "../websockets/websockets.module";
import { SyncNotifierService } from "./sync-notifier.service";
import { SyncRetentionService } from "./sync-retention.service";

/**
 * Registro de cambios del modo offline (fase 4 de `mangiar-offline`). Los cambios los escriben triggers
 * de Postgres (`SyncChange`); acá solo se avisa a la PC con la copia y se limpia lo viejo. La bajada
 * incremental (`GET /sync/changes`) llega en la fase 5.
 */
@Module({
  imports: [WebsocketsModule],
  providers: [SyncNotifierService, SyncRetentionService],
  exports: [SyncNotifierService, SyncRetentionService],
})
export class SyncModule {}
