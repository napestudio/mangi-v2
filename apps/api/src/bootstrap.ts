import { ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import helmet from "helmet";
import { AppModule } from "./app.module";
import { ConfiguredIoAdapter } from "./common/adapters/configured-io.adapter";
import { HttpExceptionFilter } from "./common/filters/http-exception.filter";
import { ResponseInterceptor } from "./common/interceptors/response.interceptor";

/** Arranca la API. La usan `main.ts` (nube) y `local/main-local.ts` (servidor local del modo offline). */
export async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const configService = app.get(ConfigService);
  const isProduction = configService.get<boolean>("app.isProduction", false);

  // Detrás de Caddy: sin esto el ThrottlerGuard ve la IP del proxy para todos los clientes.
  app.set("trust proxy", 1);

  const corsOrigins = configService.get<string[]>("app.corsOrigins", ["http://localhost:5173"]);

  // La subida de cambios del modo offline manda lotes de filas completas: más que el límite de 100 kB.
  app.useBodyParser("json", { limit: "10mb" });
  app.use(helmet());
  app.enableCors({ origin: corsOrigins, credentials: true });
  app.useWebSocketAdapter(new ConfiguredIoAdapter(app, corsOrigins));

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.useGlobalInterceptors(new ResponseInterceptor());
  app.useGlobalFilters(new HttpExceptionFilter(isProduction));

  if (!isProduction) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle("Mangiar API")
      .setDescription("Mangiar v2 restaurant management API")
      .setVersion("1.0")
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup("api/docs", app, document);
  }

  const port = configService.get<number>("app.port", 3000);
  const host = configService.get<string | null>("app.host", null);
  if (host) {
    await app.listen(port, host);
  } else {
    await app.listen(port);
  }
}
