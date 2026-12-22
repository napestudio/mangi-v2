/**
 * Crea una invitación de registro de un solo uso.
 *
 *   Local:      pnpm --filter api cli:create-invite -- --email dueño@restaurante.com
 *   Producción: docker compose exec api node dist/src/cli/create-invite.js --email dueño@restaurante.com
 *
 * Opciones: --email <email> (opcional; si está, se manda el link por mail y el registro exige ese email)
 *           --days <n>      (opcional; vencimiento, por defecto 7)
 */
import { parseArgs } from "node:util";
import { NestFactory } from "@nestjs/core";
import { RegistrationInvitesService } from "../modules/auth/registration-invites.service";
import { CliModule } from "./cli.module";

async function main(): Promise<void> {
  const { values } = parseArgs({
    // `pnpm cli:create-invite -- --email x` pasa el "--" literal; se descarta.
    args: process.argv.slice(2).filter((arg) => arg !== "--"),
    options: { email: { type: "string" }, days: { type: "string", default: "7" } },
  });
  const days = Number(values.days);
  if (!Number.isInteger(days) || days < 1 || days > 90) {
    throw new Error("--days tiene que ser un entero entre 1 y 90");
  }

  const app = await NestFactory.createApplicationContext(CliModule, { logger: ["error", "warn", "log"] });
  try {
    const { invite, link, emailed } = await app.get(RegistrationInvitesService).create({ email: values.email, days });
    console.log("\nInvitación creada");
    console.log(`  Link:   ${link}`);
    console.log(`  Email:  ${invite.email ?? "(cualquiera)"}${emailed ? " — enviado por mail" : ""}`);
    console.log(`  Vence:  ${invite.expiresAt.toISOString()}\n`);
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
