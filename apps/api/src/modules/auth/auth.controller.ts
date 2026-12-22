import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { RegistrationInviteStatus } from "@mangiar/shared";
import type { Request } from "express";
import { AuthService } from "./auth.service";
import { ForgotPasswordDto } from "./dto/forgot-password.dto";
import { LoginDto } from "./dto/login.dto";
import { RegisterDto } from "./dto/register.dto";
import { RefreshDto } from "./dto/refresh.dto";
import { ResetPasswordDto } from "./dto/reset-password.dto";
import { JwtRefreshGuard } from "./guards/jwt-refresh.guard";
import { PasswordResetService } from "./password-reset.service";
import { RegistrationInvitesService } from "./registration-invites.service";
import type { ValidatedRefreshToken } from "./strategies/jwt-refresh.strategy";

const ONE_MINUTE_MS = 60_000;

/**
 * Límites por IP más estrictos que el global (100/min) en los endpoints que se pueden usar para
 * adivinar contraseñas o tokens. Login queda en 10/min (no 5) porque en un restaurante todo el
 * staff sale a internet por la misma IP y suele loguearse junto al arrancar el turno.
 */
@ApiTags("auth")
@Controller("auth")
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly registrationInvites: RegistrationInvitesService,
    private readonly passwordReset: PasswordResetService,
  ) {}

  @Throttle({ default: { limit: 5, ttl: ONE_MINUTE_MS } })
  @Post("register")
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Throttle({ default: { limit: 20, ttl: ONE_MINUTE_MS } })
  @Get("invites/:token")
  inspectInvite(@Param("token") token: string): Promise<RegistrationInviteStatus> {
    return this.registrationInvites.inspect(token);
  }

  @Throttle({ default: { limit: 10, ttl: ONE_MINUTE_MS } })
  @Post("login")
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Throttle({ default: { limit: 5, ttl: ONE_MINUTE_MS } })
  @Post("forgot-password")
  @HttpCode(HttpStatus.OK)
  async forgotPassword(@Body() dto: ForgotPasswordDto): Promise<{ ok: true }> {
    await this.passwordReset.request(dto.email);
    // Misma respuesta exista o no el email: no se puede usar para averiguar qué cuentas existen.
    return { ok: true };
  }

  @Throttle({ default: { limit: 5, ttl: ONE_MINUTE_MS } })
  @Post("reset-password")
  @HttpCode(HttpStatus.OK)
  async resetPassword(@Body() dto: ResetPasswordDto): Promise<{ ok: true }> {
    await this.passwordReset.reset(dto.token, dto.password);
    return { ok: true };
  }

  @UseGuards(JwtRefreshGuard)
  @Post("refresh")
  refresh(@Req() req: Request & { user: ValidatedRefreshToken }, @Body() _dto: RefreshDto) {
    return this.authService.refresh(req.user);
  }

  @UseGuards(JwtRefreshGuard)
  @Post("logout")
  @HttpCode(HttpStatus.NO_CONTENT)
  logout(@Req() req: Request & { user: ValidatedRefreshToken }, @Body() _dto: RefreshDto) {
    return this.authService.logout(req.user);
  }
}
