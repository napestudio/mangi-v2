import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

const VERSION_PREFIX = "v1:";
const IV_BYTES = 12;

/**
 * Cifrado simétrico en reposo (AES-256-GCM) para secretos que se guardan en Postgres —
 * hoy, las credenciales AFIP de `FiscalConfiguration`. Formato: `v1:<iv>:<tag>:<ciphertext>` (base64).
 *
 * La clave es `FISCAL_ENCRYPTION_KEY` (32 bytes base64). Si se pierde, lo cifrado es irrecuperable:
 * cada restaurante tiene que volver a cargar su certificado.
 */
@Injectable()
export class SecretBoxService {
  private readonly key: Buffer;

  constructor(configService: ConfigService) {
    this.key = Buffer.from(configService.getOrThrow<string>("app.fiscalEncryptionKey"), "base64");
    if (this.key.length !== 32) {
      throw new Error("FISCAL_ENCRYPTION_KEY must be 32 bytes encoded in base64");
    }
  }

  isEncrypted(value: string): boolean {
    return value.startsWith(VERSION_PREFIX);
  }

  encrypt(plaintext: string): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv("aes-256-gcm", this.key, iv);
    const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${VERSION_PREFIX}${iv.toString("base64")}:${tag.toString("base64")}:${ciphertext.toString("base64")}`;
  }

  decrypt(value: string): string {
    if (!this.isEncrypted(value)) {
      throw new Error("Value is not encrypted with SecretBoxService (missing v1: prefix)");
    }
    const [ivB64, tagB64, ciphertextB64] = value.slice(VERSION_PREFIX.length).split(":");
    if (!ivB64 || !tagB64 || ciphertextB64 === undefined) {
      throw new Error("Malformed encrypted value");
    }
    const decipher = createDecipheriv("aes-256-gcm", this.key, Buffer.from(ivB64, "base64"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(ciphertextB64, "base64")), decipher.final()]).toString("utf8");
  }

  encryptNullable(value: string | null | undefined): string | null | undefined {
    return value == null ? value : this.encrypt(value);
  }

  decryptNullable(value: string | null): string | null {
    return value === null ? null : this.decrypt(value);
  }
}
