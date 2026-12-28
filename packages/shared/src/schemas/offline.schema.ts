import { z } from "zod";

/**
 * Modo offline (ver skill `mangiar-offline`). `code` de la respuesta 423 que da la nube a cualquier
 * request de un restaurante cuya PC del local tiene el control de los datos.
 */
export const RESTAURANT_OFFLINE_ERROR_CODE = "RESTAURANT_OFFLINE";

/** Respuesta de `GET /offline/status` y `details` del error 423 `RESTAURANT_OFFLINE`. */
export const offlineStatusSchema = z.object({
  offline: z.boolean(),
  /** PC que tiene el control (deviceId de electron-store); null si el restaurante está en la nube. */
  deviceId: z.string().nullable(),
  since: z.string().nullable(),
  lastSyncAt: z.string().nullable(),
});
export type OfflineStatus = z.infer<typeof offlineStatusSchema>;

/** Body de `POST /offline/lease` y `POST /offline/release`. */
export const offlineLeasePayloadSchema = z.object({
  deviceId: z.string().min(8),
});
export type OfflineLeasePayload = z.infer<typeof offlineLeasePayloadSchema>;
