import { randomUUID } from "node:crypto";
import { ConflictException, Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService, type JwtSignOptions } from "@nestjs/jwt";
import { Module, RESERVED_SLUGS } from "@mangiar/shared";
import type { AuthResponse } from "@mangiar/shared";
import * as bcrypt from "bcrypt";
import type Redis from "ioredis";
import { REDIS_CLIENT } from "../../common/redis/redis.module";
import { slugify } from "../../common/slugify";
import type {
  Module as PrismaModule,
  Restaurant as PrismaRestaurant,
  RestaurantType as PrismaRestaurantType,
  User as PrismaUser,
} from "../../../generated/prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { SubscriptionsService } from "../subscriptions/subscriptions.service";
import type { ValidatedRefreshToken } from "./strategies/jwt-refresh.strategy";
import type { RegisterDto } from "./dto/register.dto";
import { RegistrationInvitesService } from "./registration-invites.service";
import type { LoginDto } from "./dto/login.dto";
import type { AccessTokenPayload, RefreshTokenPayload } from "./types";

const REFRESH_TOKEN_FALLBACK_TTL_SECONDS = 60 * 60 * 24 * 30;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly subscriptionsService: SubscriptionsService,
    private readonly registrationInvites: RegistrationInvitesService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  async register(dto: RegisterDto): Promise<AuthResponse> {
    await this.registrationInvites.assertUsable(dto.inviteToken, dto.email);
    const slug = dto.slug ?? slugify(dto.restaurantName);

    const [existingSlug, existingEmail] = await Promise.all([
      this.prisma.restaurant.findUnique({ where: { slug } }),
      this.prisma.user.findUnique({ where: { email: dto.email } }),
    ]);
    // Un slug reservado chocaría con una ruta propia de la web pública (apps/web), ej. /carta.
    if (existingSlug || RESERVED_SLUGS.includes(slug)) throw new ConflictException("Restaurant slug already in use");
    if (existingEmail) throw new ConflictException("Email already in use");

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const trialEndsAt = new Date();
    trialEndsAt.setDate(trialEndsAt.getDate() + 14);

    const { user, restaurant } = await this.prisma.$transaction(async (tx) => {
      const restaurant = await tx.restaurant.create({
        data: {
          name: dto.restaurantName,
          slug,
          type: dto.restaurantType as unknown as PrismaRestaurantType | undefined,
        },
      });

      const username = `${dto.username}@${slug}.com`;
      const user = await tx.user.create({
        data: {
          name: dto.name,
          username,
          email: dto.email,
          password: passwordHash,
          role: "ADMIN",
          restaurantId: restaurant.id,
        },
      });

      // Dentro de la transacción: si otro registro ya usó la invitación, se deshace todo el alta.
      await this.registrationInvites.consume(tx, dto.inviteToken, dto.email, restaurant.id);

      // Todos los módulos arrancan en trial — el modelo de negocio es "probá todo primero,
      // después elegís qué te quedás" (pedido explícito del usuario), no un alta mínima en CORE.
      await tx.subscription.createMany({
        data: Object.values(Module).map((module) => ({
          restaurantId: restaurant.id,
          module: module as unknown as PrismaModule,
          status: "TRIAL" as const,
          trialEndsAt,
        })),
      });

      return { user, restaurant };
    });

    return this.buildAuthResponse(user, restaurant);
  }

  async login(dto: LoginDto): Promise<AuthResponse> {
    const user = await this.prisma.user.findFirst({
      where: { OR: [{ username: dto.usernameOrEmail }, { email: dto.usernameOrEmail }] },
      include: { restaurant: true },
    });
    if (!user || !user.password) {
      throw new UnauthorizedException("Invalid credentials");
    }

    const passwordValid = await bcrypt.compare(dto.password, user.password);
    if (!passwordValid) {
      throw new UnauthorizedException("Invalid credentials");
    }
    if (!user.isActive) {
      throw new UnauthorizedException("User is deactivated");
    }
    if (!user.restaurant) {
      throw new UnauthorizedException("User has no restaurant");
    }

    return this.buildAuthResponse(user, user.restaurant);
  }

  async refresh(refreshPayload: ValidatedRefreshToken): Promise<{ accessToken: string; refreshToken: string }> {
    await this.revokeRefreshToken(refreshPayload.jti, refreshPayload.exp);

    const user = await this.prisma.user.findUnique({ where: { id: refreshPayload.userId } });
    if (!user) {
      throw new UnauthorizedException("User not found");
    }
    if (!user.isActive) {
      throw new UnauthorizedException("User is deactivated");
    }

    const [accessToken, refreshToken] = await Promise.all([
      this.signAccessToken(user.id),
      this.signRefreshToken(user.id),
    ]);
    return { accessToken, refreshToken };
  }

  async logout(refreshPayload: ValidatedRefreshToken): Promise<void> {
    await this.revokeRefreshToken(refreshPayload.jti, refreshPayload.exp);
  }

  private async buildAuthResponse(user: PrismaUser, restaurant: PrismaRestaurant): Promise<AuthResponse> {
    const activeModules = await this.subscriptionsService.getActiveModules(restaurant.id);
    const [accessToken, refreshToken] = await Promise.all([
      this.signAccessToken(user.id),
      this.signRefreshToken(user.id),
    ]);

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        name: user.name,
        username: user.username,
        email: user.email,
        role: user.role as unknown as AuthResponse["user"]["role"],
        restaurantId: user.restaurantId,
      },
      restaurant: {
        id: restaurant.id,
        name: restaurant.name,
        slug: restaurant.slug,
        type: restaurant.type as unknown as AuthResponse["restaurant"]["type"],
      },
      activeModules,
    };
  }

  private async signAccessToken(userId: string): Promise<string> {
    const payload: AccessTokenPayload = { sub: userId, type: "access" };
    const expiresIn = this.configService.get<string>("app.jwt.accessExpires", "15m");
    return this.jwtService.signAsync(payload, {
      secret: this.configService.getOrThrow<string>("app.jwt.accessSecret"),
      expiresIn: expiresIn as unknown as NonNullable<JwtSignOptions["expiresIn"]>,
    });
  }

  private async signRefreshToken(userId: string): Promise<string> {
    const payload: RefreshTokenPayload = { sub: userId, jti: randomUUID(), type: "refresh" };
    const expiresIn = this.configService.get<string>("app.jwt.refreshExpires", "30d");
    return this.jwtService.signAsync(payload, {
      secret: this.configService.getOrThrow<string>("app.jwt.refreshSecret"),
      expiresIn: expiresIn as unknown as NonNullable<JwtSignOptions["expiresIn"]>,
    });
  }

  private async revokeRefreshToken(jti: string, exp?: number): Promise<void> {
    const ttlSeconds = exp ? Math.max(exp - Math.floor(Date.now() / 1000), 1) : REFRESH_TOKEN_FALLBACK_TTL_SECONDS;
    await this.redis.set(`revoked:refresh:${jti}`, "1", "EX", ttlSeconds);
  }
}
