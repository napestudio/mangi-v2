import { plainToInstance } from "class-transformer";
import { IsIn, IsInt, IsOptional, IsString, Max, Min, MinLength, validateSync } from "class-validator";

class EnvironmentVariables {
  @IsOptional()
  @IsIn(["development", "test", "production"])
  NODE_ENV?: string;

  @IsString()
  DATABASE_URL!: string;

  @IsString()
  REDIS_URL!: string;

  @IsString()
  @MinLength(16)
  JWT_ACCESS_SECRET!: string;

  @IsString()
  @MinLength(16)
  JWT_REFRESH_SECRET!: string;

  @IsString()
  JWT_ACCESS_EXPIRES!: string;

  @IsString()
  JWT_REFRESH_EXPIRES!: string;

  @IsInt()
  @Min(1)
  @Max(65535)
  PORT!: number;

  /** Lista separada por comas, ej. `https://app.mangiar.com.ar,app://mangiar`. */
  @IsString()
  CORS_ORIGIN!: string;

  @IsOptional()
  @IsString()
  HOST?: string;

  /** `cloud` (default) o `local` (servidor local del modo offline, dentro de Electron). */
  @IsOptional()
  @IsIn(["cloud", "local"])
  DEPLOYMENT_MODE?: string;

  @IsOptional()
  @IsString()
  APP_URL?: string;

  /** URL pública de `apps/web`, ej. `https://mangiar.com.ar` — base de los QR de las cartas. */
  @IsOptional()
  @IsString()
  PUBLIC_WEB_URL?: string;

  @IsOptional()
  @IsString()
  RESEND_API_KEY?: string;

  @IsOptional()
  @IsString()
  MAIL_FROM?: string;

  /** 32 bytes en base64 (`openssl rand -base64 32`). Ver `common/crypto/secret-box.ts`. */
  @IsString()
  FISCAL_ENCRYPTION_KEY!: string;
}

export function validate(config: Record<string, unknown>): EnvironmentVariables {
  const validatedConfig = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validatedConfig, { skipMissingProperties: false });

  const problems: string[] = errors.map((error) => error.toString());

  if (Buffer.from(validatedConfig.FISCAL_ENCRYPTION_KEY ?? "", "base64").length !== 32) {
    problems.push("FISCAL_ENCRYPTION_KEY must be 32 bytes encoded in base64 (generate with `openssl rand -base64 32`)");
  }

  // El servidor local no manda mails ni arma links públicos: esas variables solo se exigen en la nube.
  if (validatedConfig.NODE_ENV === "production" && validatedConfig.DEPLOYMENT_MODE !== "local") {
    for (const key of ["APP_URL", "PUBLIC_WEB_URL", "RESEND_API_KEY", "MAIL_FROM"] as const) {
      if (!validatedConfig[key]) problems.push(`${key} is required when NODE_ENV=production`);
    }
  }
  if (validatedConfig.NODE_ENV === "production") {
    if (validatedConfig.JWT_ACCESS_SECRET.length < 32 || validatedConfig.JWT_REFRESH_SECRET.length < 32) {
      problems.push("JWT secrets must be at least 32 characters in production");
    }
  }

  if (problems.length > 0) {
    throw new Error(`Invalid environment variables:\n${problems.join("\n")}`);
  }

  return validatedConfig;
}
