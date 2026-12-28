import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";
import { OfflineModule } from "../offline/offline.module";
import { WebsocketsModule } from "../websockets/websockets.module";
import { SyncController, SyncDevicesController } from "./sync.controller";
import { SyncDataService } from "./sync-data.service";
import { SyncDeviceGuard } from "./sync-device.guard";
import { SyncDeviceService } from "./sync-device.service";
import { SyncNotifierService } from "./sync-notifier.service";
import { SyncRetentionService } from "./sync-retention.service";

/**
 * Copia local siempre al día del modo offline (fases 4 y 5 de `mangiar-offline`): registro de cambios
 * (triggers), avisos agrupados por WebSocket, token de la PC, copia completa, delta y subida.
 */
@Module({
  imports: [PassportModule.register({}), JwtModule.register({}), WebsocketsModule, OfflineModule],
  controllers: [SyncDevicesController, SyncController],
  providers: [SyncNotifierService, SyncRetentionService, SyncDeviceService, SyncDeviceGuard, SyncDataService],
  exports: [SyncNotifierService, SyncRetentionService, SyncDeviceService],
})
export class SyncModule {}
