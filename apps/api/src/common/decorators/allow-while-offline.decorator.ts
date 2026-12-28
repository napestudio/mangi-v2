import { SetMetadata } from "@nestjs/common";

export const ALLOW_WHILE_OFFLINE_KEY = "allowWhileOffline";

/**
 * Exime un endpoint del bloqueo de modo offline (`OfflineLockInterceptor`): solo para lo que tiene
 * que funcionar mientras la PC del local tiene el control (estado offline, liberar/forzar el bloqueo
 * y, más adelante, la sincronización). Nunca en un endpoint que lea o escriba datos del restaurante.
 */
export const AllowWhileOffline = (): ReturnType<typeof SetMetadata> => SetMetadata(ALLOW_WHILE_OFFLINE_KEY, true);
