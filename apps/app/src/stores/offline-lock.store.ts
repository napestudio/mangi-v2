import type { OfflineStatus } from "@mangiar/shared";
import { create } from "zustand";

interface OfflineLockState {
  /** Estado que mandó la nube con el 423 `RESTAURANT_OFFLINE`; null = sin bloqueo. */
  status: OfflineStatus | null;
  lock: (status: OfflineStatus) => void;
  clear: () => void;
}

/**
 * Modo offline (D5 de `mangiar-offline`): la nube bloqueó este restaurante porque la PC del local tiene
 * el control. Lo activa el interceptor de `api-client.ts`; `AppShell` muestra el aviso a pantalla completa.
 */
export const useOfflineLockStore = create<OfflineLockState>()((set) => ({
  status: null,
  lock: (status) => set({ status }),
  clear: () => set({ status: null }),
}));
