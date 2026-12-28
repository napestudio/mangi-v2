import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { type OfflineStatus, UserRole } from "@mangiar/shared";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { requireRestaurantId } from "../../common/require-restaurant-id";
import type { RequestUser } from "../../common/types/request-user.type";
import type { SyncRow } from "../../sync-core/sync-sql";
import { OfflineService } from "../offline/offline.service";
import {
  ChangesQueryDto,
  RegisterSyncDeviceDto,
  SnapshotPageQueryDto,
  UploadBatchDto,
  UploadCompleteDto,
} from "./dto/sync.dto";
import { SyncDataService } from "./sync-data.service";
import { type RequestWithDevice, SyncDeviceGuard } from "./sync-device.guard";
import { type SyncDevice, SyncDeviceService } from "./sync-device.service";

/** El ADMIN prepara (o deja de preparar) esta PC para el modo offline. */
@ApiTags("sync")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller("sync/devices")
export class SyncDevicesController {
  constructor(private readonly devices: SyncDeviceService) {}

  @Post()
  register(@CurrentUser() user: RequestUser, @Body() dto: RegisterSyncDeviceDto): Promise<{ deviceToken: string }> {
    return this.devices.register(requireRestaurantId(user), user.id, dto.deviceId);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  unregister(@CurrentUser() user: RequestUser): Promise<void> {
    return this.devices.unregister(requireRestaurantId(user), user.id);
  }
}

function deviceOf(request: RequestWithDevice): SyncDevice {
  if (!request.syncDevice) throw new BadRequestException("Falta el dispositivo");
  return request.syncDevice;
}

function asRecordOf<T>(
  value: Record<string, unknown>,
  check: (item: unknown) => item is T,
  label: string,
): Record<string, T[]> {
  const result: Record<string, T[]> = {};
  for (const [table, items] of Object.entries(value)) {
    if (!Array.isArray(items) || !items.every(check)) throw new BadRequestException(`${label} inválido para ${table}`);
    result[table] = items;
  }
  return result;
}

const isRow = (item: unknown): item is SyncRow =>
  typeof item === "object" && item !== null && typeof (item as { id?: unknown }).id === "string";
const isId = (item: unknown): item is string => typeof item === "string" && item.length > 0;

/**
 * Endpoints del proceso de sincronización de la PC (token de dispositivo, no de usuario). No pasan por
 * el bloqueo 423 de usuarios: el `SyncDeviceGuard` ya deja pasar solo a la PC que tiene el control.
 */
@ApiTags("sync")
@UseGuards(SyncDeviceGuard)
@Throttle({ default: { limit: 600, ttl: 60_000 } })
@Controller("sync")
export class SyncController {
  constructor(
    private readonly data: SyncDataService,
    private readonly offline: OfflineService,
  ) {}

  @Get("snapshot")
  snapshotStart(@Req() request: RequestWithDevice) {
    return this.data.snapshotStart(deviceOf(request));
  }

  @Get("snapshot/:table")
  snapshotPage(@Req() request: RequestWithDevice, @Param("table") table: string, @Query() query: SnapshotPageQueryDto) {
    return this.data.snapshotPage(deviceOf(request), table, query.after ?? null, query.limit ?? 1000);
  }

  @Get("changes")
  changes(@Req() request: RequestWithDevice, @Query() query: ChangesQueryDto) {
    return this.data.changes(deviceOf(request), query.after);
  }

  /** La PC toma el control (pasar a offline). Después baja el último delta. */
  @Post("lease")
  @HttpCode(HttpStatus.OK)
  lease(@Req() request: RequestWithDevice): Promise<OfflineStatus> {
    const device = deviceOf(request);
    return this.offline.acquire(device.restaurantId, null, device.deviceId);
  }

  /** La PC devuelve el control a la nube (después de subir todo). */
  @Post("release")
  @HttpCode(HttpStatus.OK)
  release(@Req() request: RequestWithDevice): Promise<OfflineStatus> {
    const device = deviceOf(request);
    return this.offline.release(device.restaurantId, null, device.deviceId);
  }

  @Post("upload")
  @HttpCode(HttpStatus.OK)
  upload(@Req() request: RequestWithDevice, @Body() body: UploadBatchDto) {
    return this.data.upload(deviceOf(request), {
      upserts: asRecordOf(body.upserts, isRow, "upserts"),
      deletes: asRecordOf(body.deletes, isId, "deletes"),
    });
  }

  @Post("upload/complete")
  @HttpCode(HttpStatus.OK)
  uploadComplete(@Req() request: RequestWithDevice, @Body() body: UploadCompleteDto) {
    return this.data.uploadComplete(deviceOf(request), body);
  }
}
