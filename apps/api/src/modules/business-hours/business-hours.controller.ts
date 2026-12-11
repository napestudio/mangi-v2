import { Body, Controller, Get, Put, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { UserRole } from "@mangiar/shared";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { requireRestaurantId } from "../../common/require-restaurant-id";
import type { RequestUser } from "../../common/types/request-user.type";
import { BusinessHoursService } from "./business-hours.service";
import { UpsertBusinessHoursDto } from "./dto/upsert-business-hours.dto";

@ApiTags("business-hours")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("business-hours")
export class BusinessHoursController {
  constructor(private readonly businessHoursService: BusinessHoursService) {}

  @Get()
  findAll(@CurrentUser() user: RequestUser) {
    return this.businessHoursService.findAll(requireRestaurantId(user));
  }

  @Get("status")
  getStatus(@CurrentUser() user: RequestUser) {
    return this.businessHoursService.getStatus(requireRestaurantId(user));
  }

  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Put()
  upsert(@CurrentUser() user: RequestUser, @Body() dto: UpsertBusinessHoursDto) {
    return this.businessHoursService.upsert(requireRestaurantId(user), dto);
  }
}
