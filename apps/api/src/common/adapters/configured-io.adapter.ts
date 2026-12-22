import type { INestApplicationContext } from "@nestjs/common";
import { IoAdapter } from "@nestjs/platform-socket.io";
import type { Server, ServerOptions } from "socket.io";

/**
 * `@WebSocketGateway({ cors })` se evalúa al importar el archivo, antes de que `ConfigModule`
 * cargue el `.env` — por eso el CORS del socket se inyecta acá, con la misma lista
 * (`app.corsOrigins`) que usa `app.enableCors()` para HTTP.
 */
export class ConfiguredIoAdapter extends IoAdapter {
  constructor(
    app: INestApplicationContext,
    private readonly corsOrigins: string[],
  ) {
    super(app);
  }

  override createIOServer(port: number, options?: ServerOptions): Server {
    // Nest siempre pasa las opciones del gateway; sin ellas no hay CORS (falla cerrado, no abierto).
    const cors = { origin: this.corsOrigins, credentials: true };
    return super.createIOServer(port, options ? { ...options, cors } : options) as Server;
  }
}
