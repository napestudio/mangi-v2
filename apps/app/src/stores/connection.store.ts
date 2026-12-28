import { create } from "zustand";

interface ConnectionState {
  /** El último pedido al servidor falló por red (sin respuesta). Se limpia con la próxima respuesta. */
  lost: boolean;
  setLost: (lost: boolean) => void;
}

/**
 * Detección de "sin conexión con el servidor" sin consultar la conexión todo el tiempo: la activa el
 * interceptor de `api-client.ts` cuando un pedido falla por red, y la apaga la siguiente respuesta.
 * `AppShell` muestra el aviso (y, si esta PC está preparada, ofrece pasar a modo offline).
 */
export const useConnectionStore = create<ConnectionState>()((set, get) => ({
  lost: false,
  setLost: (lost) => {
    if (get().lost !== lost) set({ lost });
  },
}));
