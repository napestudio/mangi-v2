import { Controller, Get, Param } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { PublicMenu, PublicMenuList } from "@mangiar/shared";
import { MenusService } from "./menus.service";

const ONE_MINUTE_MS = 60_000;

/**
 * Endpoints SIN login que consume la web pública (`apps/web`, SSR) para mostrar la carta que abre
 * el QR. El throttle es por IP: `apps/web` reenvía la IP real del comensal en `X-Forwarded-For`
 * (con `trust proxy` = 1 en producción), si no todo el tráfico de la web contaría como una sola IP.
 */
@ApiTags("public")
@Throttle({ default: { limit: 120, ttl: ONE_MINUTE_MS } })
@Controller("public/restaurants/:restaurantSlug/menus")
export class PublicMenusController {
  constructor(private readonly menusService: MenusService) {}

  @Get()
  findAll(@Param("restaurantSlug") restaurantSlug: string): Promise<PublicMenuList> {
    return this.menusService.findPublicList(restaurantSlug);
  }

  @Get(":menuSlug")
  findOne(@Param("restaurantSlug") restaurantSlug: string, @Param("menuSlug") menuSlug: string): Promise<PublicMenu> {
    return this.menusService.findPublic(restaurantSlug, menuSlug);
  }
}
