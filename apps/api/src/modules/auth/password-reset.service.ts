import { BadRequestException, Inject, Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AuditAction } from "@mangiar/shared";
import * as bcrypt from "bcrypt";
import type Redis from "ioredis";
import { AuditLogService } from "../../common/audit/audit-log.service";
import { generateOpaqueToken, hashOpaqueToken } from "../../common/crypto/opaque-token";
import { passwordResetMail } from "../../common/mail/mail-templates";
import { MailService } from "../../common/mail/mail.service";
import { REDIS_CLIENT } from "../../common/redis/redis.module";
import { PrismaService } from "../../prisma/prisma.service";

const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;
/** Refresh tokens con `iat` anterior a este timestamp (segundos) quedan inválidos — ver `JwtRefreshStrategy`. */
export const sessionsValidAfterKey = (userId: string): string => `auth:valid-after:${userId}`;

@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly audit: AuditLogService,
    private readonly configService: ConfigService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  /**
   * Nunca revela si el email existe: el controller responde lo mismo en todos los casos, y un
   * fallo del proveedor de mail se loguea pero no se propaga.
   */
  async request(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email: email.trim() } });
    if (!user || !user.isActive || !user.restaurantId) return;

    const token = generateOpaqueToken();
    await this.prisma.$transaction([
      // Un pedido nuevo invalida los links anteriores que no se usaron.
      this.prisma.passwordResetToken.deleteMany({ where: { userId: user.id, usedAt: null } }),
      this.prisma.passwordResetToken.create({
        data: { userId: user.id, token: hashOpaqueToken(token), expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS) },
      }),
    ]);

    const appUrl = this.configService.getOrThrow<string>("app.appUrl");
    const link = `${appUrl}/reset-password?token=${encodeURIComponent(token)}`;
    try {
      await this.mail.send(passwordResetMail(user.email, user.name ?? user.username, link));
    } catch (error) {
      this.logger.error(
        `Password reset email failed for user ${user.id}`,
        error instanceof Error ? error.stack : undefined,
      );
    }

    await this.audit.record({
      restaurantId: user.restaurantId,
      actorId: user.id,
      action: AuditAction.PASSWORD_RESET_REQUESTED,
      entityType: "User",
      entityId: user.id,
    });
  }

  async reset(token: string, newPassword: string): Promise<void> {
    const now = new Date();
    const record = await this.prisma.passwordResetToken.findUnique({
      where: { token: hashOpaqueToken(token) },
      include: { user: true },
    });
    if (!record || record.usedAt || record.expiresAt <= now || !record.user.isActive) {
      throw new BadRequestException("El link para restablecer la contraseña no es válido o ya venció. Pedí uno nuevo.");
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    const { count } = await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.passwordResetToken.updateMany({
        where: { id: record.id, usedAt: null },
        data: { usedAt: now },
      });
      if (consumed.count === 1) {
        await tx.user.update({ where: { id: record.userId }, data: { password: passwordHash } });
      }
      return consumed;
    });
    if (count !== 1) {
      throw new BadRequestException("El link para restablecer la contraseña ya se usó. Pedí uno nuevo.");
    }

    // Cierra todas las sesiones abiertas: cualquier refresh token emitido antes de este segundo deja de servir.
    const refreshTtlSeconds = 60 * 60 * 24 * 31;
    await this.redis.set(
      sessionsValidAfterKey(record.userId),
      String(Math.floor(now.getTime() / 1000)),
      "EX",
      refreshTtlSeconds,
    );

    if (record.user.restaurantId) {
      await this.audit.record({
        restaurantId: record.user.restaurantId,
        actorId: record.userId,
        action: AuditAction.PASSWORD_RESET_COMPLETED,
        entityType: "User",
        entityId: record.userId,
      });
    }
  }
}
