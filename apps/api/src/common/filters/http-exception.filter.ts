import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from "@nestjs/common";
import type { Response } from "express";

export interface ErrorResponse {
  success: false;
  error: string;
  statusCode: number;
  /** Código estable para que el cliente reaccione sin parsear el mensaje (ej. `RESTAURANT_OFFLINE`). */
  code?: string;
  details?: unknown;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  /**
   * En producción, un error no controlado (500 que no es `HttpException`) no devuelve su
   * `message` al cliente — suele ser un error interno de Prisma con nombres de tablas/columnas.
   * El detalle queda solo en el log.
   */
  constructor(private readonly hideInternalErrors = false) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    const statusCode = exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const message = this.extractMessage(exception);

    if (statusCode >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(message, exception instanceof Error ? exception.stack : undefined);
    }

    const error =
      this.hideInternalErrors && !(exception instanceof HttpException) ? "Error interno del servidor" : message;
    const body: ErrorResponse = { success: false, error, statusCode, ...this.extractCodeAndDetails(exception) };
    response.status(statusCode).json(body);
  }

  /** Solo de `HttpException` con un objeto `{ code, details }` armado a propósito (nunca de errores internos). */
  private extractCodeAndDetails(exception: unknown): Pick<ErrorResponse, "code" | "details"> {
    if (!(exception instanceof HttpException)) return {};
    const response = exception.getResponse();
    if (typeof response !== "object" || response === null) return {};
    const { code, details } = response as { code?: unknown; details?: unknown };
    return typeof code === "string" ? { code, details } : {};
  }

  private extractMessage(exception: unknown): string {
    if (exception instanceof HttpException) {
      const response = exception.getResponse();
      if (typeof response === "string") return response;
      if (typeof response === "object" && response !== null && "message" in response) {
        const message = (response as { message: unknown }).message;
        return Array.isArray(message) ? message.join(", ") : String(message);
      }
      return exception.message;
    }
    if (exception instanceof Error) return exception.message;
    return "Internal server error";
  }
}
