import { Injectable, NestMiddleware, Logger } from "@nestjs/common";
import { Request, Response, NextFunction } from "express";
import { RedisService } from "../../redis/redis.service";

const IDEMPOTENCY_HEADER = "x-idempotency-key";
const TTL_SECONDS = 86_400; // 24 hours
const KEY_REGEX = /^[a-zA-Z0-9\-_]{8,128}$/;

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

    if (!KEY_REGEX.test(rawKey)) {
      res.status(400).json({
        statusCode: 400,
        message:
          "X-Idempotency-Key must be 8–128 characters: letters, numbers, hyphens, underscores",
        error: "Bad Request",
      });
      return;
    }

    const cacheKey = `idmp:${rawKey}`;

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
      if (statusCode < 500) {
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
