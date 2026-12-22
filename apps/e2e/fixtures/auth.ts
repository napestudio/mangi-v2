import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { APIRequestContext, Page } from "@playwright/test";
import { Client } from "pg";

const DATABASE_URL = process.env["E2E_DATABASE_URL"] ?? "postgresql://postgres:postgres@localhost:5432/mangiar";

export interface TestAccount {
  usernameOrEmail: string;
  password: string;
  restaurantName: string;
}

/**
 * `POST /auth/register` exige una invitación. En producción se crean con el CLI de la API; acá se
 * inserta directo en Postgres (mismo formato: se guarda el SHA-256 del token, nunca el token).
 */
async function createRegistrationInvite(): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token, "utf8").digest("hex");
  const client = new Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    await client.query(
      `INSERT INTO "RegistrationInvite" ("id", "tokenHash", "expiresAt") VALUES ($1, $2, now() + interval '1 hour')`,
      [randomUUID(), tokenHash],
    );
  } finally {
    await client.end();
  }
  return token;
}

/**
 * Creates a fresh restaurant + admin user via the real register endpoint, so every
 * test run starts from a clean slate instead of depending on seeded dev data.
 */
export async function registerTestAccount(request: APIRequestContext, apiBaseURL: string): Promise<TestAccount> {
  const suffix = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const password = "Test1234!";
  const restaurantName = `E2E Restaurant ${suffix}`;
  const inviteToken = await createRegistrationInvite();

  const response = await request.post(`${apiBaseURL}/auth/register`, {
    data: {
      restaurantName,
      name: `e2e_${suffix}`,
      username: `e2e${suffix}`,
      email: `e2e_${suffix}@example.test`,
      password,
      inviteToken,
    },
  });

  if (!response.ok()) {
    throw new Error(`No se pudo registrar la cuenta de prueba: ${response.status()} ${await response.text()}`);
  }

  // El username final lleva el dominio del restaurant agregado server-side
  // ("<usuario>@<slug-restaurant>.com") — hay que leerlo de la respuesta real.
  const body = await response.json();
  const username: string = body.data.user.username;

  return { usernameOrEmail: username, password, restaurantName };
}

/**
 * Fills and submits the real login form. Works whether the page was just
 * navigated to /login (browser) or the app auto-redirected there on boot (Electron).
 */
export async function fillLoginForm(page: Page, account: TestAccount): Promise<void> {
  const usernameInput = page.locator("#usernameOrEmail");
  await usernameInput.waitFor({ state: "visible", timeout: 15_000 });
  await usernameInput.fill(account.usernameOrEmail);
  await page.locator("#password").fill(account.password);
  await page.getByRole("button", { name: /ingresar/i }).click();
  await page.waitForURL((url) => !url.pathname.includes("/login"), { timeout: 15_000 });
}
