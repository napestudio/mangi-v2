// Empaqueta la API como servidor local del modo offline: un solo archivo JS (sin el árbol de
// node_modules de pnpm) + las migraciones. Lo consume apps/desktop (extraResources → resources/api).
// Requiere `nest build` antes (lo hace el script `bundle:local`). Ver la skill mangiar-offline.
import { cpSync, mkdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "dist-local");

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

await build({
  // main-local: el servidor local (API). sync-worker: el proceso que mantiene la copia y sube los cambios.
  entryPoints: {
    "main-local": path.join(root, "dist/src/local/main-local.js"),
    "sync-worker": path.join(root, "dist/src/local/sync-worker.js"),
  },
  outdir: outDir,
  outExtension: { ".js": ".cjs" },
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  sourcemap: true,
  logLevel: "warning",
  // Algunas dependencias ESM (ej. @nestjs/swagger) usan `import.meta.url`, que en un bundle CJS
  // queda undefined: se reemplaza por la URL real del archivo empaquetado.
  banner: { js: 'const __bundleImportMetaUrl = require("node:url").pathToFileURL(__filename).href;' },
  define: { "import.meta.url": "__bundleImportMetaUrl" },
  // Paquetes opcionales que Nest/pg cargan con require dentro de try/catch y que no usamos.
  // Si se bundlearan, esbuild fallaría al no encontrarlos; en runtime quedan "no instalados", como en la nube.
  external: [
    "@nestjs/microservices",
    "@nestjs/microservices/*",
    "@nestjs/platform-fastify",
    "@fastify/static",
    "class-transformer/storage",
    "cache-manager",
    "pg-native",
    // Opcionales de `ws` (socket.io-client) para acelerar; sin ellos funciona igual.
    "bufferutil",
    "utf-8-validate",
    // Solo se usa para facturar, que en modo offline está deshabilitado (ESM-only, import dinámico).
    "facturas",
  ],
});

cpSync(path.join(root, "prisma/migrations"), path.join(outDir, "migrations"), { recursive: true });

const sizeMb = (file) => (statSync(path.join(outDir, file)).size / 1024 / 1024).toFixed(1);
console.log(
  `Servidor local empaquetado en dist-local/ (main-local.cjs: ${sizeMb("main-local.cjs")} MB, sync-worker.cjs: ${sizeMb("sync-worker.cjs")} MB + migraciones)`,
);
