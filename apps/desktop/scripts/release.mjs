// Arma el instalador de producción de Windows. Uso (desde la raíz del repo):
//
//   MANGIAR_API_URL=https://api.<dominio> MANGIAR_UPDATES_URL=https://app.<dominio>/downloads \
//     pnpm --filter desktop release
//
// Sale en apps/desktop/release/: el .exe, su .blockmap y latest.yml. Los tres se suben a la
// carpeta de descargas del servidor (ver deploy/README.md) — latest.yml es lo que consulta
// electron-updater en cada PC para saber si hay versión nueva.
// Antes de cada release, subir "version" en apps/desktop/package.json (si no, nadie se actualiza).
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

const apiUrl = process.env.MANGIAR_API_URL;
const updatesUrl = process.env.MANGIAR_UPDATES_URL;

for (const [name, value] of [
  ["MANGIAR_API_URL", apiUrl],
  ["MANGIAR_UPDATES_URL", updatesUrl],
]) {
  if (!value || !value.startsWith("https://")) {
    console.error(`Falta ${name} (tiene que empezar con https://). Ver el comentario de scripts/release.mjs.`);
    process.exit(1);
  }
}

const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
console.log(`\n==> Mangi.ar ${version} — API ${apiUrl} — updates ${updatesUrl}\n`);

const run = (command, env = {}) =>
  execSync(command, { stdio: "inherit", env: { ...process.env, ...env } });

run("pnpm --filter @mangiar/shared build");
// La URL de la API queda fija dentro del instalador (Vite la reemplaza en el bundle).
run("pnpm --filter app exec vite build", { VITE_API_URL: apiUrl });
run("pnpm run build");
run("pnpm exec electron-builder --win --publish never");

console.log("\nListo. Subí al servidor los archivos de apps/desktop/release/: *.exe, *.exe.blockmap y latest.yml\n");
