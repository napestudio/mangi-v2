import { useCallback, useEffect, useState } from "react";
import { isElectron } from "@/lib/platform";

interface AppUpdates {
  /** `false` en el navegador: la web se actualiza sola con cada deploy, no hay nada que instalar. */
  isDesktop: boolean;
  /** Versión de la app instalada (escritorio) o del build de la web (navegador). */
  currentVersion: string;
  /** Estado del actualizador del escritorio; `null` en el navegador o mientras carga. */
  state: DesktopUpdateState | null;
  check: () => void;
  download: () => void;
  install: () => void;
}

/**
 * Estado de las actualizaciones del escritorio (Configuración → Versión). El proceso main de
 * Electron empuja cada cambio de estado por `updates:state`; acá solo se refleja.
 * Ver la skill `mangiar-versioning`.
 */
export function useAppUpdates(): AppUpdates {
  const bridge = isElectron ? window.electron?.updates : undefined;
  const [state, setState] = useState<DesktopUpdateState | null>(null);

  useEffect(() => {
    if (!bridge) return;
    let active = true;
    void bridge.getState().then((initial) => {
      if (active) setState(initial);
    });
    const unsubscribe = bridge.onState(setState);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [bridge]);

  const check = useCallback(() => {
    void bridge?.check().then(setState);
  }, [bridge]);
  const download = useCallback(() => {
    void bridge?.download();
  }, [bridge]);
  const install = useCallback(() => {
    void bridge?.install();
  }, [bridge]);

  return {
    isDesktop: Boolean(bridge),
    currentVersion: state?.currentVersion ?? __APP_VERSION__,
    state,
    check,
    download,
    install,
  };
}
