import { ForbiddenException, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { RegistrationInviteStatus } from "@mangiar/shared";
import type { Prisma, RegistrationInvite } from "../../../generated/prisma/client";
import { generateOpaqueToken, hashOpaqueToken } from "../../common/crypto/opaque-token";
import { registrationInviteMail } from "../../common/mail/mail-templates";
import { MailService } from "../../common/mail/mail.service";
import { PrismaService } from "../../prisma/prisma.service";

export interface CreatedInvite {
  invite: RegistrationInvite;
  link: string;
  emailed: boolean;
}

const INVALID_INVITE_MESSAGE = "La invitación no es válida, ya se usó o está vencida. Pedí una nueva.";

/**
 * Invitaciones de un solo uso para registrar un restaurante. `POST /auth/register` exige una válida —
 * sin invitación no hay alta. Se generan con `dist/src/cli/create-invite.js` (no hay panel admin todavía).
 */
@Injectable()
export class RegistrationInvitesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly configService: ConfigService,
  ) {}

  async create(options: { email?: string; days: number }): Promise<CreatedInvite> {
    const token = generateOpaqueToken();
    const expiresAt = new Date(Date.now() + options.days * 24 * 60 * 60 * 1000);
    const email = options.email?.trim().toLowerCase() || null;

    const invite = await this.prisma.registrationInvite.create({
      data: { tokenHash: hashOpaqueToken(token), email, expiresAt },
    });

    const appUrl = this.configService.getOrThrow<string>("app.appUrl");
    const link = `${appUrl}/register?token=${encodeURIComponent(token)}`;

    if (email) {
      await this.mail.send(registrationInviteMail(email, link, expiresAt));
    }
    return { invite, link, emailed: !!email };
  }

  /** Para que `/register` sepa, antes de mostrar el formulario, si el link sirve y qué email precargar. */
  async inspect(token: string): Promise<RegistrationInviteStatus> {
    const invite = await this.prisma.registrationInvite.findUnique({ where: { tokenHash: hashOpaqueToken(token) } });
    if (!invite || invite.usedAt || invite.expiresAt <= new Date()) {
      return { valid: false, email: null };
    }
    return { valid: true, email: invite.email };
  }

  /** Chequeo previo (fuera de la transacción) para devolver un error claro antes de crear nada. */
  async assertUsable(token: string, email: string): Promise<void> {
    const status = await this.inspect(token);
    if (!status.valid) throw new ForbiddenException(INVALID_INVITE_MESSAGE);
    if (status.email && status.email !== email.trim().toLowerCase()) {
      throw new ForbiddenException("Esta invitación es para otro email. Registrate con el email al que te llegó.");
    }
  }

  /**
   * Marca la invitación como usada DENTRO de la transacción del registro. Es un update condicional
   * (`usedAt: null` + no vencida + email que coincide): si dos registros usan el mismo link a la vez,
   * solo uno actualiza la fila y el otro hace rollback de su transacción completa.
   */
  async consume(tx: Prisma.TransactionClient, token: string, email: string, restaurantId: string): Promise<void> {
    const now = new Date();
    const { count } = await tx.registrationInvite.updateMany({
      where: {
        tokenHash: hashOpaqueToken(token),
        usedAt: null,
        expiresAt: { gt: now },
        OR: [{ email: null }, { email: email.trim().toLowerCase() }],
      },
      data: { usedAt: now, restaurantId },
    });
    if (count !== 1) throw new ForbiddenException(INVALID_INVITE_MESSAGE);
  }
}
