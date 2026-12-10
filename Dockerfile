# syntax=docker/dockerfile:1
#
# One image, three roles: api, worker and web all run from the same build and
# only the command differs. Debian slim (not alpine) because argon2 ships glibc
# prebuilds and Prisma needs openssl - on alpine both would compile from source.

FROM node:22-bookworm-slim AS base
ENV NODE_ENV=development \
    npm_config_update_notifier=false \
    npm_config_fund=false \
    npm_config_audit=false
WORKDIR /app
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

# Dependency layer: rebuilds only when a manifest or the lockfile changes.
FROM base AS deps
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --include=dev

FROM deps AS build
COPY . .
RUN npx prisma generate --schema apps/api/prisma/schema.prisma

FROM build AS dev
EXPOSE 4000 5173
CMD ["npm", "run", "dev:all"]

# Install only the dependencies used by the API, worker and migrator.
FROM base AS runtime
ENV NODE_ENV=production
COPY --chown=node:node . .
RUN npm ci --omit=dev --workspace=@pinpoint/api \
 && npm run db:generate -w @pinpoint/api \
 && mkdir -p /app/apps/api/storage \
 && chown node:node /app/apps/api/storage \
 && rm -rf /root/.npm
WORKDIR /app/apps/api
USER node
EXPOSE 4000
CMD ["node", "--import", "tsx", "src/index.ts"]

FROM base AS web-build
COPY . .
RUN npm ci --include=dev && npm run build

FROM caddy:2-alpine AS gateway
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=web-build /app/apps/web/dist /srv

# Preserve the development image as the default build target.
FROM dev AS default
