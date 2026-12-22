# syntax=docker/dockerfile:1
# Imagen de producción de la web pública (Astro SSR, adapter node standalone). Se buildea desde
# la RAÍZ del monorepo:
#   docker build -f apps/web/Dockerfile -t mangiar-web .
# (deploy/docker-compose.prod.yml ya lo hace así.) `API_URL` se lee en runtime, no en el build.
FROM node:22-bookworm-slim

ENV CI=true
WORKDIR /app
RUN corepack enable

# 1) Dependencias (capa cacheable).
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY packages/tsconfig/package.json packages/tsconfig/
COPY packages/shared/package.json packages/shared/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter "web..."

# 2) Código y build: shared (tsup) → Astro.
COPY packages/tsconfig packages/tsconfig
COPY packages/shared packages/shared
COPY apps/web apps/web
RUN pnpm --filter @mangiar/shared build \
 && pnpm --filter web build \
 && test -f apps/web/dist/server/entry.mjs

WORKDIR /app/apps/web
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4321
EXPOSE 4321
USER node
CMD ["node", "dist/server/entry.mjs"]
