# Deployment-only copy of Dockerfile.private-worker. Do not merge this root Dockerfile into the web application branch.
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY src ./src
COPY tsconfig.json ./
COPY scripts/build-private-worker.mjs ./scripts/
RUN npm run build:worker

FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg clamav clamav-freshclam ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY scripts/start-private-worker.sh /usr/local/bin/start-private-worker
RUN chmod +x /usr/local/bin/start-private-worker && chown -R node:node /var/lib/clamav /var/log/clamav
USER node
ENV NODE_ENV=production MEDIA_STORAGE_PROVIDER=supabase MEDIA_WORKER_ENABLED=true
ENTRYPOINT ["/usr/local/bin/start-private-worker"]
