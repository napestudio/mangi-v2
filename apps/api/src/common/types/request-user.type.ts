import type { Module, OfflineStatus, UserRole } from "@mangiar/shared";

export interface RequestUser {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  restaurantId: string | null;
  activeModules: Module[];
  /**
   * Estado del modo offline del restaurante, resuelto en la MISMA consulta que el usuario (sin costo
   * extra por request). `OfflineLockInterceptor` lo usa para bloquear (423) en la nube.
   */
  restaurantOffline: OfflineStatus;
}
