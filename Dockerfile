# ─────────────────────────────────────────────
# Stage 1: Builder
# ─────────────────────────────────────────────
FROM node:20-alpine AS builder

WORKDIR /app

# Skip Puppeteer's Chromium download — Alpine (musl) is incompatible with the
# glibc-based Chrome binary, and Chromium is not needed during the build phase.
ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true
# Dummy DATABASE_URL so prisma generate works at build time (no real DB needed)
ENV DATABASE_URL="postgresql://user:password@localhost:5432/db?schema=public"

# Install all dependencies (postinstall runs prisma generate)
COPY package*.json ./
COPY prisma ./prisma
RUN npm ci --loglevel=error

# Copy source and build
COPY . .
RUN npm run build

# Verify build output exists
RUN test -f dist/main.js || (echo "ERROR: dist/main.js not found after build" && exit 1)

# Remove devDependencies — native modules stay intact, no recompilation needed
RUN npm prune --omit=dev

# ─────────────────────────────────────────────
# Stage 2: Runner (production image)
# ─────────────────────────────────────────────
FROM node:20-alpine AS runner

RUN addgroup -S appgroup && adduser -S appuser -G appgroup

WORKDIR /app

# Copy pruned production artifacts — no npm install in this stage
COPY --from=builder /app/package*.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/dist ./dist
# Copy locale JSON files needed at runtime
COPY --from=builder /app/src/modules/i18n/locales ./dist/modules/i18n/locales
# Copy startup script
COPY --from=builder /app/scripts/start.sh ./scripts/start.sh

# Ensure scripts are executable
RUN chmod +x ./prisma/deploy.sh ./scripts/start.sh

USER appuser

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
  CMD wget -qO- http://localhost:3000/api/v1/health || exit 1

CMD ["sh", "./scripts/start.sh"]
