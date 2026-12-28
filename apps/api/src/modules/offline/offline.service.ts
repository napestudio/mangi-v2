import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AuditAction, type OfflineStatus } from "@mangiar/shared";
import { AuditLogService } from "../../common/audit/audit-log.service";
import { PrismaService } from "../../prisma/prisma.service";

/**
 * Bloqueo ("lease") del modo offline en la nube — fase 3 de `mangiar-offline`. Solo existe en la nube:
 * es la marca de "este restaurante ahora lo maneja la PC D". Tomar y liberar son updates condicionales
 * atómicos (`updateMany` con condición sobre `offlineDeviceId`): si dos PCs lo intentan a la vez, gana
 * una sola. En la fase 5, tomar/liberar van a ir acompañados de la última bajada / la subida de cambios.
 */
@Injectable()
export class OfflineService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly configService: ConfigService,
  ) {}

  async status(restaurantId: string): Promise<OfflineStatus> {
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: { offlineDeviceId: true, offlineSince: true, lastOfflineSyncAt: true },
    });
    if (!restaurant) throw new NotFoundException("Restaurant not found");
    return {
      offline: Boolean(restaurant.offlineDeviceId),
      deviceId: restaurant.offlineDeviceId,
      since: restaurant.offlineSince?.toISOString() ?? null,
      lastSyncAt: restaurant.lastOfflineSyncAt?.toISOString() ?? null,
    };
  }

  /** La PC `deviceId` toma el control. Idempotente para la misma PC; 409 si lo tiene otra. */
  async acquire(restaurantId: string, actorId: string | null, deviceId: string): Promise<OfflineStatus> {
    this.assertCloud();
    const { count } = await this.prisma.restaurant.updateMany({
      where: { id: restaurantId, offlineDeviceId: null },
      data: { offlineDeviceId: deviceId, offlineSince: new Date(), offlineByUserId: actorId },
    });
    const current = await this.status(restaurantId);
    if (count === 0 && current.deviceId !== deviceId) {
      throw new ConflictException(
        "El modo offline ya está activo en otra PC del local. Hay que desactivarlo desde esa PC (o forzar el desbloqueo).",
      );
    }
    if (count === 1) {
      await this.audit.record({
        restaurantId,
        actorId,
        action: AuditAction.OFFLINE_MODE_ENABLED,
        entityType: "Restaurant",
        entityId: restaurantId,
        metadata: { deviceId },
      });
    }
    return current;
  }

  /** La PC que tiene el control lo devuelve a la nube. Idempotente si ya no está en modo offline. */
  async release(restaurantId: string, actorId: string | null, deviceId: string): Promise<OfflineStatus> {
    this.assertCloud();
    const { count } = await this.prisma.restaurant.updateMany({
      where: { id: restaurantId, offlineDeviceId: deviceId },
      data: { offlineDeviceId: null, offlineSince: null, offlineByUserId: null },
    });
    const current = await this.status(restaurantId);
    if (count === 0 && current.offline) {
      throw new ConflictException("El modo offline lo tiene otra PC: solo esa PC puede desactivarlo.");
    }
    if (count === 1) {
      await this.audit.record({
        restaurantId,
        actorId,
        action: AuditAction.OFFLINE_MODE_DISABLED,
        entityType: "Restaurant",
        entityId: restaurantId,
        metadata: { deviceId },
      });
    }
    return current;
  }

  /**
   * Desbloqueo forzado (PC perdida o rota). Lo que esa PC tenga sin sincronizar queda afuera de la
   * nube: por eso solo ADMIN, con confirmación en la interfaz, y queda en la auditoría.
   */
  async forceRelease(restaurantId: string, actorId: string): Promise<OfflineStatus> {
    this.assertCloud();
    const previous = await this.status(restaurantId);
    if (!previous.offline) return previous;
    await this.prisma.restaurant.update({
      where: { id: restaurantId },
      data: { offlineDeviceId: null, offlineSince: null, offlineByUserId: null },
    });
    await this.audit.record({
      restaurantId,
      actorId,
      action: AuditAction.OFFLINE_FORCE_RELEASED,
      entityType: "Restaurant",
      entityId: restaurantId,
      metadata: { previousDeviceId: previous.deviceId, offlineSince: previous.since, lastSyncAt: previous.lastSyncAt },
    });
    return this.status(restaurantId);
  }

  /** El bloqueo es un concepto de la nube; el servidor local no lo maneja. */
  private assertCloud(): void {
    if (this.configService.get<boolean>("app.isLocal", false)) {
      throw new BadRequestException(
        "El modo offline se activa y desactiva contra la nube, no contra el servidor local.",
      );
    }
  }
}
