// @ts-check
import node from "@astrojs/node";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, envField } from "astro/config";

// Web pública de Mangiar (dominio raíz): home de venta (pendiente) + páginas por restaurante
// (`/<slug>/carta`, más adelante `/<slug>/pedidos`, etc.). SSR para que Google indexe las cartas y
// los links muestren preview. Ver .claude/skills/mangiar-web/SKILL.md.
export default defineConfig({
  output: "server",
  adapter: node({ mode: "standalone" }),
  // host: true → en dev el celular de la misma red puede abrir la carta escaneando el QR.
  server: { port: 4321, host: true },
  vite: { plugins: [tailwindcss()] },
  env: {
    schema: {
      // Se lee EN RUNTIME (secret de servidor), no se hornea en el build: la misma imagen sirve para
      // cualquier entorno. Prod: http://api:3000 (red interna de Docker, sin pasar por Caddy).
      API_URL: envField.string({ context: "server", access: "secret", default: "http://localhost:3000" }),
      // URL pública de esta web (la misma `PUBLIC_WEB_URL` con la que la API arma los QR). Se usa para
      // canonical/og:url: detrás de Caddy, `Astro.url` ve el host interno del contenedor, no el dominio.
      PUBLIC_WEB_URL: envField.string({ context: "server", access: "secret", default: "http://localhost:4321" }),
    },
  },
});
