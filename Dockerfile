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

# Install dependencies (including devDependencies for build)
COPY package*.json ./
RUN npm ci

# Copy source
COPY . .

# Generate Prisma client
RUN npx prisma generate

# Build NestJS
RUN npm run build

# Verify build output exists
RUN test -f dist/main.js || (echo "ERROR: dist/main.js not found after build" && exit 1)

# ─────────────────────────────────────────────
# Stage 2: Runner (production image)
# ─────────────────────────────────────────────
FROM node:20-alpine AS runner

RUN addgroup -S appgroup && adduser -S appuser -G appgroup

WORKDIR /app

# Install only production dependencies directly (avoids baking devDeps into image)
# HUSKY=0 prevents the prepare script from invoking husky (a devDep not present here)
ENV HUSKY=0
COPY --from=builder /app/package*.json ./
RUN npm ci --omit=dev

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/prisma ./prisma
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
