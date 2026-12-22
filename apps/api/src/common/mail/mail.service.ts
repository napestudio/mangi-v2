import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

export interface MailMessage {
  to: string;
  subject: string;
  html: string;
  /** Versión en texto plano; también es lo que se escribe en el log en desarrollo. */
  text: string;
}

const RESEND_ENDPOINT = "https://api.resend.com/emails";

/**
 * Envío de mails transaccionales vía la API HTTPS de Resend (no SMTP: los VPS como Linode o
 * DigitalOcean bloquean el SMTP saliente en cuentas nuevas).
 *
 * Sin `RESEND_API_KEY` y fuera de producción, el mail se escribe en el log en vez de enviarse —
 * así se pueden probar los links de invitación/reset en local. En producción la key es obligatoria
 * (lo valida `env.validation.ts`).
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly apiKey: string | null;
  private readonly from: string;

  constructor(configService: ConfigService) {
    this.apiKey = configService.get<string | null>("app.mail.resendApiKey", null);
    this.from = configService.getOrThrow<string>("app.mail.from");
  }

  async send(message: MailMessage): Promise<void> {
    if (!this.apiKey) {
      this.logger.log(
        `[mail no enviado — sin RESEND_API_KEY] Para: ${message.to} | ${message.subject}\n${message.text}`,
      );
      return;
    }

    const response = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: this.from,
        to: [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
      }),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`Resend rejected the email (${response.status}): ${detail}`);
    }
  }
}
