---
name: mangiar-web
description: Web pública de Mangiar v2 (apps/web, Astro SSR) — dominio raíz con la home de venta (pendiente) y las páginas por restaurante (/<slug>/carta, más adelante /<slug>/pedidos, etc.). Usar al agregar una ruta pública, tocar la página de la carta que abre el QR, su deploy (Dockerfile/Caddy/compose) o los slugs reservados.
---

# Mangiar v2 — Web pública (`apps/web`)

Mangiar es un SaaS: la web pública vive en el **dominio raíz** (`WEB_DOMAIN`, ej. `mangiar.com.ar`), separada de la app interna (`app.<dominio>`) y de la API (`api.<dominio>`). Así los slugs de restaurante nunca chocan con rutas de la app como `/orders`. Stack: **Astro 7 SSR** (`@astrojs/node` standalone) + Tailwind v4, nunca Next.js. Renderiza en el servidor para que Google indexe las cartas y los links muestren preview.

## Rutas

- `src/pages/index.astro`: **placeholder**. La home de venta todavía no se construyó (pedido explícito: "ahora no construyas la home").
- `src/pages/[slug]/index.astro`: redirige a `/<slug>/carta` (la página propia del restaurante no existe todavía).
- `src/pages/[slug]/carta/index.astro`: cartas activas del restaurante. Con **exactamente una**, 302 directo a ella; con varias, una lista; con ninguna, un mensaje.
- `src/pages/[slug]/carta/[menuSlug].astro`: **la carta** (la URL de cada QR). Header del restaurante, chips de grupos `sticky` (anclas, cero JS), grupos con tarjetas de producto (imagen, descripción, etiquetas, precio con `formatPrice` de `@mangiar/shared`) y bloques de texto como párrafos.
- `404.astro` / `500.astro`. **`500.astro` es obligatorio**: sin él, un error en SSR (ej. la API caída) respondía en producción un `302 Location: //carta` en vez de una página de error.
- Futuro: `/<slug>/pedidos`, etc. **Antes de crear una ruta de primer nivel nueva** (ej. `/precios`), sumarla a `RESERVED_SLUGS` (`packages/shared/src/constants.ts`), que `AuthService.register()` rechaza como slug de restaurante.

## Decisiones y convenciones

- **Datos**: solo los endpoints públicos de la API (`/public/...`, ver `mangiar-carta`) vía `src/lib/api.ts` (`apiGet`), del lado del servidor. Desempaqueta el envelope `{success, data}` y tira `ApiNotFoundError` en 404 (la página entonces responde 404 con `NotAvailable`).
- **`X-Forwarded-For`**: `apiGet` reenvía `Astro.clientAddress` porque la API limita `/public/*` por IP. Sin eso, todo el tráfico de la web contaría como la IP del contenedor.
- **Envs con `astro:env/server`, `access: "secret"`** (se leen **en runtime**, no se hornean en el build, así una sola imagen sirve para cualquier entorno):
  - `API_URL`: dev `http://localhost:3000`, prod `http://api:3000` (red interna de Docker, sin CORS).
  - `PUBLIC_WEB_URL`: base de `canonical`/`og:url`. Detrás de Caddy, `Astro.url` ve el host interno (`localhost:4321`), así que no sirve para eso. Es el mismo valor que `PUBLIC_WEB_URL` de la API (con el que arma los QR).
- **Color de acento**: `--accent` CSS = `restaurant.primaryColor` si es un hex válido (`safeHexColor`, nunca se inyecta texto arbitrario en CSS), si no `red-500`.
- `Cache-Control: public, max-age=60` en las páginas de carta: un cambio en el editor se ve al minuto como máximo.
- Solo modo claro (`color-scheme: light`), textos en español, `lang="es"`, mobile-first (la abren desde el celular al escanear el QR).
- Los labels de `ProductTag` están duplicados en `src/lib/labels.ts` (no se importa código entre apps). Si cambia el enum, actualizar los dos.

## Dev y deploy

- `pnpm dev` (turbo) la levanta en `:4321` con `host: true`, así un celular de la misma red puede abrir el QR. Para eso, la API necesita `PUBLIC_WEB_URL=http://<ip-de-la-pc>:4321`.
- `apps/web/Dockerfile` (build desde la raíz, `pnpm install --filter "web..."`), servicio `web` en `deploy/docker-compose.prod.yml` y bloque `{$WEB_DOMAIN} { reverse_proxy web:4321 }` en `deploy/Caddyfile`. `deploy.sh` exige `WEB_DOMAIN`.
- Astro 7 pide Node ≥ 22.23.4 (`node:22-bookworm-slim` cumple).
- `pnpm --filter web typecheck` = `astro check`.
- **Si cambia `WEB_DOMAIN`, todos los QR impresos dejan de funcionar.**

## Offline

La web pública es una funcionalidad que necesita internet (ver `mangiar-offline`): en modo offline la carta QR simplemente no está disponible. No bloquea ningún flujo de venta.
