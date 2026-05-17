import { Injectable, NestMiddleware, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Request, Response, NextFunction } from "express";

const CHAOS_SKIP_PATHS = ["/health", "/api/docs", "/api/v1/health"];
const INJECTABLE_STATUS_CODES = [500, 502, 503, 504];

@Injectable()
export class ChaosMiddleware implements NestMiddleware {
  private readonly logger = new Logger(ChaosMiddleware.name);
  private readonly enabled: boolean;
  private readonly minLatencyMs: number;
  private readonly maxLatencyMs: number;
  private readonly errorRate: number;

  constructor(private readonly configService: ConfigService) {
    const env = this.configService.get<string>("NODE_ENV", "development");
    this.enabled =
      env !== "production" &&
      this.configService.get<string>("CHAOS_ENABLED", "false") === "true";

    this.minLatencyMs = this.configService.get<number>(
      "CHAOS_MIN_LATENCY_MS",
      0,
    );
    this.maxLatencyMs = this.configService.get<number>(
      "CHAOS_MAX_LATENCY_MS",
      500,
    );
    this.errorRate = Math.min(
      1,
      Math.max(
        0,
        this.configService.get<number>("CHAOS_ERROR_RATE", 0.05),
      ),
    );

    if (this.enabled) {
      this.logger.warn(
        `[CHAOS] Active — latency=${this.minLatencyMs}–${this.maxLatencyMs}ms errorRate=${(this.errorRate * 100).toFixed(0)}%`,
      );
    }
  }

  async use(req: Request, res: Response, next: NextFunction): Promise<void> {
    if (!this.enabled) return next();

    if (CHAOS_SKIP_PATHS.some((p) => req.path.startsWith(p))) {
      return next();
    }

    // Latency injection
    const range = this.maxLatencyMs - this.minLatencyMs;
    if (range > 0 || this.minLatencyMs > 0) {
      const delay =
        this.minLatencyMs + Math.floor(Math.random() * (range + 1));
      if (delay > 0) {
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }

    // Error injection
    if (Math.random() < this.errorRate) {
      const statusCode =
        INJECTABLE_STATUS_CODES[
          Math.floor(Math.random() * INJECTABLE_STATUS_CODES.length)
        ];
      this.logger.warn(
        `[CHAOS] Injecting HTTP ${statusCode} on ${req.method} ${req.path}`,
      );
      res.status(statusCode).json({
        statusCode,
        message: "Chaos: simulated service failure",
        chaos: true,
        timestamp: new Date().toISOString(),
      });
      return;
    }

    next();
  }
}
