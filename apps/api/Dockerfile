# syntax=docker/dockerfile:1
# Imagen de producción de la API. Se buildea desde la RAÍZ del monorepo:
#   docker build -f apps/api/Dockerfile -t mangiar-api .
# (deploy/docker-compose.prod.yml ya lo hace así.)
#
# Una sola etapa a propósito: la imagen trae también las devDependencies porque el CLI de
# Prisma (`prisma migrate deploy`, que corre en cada arranque) y `dotenv` (lo usa
# prisma.config.ts) son dev. Es más pesada, pero no depende de `pnpm deploy` en un workspace.
FROM node:22-bookworm-slim

ENV CI=true
WORKDIR /app
# python3/make/g++: `prisma` declara better-sqlite3 como peer opcional y, como apps/desktop lo usa,
# pnpm lo instala (y compila) también acá. openssl: lo detecta Prisma al instalar.
RUN apt-get update  && apt-get install -y --no-install-recommends python3 make g++ openssl ca-certificates  && rm -rf /var/lib/apt/lists/*  && corepack enable

# 1) Dependencias (capa cacheable: solo se rehace si cambian manifests o lockfile).
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY packages/tsconfig/package.json packages/tsconfig/
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --filter "api..."

# 2) Código y build: shared (tsup) → cliente Prisma → Nest.
COPY packages/tsconfig packages/tsconfig
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm --filter @mangiar/shared build \
 && cd apps/api \
 && pnpm exec prisma generate \
 && pnpm exec nest build \
 && test -f dist/src/main.js

WORKDIR /app/apps/api
ENV NODE_ENV=production
EXPOSE 3000
USER node

# Migraciones pendientes primero; si fallan, la API no arranca (y el compose la reintenta).
# Se llama al binario directo (no `pnpm exec`) para no depender de corepack con el usuario `node`.
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && exec node dist/src/main.js"]
