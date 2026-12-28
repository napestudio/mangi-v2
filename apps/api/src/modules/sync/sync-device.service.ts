import { Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { AuditAction } from "@mangiar/shared";
import { AuditLogService } from "../../common/audit/audit-log.service";
import { PrismaService } from "../../prisma/prisma.service";

export interface DeviceTokenPayload {
  sub: string;
  rid: string;
  type: "device";
}

export interface SyncDevice {
  restaurantId: string;
  deviceId: string;
  /** PC que tiene el control en modo offline (o null si el restaurante está en la nube). */
  offlineDeviceId: string | null;
}

/**
 * Token de la PC que mantiene la copia local (fase 5 de `mangiar-offline`). Lo pide un ADMIN una vez
 * ("preparar esta PC para modo offline") y lo usa el proceso de sincronización sin que haga falta una
 * sesión abierta. Vale mientras `Restaurant.mirrorDeviceId` sea esta PC: registrar otra lo revoca.
 * Se firma con un secreto derivado del de acceso, así nunca sirve como token de usuario (ni al revés).
 */
@Injectable()
export class SyncDeviceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly audit: AuditLogService,
  ) {}

  private secret(): string {
    return `${this.configService.getOrThrow<string>("app.jwt.accessSecret")}:sync-device`;
  }

  async register(restaurantId: string, actorId: string, deviceId: string): Promise<{ deviceToken: string }> {
    await this.prisma.restaurant.update({
      where: { id: restaurantId },
      data: { mirrorDeviceId: deviceId, mirrorEnabledAt: new Date() },
    });
    await this.audit.record({
      restaurantId,
      actorId,
      action: AuditAction.OFFLINE_DEVICE_REGISTERED,
      entityType: "Restaurant",
      entityId: restaurantId,
      metadata: { deviceId },
    });
    const payload: DeviceTokenPayload = { sub: deviceId, rid: restaurantId, type: "device" };
    const deviceToken = await this.jwtService.signAsync(payload, { secret: this.secret(), expiresIn: "3650d" });
    return { deviceToken };
  }

  async unregister(restaurantId: string, actorId: string): Promise<void> {
    const restaurant = await this.prisma.restaurant.update({
      where: { id: restaurantId },
      data: { mirrorDeviceId: null, mirrorEnabledAt: null },
    });
    await this.audit.record({
      restaurantId,
      actorId,
      action: AuditAction.OFFLINE_DEVICE_UNREGISTERED,
      entityType: "Restaurant",
      entityId: restaurant.id,
    });
  }

  /** Valida el token y que la PC siga registrada. Lanza 401 si no. */
  async verify(token: string): Promise<SyncDevice> {
    let payload: DeviceTokenPayload;
    try {
      payload = await this.jwtService.verifyAsync<DeviceTokenPayload>(token, { secret: this.secret() });
    } catch {
      throw new UnauthorizedException("Token de dispositivo inválido");
    }
    if (payload.type !== "device") throw new UnauthorizedException("Token de dispositivo inválido");
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id: payload.rid },
      select: { mirrorDeviceId: true, offlineDeviceId: true },
    });
    if (!restaurant || restaurant.mirrorDeviceId !== payload.sub) {
      throw new UnauthorizedException("Esta PC ya no está registrada para la copia local del restaurante");
    }
    return { restaurantId: payload.rid, deviceId: payload.sub, offlineDeviceId: restaurant.offlineDeviceId };
  }
}
