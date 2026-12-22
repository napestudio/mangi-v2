#!/usr/bin/env bash
# Deploy de Mangiar en el servidor. Correr desde cualquier lado: ./deploy/deploy.sh
#  1. Trae `main`.
#  2. Rebuildea y levanta la API (las migraciones corren solas al arrancar el contenedor) y la web
#     pública (apps/web, Astro SSR).
#  3. Buildea la web (apps/app) dentro de un contenedor de Node y la publica para Caddy.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_DIR"

ENV_FILE="deploy/.env"
COMPOSE=(docker compose -f deploy/docker-compose.prod.yml --env-file "$ENV_FILE")
[ -f "$ENV_FILE" ] || { echo "Falta $ENV_FILE (copiar deploy/.env.example)"; exit 1; }

# shellcheck disable=SC1090
set -a; source "$ENV_FILE"; set +a
WEB_ROOT="${WEB_ROOT:-/srv/mangiar/web}"
DOWNLOADS_ROOT="${DOWNLOADS_ROOT:-/srv/mangiar/downloads}"
mkdir -p "$WEB_ROOT" "$DOWNLOADS_ROOT"

echo "==> Actualizando código (main)"
git fetch origin
git checkout main
git pull --ff-only origin main

[ -n "${WEB_DOMAIN:-}" ] || { echo "Falta WEB_DOMAIN en $ENV_FILE (dominio de la web pública / QR de cartas)"; exit 1; }

echo "==> API + web pública: build + up"
"${COMPOSE[@]}" build api web
"${COMPOSE[@]}" up -d

echo "==> Web: build con VITE_API_URL=https://${API_DOMAIN}"
docker run --rm \
  -v "$REPO_DIR":/repo -w /repo \
  -e CI=true -e VITE_API_URL="https://${API_DOMAIN}" \
  node:22-bookworm-slim \
  sh -c 'corepack enable \
    && pnpm install --frozen-lockfile --filter "app..." \
    && pnpm --filter @mangiar/shared build \
    && cd apps/app && pnpm exec vite build'

echo "==> Web: publicando en $WEB_ROOT"
# Primero los assets nuevos, después index.html: un navegador que carga en el medio no queda roto.
cp -r apps/app/dist/. "$WEB_ROOT/"
find "$WEB_ROOT/assets" -type f -mtime +7 -delete 2>/dev/null || true

echo "==> Esperando /health"
for _ in $(seq 1 60); do
  if curl -fsS "https://${API_DOMAIN}/health" >/dev/null 2>&1; then
    echo "OK: https://${API_DOMAIN}/health responde"
    "${COMPOSE[@]}" ps
    exit 0
  fi
  sleep 2
done
echo "La API no respondió en 2 minutos. Logs:"
"${COMPOSE[@]}" logs --tail=80 api
exit 1
