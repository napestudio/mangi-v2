import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { RESTAURANT_OFFLINE_ERROR_CODE } from "@mangiar/shared";
import type { Request } from "express";
import { type SyncDevice, SyncDeviceService } from "./sync-device.service";

export type RequestWithDevice = Request & { syncDevice?: SyncDevice };

/**
 * Autentica al proceso de sincronización de la PC con su token de dispositivo. Mientras el restaurante
 * está en modo offline, SOLO la PC que tiene el control puede bajar/subir (423 para cualquier otra).
 */
@Injectable()
export class SyncDeviceGuard implements CanActivate {
  constructor(private readonly devices: SyncDeviceService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithDevice>();
    const header = request.headers.authorization;
    if (!header?.startsWith("Bearer ")) throw new UnauthorizedException("Falta el token de dispositivo");
    const device = await this.devices.verify(header.slice("Bearer ".length));
    if (device.offlineDeviceId && device.offlineDeviceId !== device.deviceId) {
      throw new HttpException(
        { message: "El modo offline lo tiene otra PC del restaurante.", code: RESTAURANT_OFFLINE_ERROR_CODE },
        HttpStatus.LOCKED,
      );
    }
    request.syncDevice = device;
    return true;
  }
}
