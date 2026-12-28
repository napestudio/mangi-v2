import { Body, Controller, Get, HttpCode, HttpStatus, Post, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { type OfflineStatus, UserRole } from "@mangiar/shared";
import { AllowWhileOffline } from "../../common/decorators/allow-while-offline.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { requireRestaurantId } from "../../common/require-restaurant-id";
import type { RequestUser } from "../../common/types/request-user.type";
import { OfflineLeaseDto } from "./dto/offline-lease.dto";
import { OfflineService } from "./offline.service";

/** Todo este controller sigue funcionando con el restaurante bloqueado (si no, nunca se podría liberar). */
@ApiTags("offline")
@ApiBearerAuth()
@AllowWhileOffline()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller("offline")
export class OfflineController {
  constructor(private readonly offlineService: OfflineService) {}

  @Get("status")
  status(@CurrentUser() user: RequestUser): Promise<OfflineStatus> {
    return this.offlineService.status(requireRestaurantId(user));
  }

  @Roles(UserRole.ADMIN)
  @Post("lease")
  @HttpCode(HttpStatus.OK)
  acquire(@CurrentUser() user: RequestUser, @Body() dto: OfflineLeaseDto): Promise<OfflineStatus> {
    return this.offlineService.acquire(requireRestaurantId(user), user.id, dto.deviceId);
  }

  @Roles(UserRole.ADMIN)
  @Post("release")
  @HttpCode(HttpStatus.OK)
  release(@CurrentUser() user: RequestUser, @Body() dto: OfflineLeaseDto): Promise<OfflineStatus> {
    return this.offlineService.release(requireRestaurantId(user), user.id, dto.deviceId);
  }

  @Roles(UserRole.ADMIN)
  @Post("force-release")
  @HttpCode(HttpStatus.OK)
  forceRelease(@CurrentUser() user: RequestUser): Promise<OfflineStatus> {
    return this.offlineService.forceRelease(requireRestaurantId(user), user.id);
  }
}
