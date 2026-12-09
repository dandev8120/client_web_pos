# Multi-stage Dockerfile for POS CENTER - Biti's
FROM node:20-alpine AS base

WORKDIR /app

# Enable pnpm once in base image
RUN corepack enable && corepack prepare pnpm@10.15.0 --activate

FROM base AS builder

# Copy package definition files
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

# Install dependencies with BuildKit pnpm store cache
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

# Copy full application code
COPY . .

# Clean old outputs and build fresh application bundle (Vite -> public/, esbuild -> build/)
RUN pnpm run clean && pnpm run build

# Production runtime stage
FROM base AS runner

ENV NODE_ENV=production
ENV PORT=3000

# Install production dependencies only (reusing pnpm store cache)
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --prod --frozen-lockfile

# Copy built files and production env from builder
COPY --from=builder /app/public ./public
COPY --from=builder /app/build ./build
COPY --from=builder /app/.env.production ./.env.production

# Run as non-root user
USER node

# Expose container port
EXPOSE 3000

# Start server
CMD ["node", "build/server.cjs"]
