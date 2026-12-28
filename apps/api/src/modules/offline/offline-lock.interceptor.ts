import {
  type CallHandler,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  type NestInterceptor,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Reflector } from "@nestjs/core";
import { RESTAURANT_OFFLINE_ERROR_CODE } from "@mangiar/shared";
import type { Request } from "express";
import type { Observable } from "rxjs";
import { ALLOW_WHILE_OFFLINE_KEY } from "../../common/decorators/allow-while-offline.decorator";
import type { RequestUser } from "../../common/types/request-user.type";

/**
 * Bloqueo de la nube mientras la PC del local tiene el control (decisión D5 de `mangiar-offline`):
 * TODO request autenticado de ese restaurante recibe 423 `RESTAURANT_OFFLINE` (no solo escrituras),
 * salvo los endpoints con `@AllowWhileOffline()`. Corre después de los guards, así que `req.user`
 * ya trae `restaurantOffline` (resuelto en la misma consulta del JWT, sin costo extra).
 *
 * En el servidor local (`DEPLOYMENT_MODE=local`) no hace nada: ahí el restaurante es el de la PC.
 * Los endpoints públicos (sin usuario, ej. las cartas QR) no se tocan.
 */
@Injectable()
export class OfflineLockInterceptor implements NestInterceptor {
  private readonly isLocal: boolean;

  constructor(
    private readonly reflector: Reflector,
    configService: ConfigService,
  ) {
    this.isLocal = configService.get<boolean>("app.isLocal", false);
  }

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (this.isLocal || context.getType() !== "http") return next.handle();

    const user = context.switchToHttp().getRequest<Request & { user?: RequestUser }>().user;
    const offline = user?.restaurantOffline;
    if (!offline?.offline) return next.handle();

    const allowed = this.reflector.getAllAndOverride<boolean>(ALLOW_WHILE_OFFLINE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (allowed) return next.handle();

    throw new HttpException(
      {
        message:
          "Este restaurante está en modo offline: los datos están en la PC del local hasta que se vuelva a la nube.",
        code: RESTAURANT_OFFLINE_ERROR_CODE,
        details: offline,
      },
      HttpStatus.LOCKED,
    );
  }
}
