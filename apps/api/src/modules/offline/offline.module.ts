import { Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { PassportModule } from "@nestjs/passport";
import { OfflineLockInterceptor } from "./offline-lock.interceptor";
import { OfflineController } from "./offline.controller";
import { OfflineService } from "./offline.service";

@Module({
  imports: [PassportModule.register({})],
  controllers: [OfflineController],
  providers: [OfflineService, { provide: APP_INTERCEPTOR, useClass: OfflineLockInterceptor }],
  exports: [OfflineService],
})
export class OfflineModule {}
