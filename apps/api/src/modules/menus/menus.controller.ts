import { Body, Controller, Delete, Get, Param, Post, Put, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { UserRole, type MenuDetail, type MenuListItem } from "@mangiar/shared";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { requireRestaurantId } from "../../common/require-restaurant-id";
import type { RequestUser } from "../../common/types/request-user.type";
import { CreateMenuDto } from "./dto/create-menu.dto";
import { SaveMenuDto } from "./dto/save-menu.dto";
import { MenusService } from "./menus.service";

/** Cartas (QR). CORE: sin ModuleGuard. Lectura para cualquier rol (los camareros ven las cartas y
 * su QR), mutaciones solo ADMIN/MANAGER. */
@ApiTags("menus")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("menus")
export class MenusController {
  constructor(private readonly menusService: MenusService) {}

  @Get()
  findAll(@CurrentUser() user: RequestUser): Promise<MenuListItem[]> {
    return this.menusService.findAll(requireRestaurantId(user));
  }

  @Get(":id")
  findOne(@CurrentUser() user: RequestUser, @Param("id") id: string): Promise<MenuDetail> {
    return this.menusService.findOne(requireRestaurantId(user), id);
  }

  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Post()
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateMenuDto): Promise<MenuDetail> {
    return this.menusService.create(requireRestaurantId(user), user.id, dto);
  }

  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Put(":id")
  save(@CurrentUser() user: RequestUser, @Param("id") id: string, @Body() dto: SaveMenuDto): Promise<MenuDetail> {
    return this.menusService.save(requireRestaurantId(user), user.id, id, dto);
  }

  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Delete(":id")
  remove(@CurrentUser() user: RequestUser, @Param("id") id: string): Promise<void> {
    return this.menusService.remove(requireRestaurantId(user), user.id, id);
  }
}
