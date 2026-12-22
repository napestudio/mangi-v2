import { createHash, randomBytes } from "node:crypto";

/**
 * Tokens opacos de un solo uso que viajan en un link (invitación de registro, reset de contraseña).
 * En la base se guarda solo `hashOpaqueToken(token)`: si alguien lee la tabla, no puede usar los links.
 */
export function generateOpaqueToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashOpaqueToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}
