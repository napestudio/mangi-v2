import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { IsIn } from "class-validator";
import { Module, UserRole } from "@mangiar/shared";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
import { RequiresModule } from "../../common/decorators/requires-module.decorator";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { ModuleGuard } from "../../common/guards/module.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { requireRestaurantId } from "../../common/require-restaurant-id";
import type { RequestUser } from "../../common/types/request-user.type";
import { CreatePrinterDto } from "./dto/create-printer.dto";
import { UpdatePrinterDto } from "./dto/update-printer.dto";
import { PrintJobsService } from "./print-jobs.service";
import { PrintersService } from "./printers.service";

class UpdatePrinterHeartbeatDto {
  @IsIn(["ONLINE", "OFFLINE", "ERROR"])
  status!: "ONLINE" | "OFFLINE" | "ERROR";
}

@ApiTags("printers")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, ModuleGuard)
@RequiresModule(Module.PRINTING)
@Controller("printers")
export class PrintersController {
  constructor(
    private readonly printersService: PrintersService,
    private readonly printJobsService: PrintJobsService,
  ) {}

  @Get()
  findAll(@CurrentUser() user: RequestUser) {
    return this.printersService.findAll(requireRestaurantId(user));
  }

  @Get(":id")
  findOne(@CurrentUser() user: RequestUser, @Param("id") id: string) {
    return this.printersService.findOne(requireRestaurantId(user), id);
  }

  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Post()
  create(@CurrentUser() user: RequestUser, @Body() dto: CreatePrinterDto) {
    return this.printersService.create(requireRestaurantId(user), dto);
  }

  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Patch(":id")
  update(@CurrentUser() user: RequestUser, @Param("id") id: string, @Body() dto: UpdatePrinterDto) {
    return this.printersService.update(requireRestaurantId(user), id, dto);
  }

  @Patch(":id/status")
  updateHeartbeat(@CurrentUser() user: RequestUser, @Param("id") id: string, @Body() dto: UpdatePrinterHeartbeatDto) {
    return this.printersService.updateHeartbeat(requireRestaurantId(user), id, dto.status);
  }

  @Post(":id/test-print")
  testPrint(@CurrentUser() user: RequestUser, @Param("id") id: string) {
    return this.printJobsService.enqueueTestPrint(requireRestaurantId(user), id);
  }

  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Delete(":id")
  remove(@CurrentUser() user: RequestUser, @Param("id") id: string) {
    return this.printersService.remove(requireRestaurantId(user), id);
  }
}
