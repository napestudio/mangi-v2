import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";
import { SubscriptionsModule } from "../subscriptions/subscriptions.module";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { PasswordResetService } from "./password-reset.service";
import { RegistrationInvitesService } from "./registration-invites.service";
import { JwtAccessStrategy } from "./strategies/jwt-access.strategy";
import { JwtRefreshStrategy } from "./strategies/jwt-refresh.strategy";

@Module({
  imports: [PassportModule.register({}), JwtModule.register({}), SubscriptionsModule],
  controllers: [AuthController],
  providers: [AuthService, RegistrationInvitesService, PasswordResetService, JwtAccessStrategy, JwtRefreshStrategy],
  exports: [AuthService, RegistrationInvitesService],
})
export class AuthModule {}
