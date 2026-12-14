import { Injectable, NestMiddleware, Logger } from "@nestjs/common";
import { Request, Response, NextFunction } from "express";
import { createHash } from "crypto";
import { RedisService } from "../../redis/redis.service";

const IDEMPOTENCY_HEADER = "x-idempotency-key";
const TTL_SECONDS = 86_400; // 24 hours
const KEY_REGEX = /^[a-zA-Z0-9\-_]{8,128}$/;
/** Responses that carry credentials are never cached or replayed. */
const NEVER_CACHE = /\/(auth|settings\/email)(\/|$)/i;

interface CachedResponse {
  statusCode: number;
  body: unknown;
}

@Injectable()
export class IdempotencyMiddleware implements NestMiddleware {
  private readonly logger = new Logger(IdempotencyMiddleware.name);

  constructor(private readonly redis: RedisService) {}

  async use(req: Request, res: Response, next: NextFunction): Promise<void> {
    if (!["POST", "PUT", "PATCH"].includes(req.method)) {
      return next();
    }

    const rawKey = req.headers[IDEMPOTENCY_HEADER] as string | undefined;
    if (!rawKey) return next();
    if (NEVER_CACHE.test((req.originalUrl ?? "").split("?")[0])) return next();

    if (!KEY_REGEX.test(rawKey)) {
      res.status(400).json({
        statusCode: 400,
        message:
          "X-Idempotency-Key must be 8–128 characters: letters, numbers, hyphens, underscores",
        error: "Bad Request",
      });
      return;
    }

    // Scope the key to the caller (their bearer token, else their IP) and the exact route, so a key chosen by
    // one client can never replay another client's response.
    const caller =
      (req.headers.authorization as string | undefined) || `ip:${req.ip}`;
    const scope = createHash("sha256")
      .update(`${caller}|${req.method}|${req.originalUrl}`)
      .digest("hex");
    const cacheKey = `idmp:${scope}:${rawKey}`;

    try {
      const cached = await this.redis.getJson<CachedResponse>(cacheKey);
      if (cached) {
        res.setHeader("X-Idempotency-Replayed", "true");
        res.status(cached.statusCode).json(cached.body);
        return;
      }
    } catch {
      // Redis unavailable — pass through without idempotency protection
      return next();
    }

    const originalJson = res.json.bind(res);
    res.json = (body: unknown) => {
      const statusCode = res.statusCode ?? 200;
      // Only successful results are replayed; a client can retry after a 4xx with the same key.
      if (statusCode >= 200 && statusCode < 300) {
        this.redis
          .setJson<CachedResponse>(cacheKey, { statusCode, body }, TTL_SECONDS)
          .catch((err) =>
            this.logger.error(
              `Failed to cache idempotent response for key ${rawKey}: ${err.message}`,
            ),
          );
      }
      return originalJson(body);
    };

    next();
  }
}
