import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test as base, type Page } from "@playwright/test";
import { _electron as electron, type ElectronApplication } from "playwright";

const DESKTOP_ROOT = path.resolve(__dirname, "../../desktop");
// Resolve the Electron binary from apps/desktop's own node_modules — it's the exact
// version that better-sqlite3 was rebuilt against (electron-rebuild), so launching
// any other copy risks a native-module ABI mismatch.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const ELECTRON_BINARY = require(path.join(DESKTOP_ROOT, "node_modules/electron")) as unknown as string;

export const test = base.extend<{ electronApp: ElectronApplication; page: Page }>({
  electronApp: async ({}, use) => {
    // Carpeta de datos propia: la app tiene bloqueo de instancia única (por carpeta de datos), así que
    // con un `pnpm dev` abierto la instancia del test se cerraba sola y enfocaba la del desarrollador.
    const userDataDir = mkdtempSync(path.join(tmpdir(), "mangiar-e2e-"));
    const app = await electron.launch({
      executablePath: ELECTRON_BINARY,
      // La carpeta de la app (no dist/main/index.js): así Electron lee apps/desktop/package.json y
      // `app.getVersion()` da la versión real del producto en vez de la de Electron.
      args: [DESKTOP_ROOT, `--user-data-dir=${userDataDir}`],
      env: { ...process.env, NODE_ENV: "development" },
    });
    await use(app);
    await app.close();
    rmSync(userDataDir, { recursive: true, force: true });
  },

  page: async ({ electronApp }, use) => {
    const window = await electronApp.firstWindow();
    await use(window);
  },
});

export { expect } from "@playwright/test";
