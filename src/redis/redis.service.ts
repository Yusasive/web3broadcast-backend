import { Injectable, OnModuleDestroy, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import Redis from "ioredis";
import { getRedisConfig } from "./redis.utils";

@Injectable()
export class RedisService implements OnModuleDestroy {
  public readonly client: Redis;
  private readonly logger = new Logger(RedisService.name);

  constructor(private configService: ConfigService) {
    const config = getRedisConfig(this.configService);

    const maskedUrl = config.url
      ? config.url.replace(/:[^:@]+@/, ":****@")
      : `${config.host}:${config.port}`;
    this.logger.log(`Connecting to ${maskedUrl}...`);
    this.logger.log(
      `Config: TLS=${!!config.tls}, Family=${config.family}, MaxRetries=null`,
    );

    this.client = config.url
      ? new Redis(config.url, {
          tls: config.tls,
          connectTimeout: config.connectTimeout,
          maxRetriesPerRequest: config.maxRetriesPerRequest,
          keepAlive: config.keepAlive,
          retryStrategy: config.retryStrategy,
          family: config.family,
        })
      : new Redis({
          host: config.host,
          port: config.port,
          password: config.password,
          username: config.username,
          tls: config.tls,
          connectTimeout: config.connectTimeout,
          maxRetriesPerRequest: config.maxRetriesPerRequest,
          keepAlive: config.keepAlive,
          retryStrategy: config.retryStrategy,
          family: config.family,
        });

    this.client.on("error", (error) => {
      this.logger.error("Error:", error);
    });

    this.client.on("connect", () => {
      this.logger.log("Connected to server (TCP established)");
    });

    this.client.on("ready", () => {
      this.logger.log("Ready to accept commands");
    });

    this.client.on("reconnecting", (delay: number) => {
      this.logger.log(`Reconnecting in ${delay}ms...`);
    });

    this.client.on("close", () => {
      this.logger.warn("Connection closed");
    });

    this.client.on("end", () => {
      this.logger.error("Connection ended permanently");
    });
  }

  async onModuleDestroy() {
    await this.client.quit();
  }

  // ── Cache helpers ──

  async get(key: string): Promise<string | null> {
    return this.client.get(key);
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (ttlSeconds) {
      await this.client.set(key, value, "EX", ttlSeconds);
    } else {
      await this.client.set(key, value);
    }
  }

  async del(key: string): Promise<void> {
    await this.client.del(key);
  }

  async delPattern(pattern: string): Promise<void> {
    let cursor = "0";
    do {
      const [nextCursor, keys] = await this.client.scan(
        cursor,
        "MATCH",
        pattern,
        "COUNT",
        100,
      );
      cursor = nextCursor;
      if (keys.length > 0) {
        await this.client.del(...keys);
      }
    } while (cursor !== "0");
  }

  async getJson<T>(key: string): Promise<T | null> {
    const value = await this.get(key);
    if (!value) return null;
    return JSON.parse(value) as T;
  }

  async setJson<T>(key: string, value: T, ttlSeconds?: number): Promise<void> {
    await this.set(key, JSON.stringify(value), ttlSeconds);
  }

  // ── Token blacklist ──

  async blacklistToken(jti: string, expiresInSeconds: number): Promise<void> {
    await this.set(`bl:${jti}`, "1", expiresInSeconds);
  }

  async isTokenBlacklisted(jti: string): Promise<boolean> {
    const result = await this.get(`bl:${jti}`);
    return result !== null;
  }
}
