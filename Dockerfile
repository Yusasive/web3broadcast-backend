# ─────────────────────────────────────────────
# Stage 1: Builder
# ─────────────────────────────────────────────
FROM node:20-alpine AS builder

WORKDIR /app

# Skip Puppeteer's Chromium download — Alpine (musl) is incompatible with the
# glibc-based Chrome binary, and Chromium is not needed during the build phase.
ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true

# Install dependencies (including devDependencies for build)
COPY package*.json ./
RUN npm ci

# Copy source
COPY . .

# Generate Prisma client
RUN npx prisma generate

# Build NestJS
RUN npm run build

# ─────────────────────────────────────────────
# Stage 2: Runner (production image)
# ─────────────────────────────────────────────
FROM node:20-alpine AS runner

RUN addgroup -S appgroup && adduser -S appuser -G appgroup

WORKDIR /app

# Copy only what's needed at runtime
COPY --from=builder /app/package*.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/prisma ./prisma
# Copy locale JSON files needed at runtime
COPY --from=builder /app/src/modules/i18n/locales ./dist/modules/i18n/locales

# Remove devDependencies to shrink image
RUN npm prune --production

USER appuser

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
  CMD wget -qO- http://localhost:3000/api/v1/health || exit 1

CMD ["node", "dist/main.js"]
