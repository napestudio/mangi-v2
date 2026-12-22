export {};

declare global {
  /** Versión del producto (la de `apps/desktop/package.json`), inyectada por Vite en el build. Ver `mangiar-versioning`. */
  const __APP_VERSION__: string;

  /** Espejo de `UpdateState` de `apps/desktop/src/main/updates.ts` — mantenerlos en sync. */
  type DesktopUpdateStatus =
    | "unsupported"
    | "idle"
    | "checking"
    | "available"
    | "not-available"
    | "downloading"
    | "downloaded"
    | "error";

  interface DesktopUpdateState {
    status: DesktopUpdateStatus;
    currentVersion: string;
    availableVersion: string | null;
    releaseNotes: string | null;
    releaseDate: string | null;
    progressPercent: number | null;
    error: string | null;
    lastCheckedAt: string | null;
  }

  interface Window {
    electron?: {
      store: {
        get: <T = unknown>(key: string) => Promise<T | undefined>;
        set: (key: string, value: unknown) => Promise<void>;
      };
      shell: {
        openExternal: (url: string) => Promise<void>;
      };
      print: {
        /** `apiBaseUrl` absoluta: el main la usa para reportar CONFIRMED/FAILED del trabajo. */
        job: (printJob: unknown, accessToken: string | null, apiBaseUrl: string) => Promise<void>;
      };
      updates: {
        getState: () => Promise<DesktopUpdateState>;
        check: () => Promise<DesktopUpdateState>;
        download: () => Promise<DesktopUpdateState>;
        install: () => Promise<DesktopUpdateState>;
        /** Devuelve la función para desuscribirse. */
        onState: (listener: (state: DesktopUpdateState) => void) => () => void;
      };
      /**
       * Modo offline: con qué API habla la interfaz en este arranque (lo decide el main al abrir,
       * ver apps/desktop/src/main/server-mode.ts). `apiBaseUrl` null = la del build (`VITE_API_URL`).
       */
      runtime?: {
        mode: "cloud" | "local";
        apiBaseUrl: string | null;
        /** Guarda el modo y reinicia la app. */
        setMode: (mode: "cloud" | "local") => Promise<void>;
      };
      platform: "win32" | "darwin" | "linux";
    };
  }
}
