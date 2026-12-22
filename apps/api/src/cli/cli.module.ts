import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import configuration from "../config/configuration";
import { validate } from "../config/env.validation";
import { CryptoModule } from "../common/crypto/crypto.module";
import { MailModule } from "../common/mail/mail.module";
import { RegistrationInvitesService } from "../modules/auth/registration-invites.service";
import { PrismaModule } from "../prisma/prisma.module";

/**
 * Módulo mínimo para los comandos de `src/cli/` — sin HTTP, Bull, WebSockets ni throttler.
 * Mismas variables de entorno (y misma validación) que la API.
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [configuration], validate }),
    PrismaModule,
    CryptoModule,
    MailModule,
  ],
  providers: [RegistrationInvitesService],
})
export class CliModule {}
