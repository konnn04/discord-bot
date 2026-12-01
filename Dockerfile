FROM node:22-alpine AS builder

# Build tools for native modules (sodium-native, @discordjs/opus)
RUN apk add --no-cache python3 make g++

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

WORKDIR /app
COPY . .

# Install dependencies
RUN pnpm install --frozen-lockfile

# Build shared types, generate prisma client, and build API
RUN pnpm --filter shared build
RUN pnpm --filter api exec prisma generate
RUN pnpm --filter api build

# ── Web builder ──────────────────────────────────────────
FROM builder AS web-builder
RUN pnpm --filter web build

# ── API runner ───────────────────────────────────────────
FROM node:22-alpine AS runner

# ffmpeg is required by @discordjs/voice for audio encoding
RUN apk add --no-cache ffmpeg

ENV NODE_ENV=production
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

WORKDIR /app

# Copy workspace manifests so pnpm lockfile importers match 100%
COPY --from=builder /app/package.json /app/pnpm-workspace.yaml /app/pnpm-lock.yaml ./
COPY --from=builder /app/apps/api/package.json ./apps/api/
COPY --from=builder /app/apps/web/package.json ./apps/web/
COPY --from=builder /app/packages/shared/package.json ./packages/shared/

# Install production dependencies for api & shared
RUN pnpm install --prod --frozen-lockfile --filter api...

# Copy built artifacts
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/api/prisma ./apps/api/prisma
COPY --from=builder /app/apps/api/prisma.config.ts ./apps/api/prisma.config.ts
COPY --from=builder /app/apps/api/assets ./apps/api/assets
COPY --from=web-builder /app/apps/web/dist ./apps/web/dist

# Generate Prisma client for prod
RUN pnpm --filter api exec prisma generate

# Expose API port
EXPOSE 3000

# Start: push schema then run NestJS
CMD ["sh", "-c", "pnpm --filter api exec prisma db push --accept-data-loss && pnpm --filter api start:prod"]
