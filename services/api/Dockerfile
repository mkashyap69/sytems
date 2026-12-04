# Stackopolis API image for Cloud Run. Build from the repository root:
#   docker build -f services/api/Dockerfile -t stackopolis-api .
# One image, two entry points: `node dist/server.js` (the service, default) and `node dist/migrate.js` (the
# `stackopolis-migrate` Cloud Run job, same image with a different command).

# ---- build: install the workspace slice the API needs and bundle it with esbuild ----
FROM node:22-slim AS build
WORKDIR /repo
RUN corepack enable
# The whole workspace (minus what .dockerignore excludes) so the lockfile and every package.json line up.
COPY . .
RUN pnpm install --frozen-lockfile --filter @stackopolis/api...
RUN pnpm --filter @stackopolis/api build

# ---- runtime: no node_modules, no sources, just the two bundles and the SQL files ----
FROM node:22-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /repo/services/api/dist/server.js /repo/services/api/dist/migrate.js ./dist/
COPY db/migrations ./db/migrations
# The `node` user (uid 1000) ships with the base image.
USER node
EXPOSE 8080
CMD ["node", "dist/server.js"]
