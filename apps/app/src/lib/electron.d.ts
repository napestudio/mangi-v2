export {};

declare global {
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
      platform: "win32" | "darwin" | "linux";
    };
  }
}
