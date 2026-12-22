import { Module } from "@nestjs/common";
import { PassportModule } from "@nestjs/passport";
import { MenusController } from "./menus.controller";
import { MenusService } from "./menus.service";
import { PublicMenusController } from "./public-menus.controller";

@Module({
  imports: [PassportModule.register({})],
  controllers: [MenusController, PublicMenusController],
  providers: [MenusService],
})
export class MenusModule {}
