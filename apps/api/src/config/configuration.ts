export interface AppConfig {
  nodeEnv: string;
  isProduction: boolean;
  port: number;
  /** Orígenes permitidos (web + Electron `app://mangiar`), compartidos por HTTP y WebSockets. */
  corsOrigins: string[];
  /** URL pública de `apps/app` — base de los links que van en los mails (invitación, reset). */
  appUrl: string;
  /** URL pública de `apps/web` (dominio raíz) — base de los links/QR de las cartas. */
  publicWebUrl: string;
  redisUrl: string;
  jwt: {
    accessSecret: string;
    refreshSecret: string;
    accessExpires: string;
    refreshExpires: string;
  };
  mail: {
    resendApiKey: string | null;
    from: string;
  };
  fiscalEncryptionKey: string;
}

export function parseCorsOrigins(raw: string | undefined): string[] {
  return (raw ?? "http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

export default (): { app: AppConfig } => {
  const nodeEnv = process.env["NODE_ENV"] ?? "development";
  return {
    app: {
      nodeEnv,
      isProduction: nodeEnv === "production",
      port: parseInt(process.env["PORT"] ?? "3000", 10),
      corsOrigins: parseCorsOrigins(process.env["CORS_ORIGIN"]),
      appUrl: (process.env["APP_URL"] ?? "http://localhost:5173").replace(/\/+$/, ""),
      publicWebUrl: (process.env["PUBLIC_WEB_URL"] ?? "http://localhost:4321").replace(/\/+$/, ""),
      redisUrl: process.env["REDIS_URL"] ?? "redis://localhost:6379",
      jwt: {
        accessSecret: process.env["JWT_ACCESS_SECRET"] ?? "",
        refreshSecret: process.env["JWT_REFRESH_SECRET"] ?? "",
        accessExpires: process.env["JWT_ACCESS_EXPIRES"] ?? "15m",
        refreshExpires: process.env["JWT_REFRESH_EXPIRES"] ?? "30d",
      },
      mail: {
        resendApiKey: process.env["RESEND_API_KEY"] || null,
        from: process.env["MAIL_FROM"] ?? "Mangiar <no-reply@localhost>",
      },
      fiscalEncryptionKey: process.env["FISCAL_ENCRYPTION_KEY"] ?? "",
    },
  };
};
