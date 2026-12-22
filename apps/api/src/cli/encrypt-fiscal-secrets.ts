/**
 * Cifra las credenciales AFIP que hayan quedado en claro (filas creadas antes de `SecretBoxService`).
 * Idempotente: lo que ya empieza con `v1:` se saltea. Los tokens WSAA en claro se descartan
 * (la próxima factura pide uno nuevo).
 *
 *   Local:      pnpm --filter api cli:encrypt-fiscal-secrets
 *   Producción: docker compose exec api node dist/src/cli/encrypt-fiscal-secrets.js
 */
import { NestFactory } from "@nestjs/core";
import { SecretBoxService } from "../common/crypto/secret-box.service";
import { PrismaService } from "../prisma/prisma.service";
import { CliModule } from "./cli.module";

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(CliModule, { logger: ["error", "warn"] });
  try {
    const prisma = app.get(PrismaService);
    const secretBox = app.get(SecretBoxService);
    const configs = await prisma.fiscalConfiguration.findMany();

    let updated = 0;
    for (const config of configs) {
      const needsCert = !secretBox.isEncrypted(config.certificate);
      const needsKey = !secretBox.isEncrypted(config.privateKey);
      const plaintextWsaa =
        (config.wsaaToken !== null && !secretBox.isEncrypted(config.wsaaToken)) ||
        (config.wsaaSign !== null && !secretBox.isEncrypted(config.wsaaSign));
      if (!needsCert && !needsKey && !plaintextWsaa) continue;

      await prisma.fiscalConfiguration.update({
        where: { id: config.id },
        data: {
          ...(needsCert ? { certificate: secretBox.encrypt(config.certificate) } : {}),
          ...(needsKey ? { privateKey: secretBox.encrypt(config.privateKey) } : {}),
          ...(plaintextWsaa ? { wsaaToken: null, wsaaSign: null, wsaaTokenExpiry: null } : {}),
        },
      });
      updated += 1;
    }
    console.log(`Configuraciones fiscales revisadas: ${configs.length}. Cifradas ahora: ${updated}.`);
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
