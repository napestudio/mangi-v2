import { useCallback, useEffect, useState } from "react";
import { absoluteApiBaseUrl } from "@/lib/api-client";
import { isElectron } from "@/lib/platform";
import { useAuthStore } from "@/stores/auth.store";

/** Cada cuánto se refresca el estado mientras la pantalla está abierta ("pendientes de subir" cambia con cada venta). */
const REFRESH_MS = 5_000;

export type MirrorAction = "enable" | "disable" | "goOffline" | "goOnline" | "syncNow";

interface UseMirrorResult {
  /** false en el navegador: el modo offline se maneja solo desde la app de escritorio. */
  available: boolean;
  /** Modo de este arranque de la app (`local` = modo offline). */
  mode: "cloud" | "local" | null;
  state: DesktopMirrorState | null;
  /** Acción en curso (para deshabilitar botones y mostrar "…"). */
  running: MirrorAction | null;
  error: string | null;
  run: (action: MirrorAction) => Promise<boolean>;
  clearError: () => void;
}

/**
 * Copia local y modo offline (fases 5–6 de `mangiar-offline`), vía `window.electron.mirror`.
 * Pasar a offline y volver reinician la app: después de esas acciones la pantalla se cierra sola.
 */
export function useMirror(options: { poll?: boolean } = {}): UseMirrorResult {
  const bridge = isElectron ? window.electron?.mirror : undefined;
  const mode = window.electron?.runtime?.mode ?? null;
  const [state, setState] = useState<DesktopMirrorState | null>(null);
  const [running, setRunning] = useState<MirrorAction | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!bridge) return;
    let active = true;
    const refresh = () =>
      void bridge.getState().then(
        (next) => active && setState(next),
        () => undefined,
      );
    refresh();
    const unsubscribe = bridge.onState((next) => active && setState(next));
    const timer = options.poll ? setInterval(refresh, REFRESH_MS) : null;
    return () => {
      active = false;
      unsubscribe();
      if (timer) clearInterval(timer);
    };
  }, [bridge, options.poll]);

  const run = useCallback(
    async (action: MirrorAction): Promise<boolean> => {
      if (!bridge) return false;
      setRunning(action);
      setError(null);
      try {
        const accessToken = useAuthStore.getState().accessToken ?? "";
        if (action === "enable") setState(await bridge.enable(accessToken, absoluteApiBaseUrl()));
        else if (action === "disable") setState(await bridge.disable(accessToken));
        else if (action === "syncNow") await bridge.syncNow();
        else if (action === "goOffline") await bridge.goOffline();
        else await bridge.goOnline();
        setState(await bridge.getState());
        return true;
      } catch (caught) {
        // Electron antepone "Error invoking remote method '…': Error: " al mensaje real.
        const message = caught instanceof Error ? caught.message : String(caught);
        setError(message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ""));
        return false;
      } finally {
        setRunning(null);
      }
    },
    [bridge],
  );

  return { available: Boolean(bridge), mode, state, running, error, run, clearError: () => setError(null) };
}
