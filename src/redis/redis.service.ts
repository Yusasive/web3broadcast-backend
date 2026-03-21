import { Injectable, OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import Redis from "ioredis";

@Injectable()
export class RedisService implements OnModuleDestroy {
  public readonly client: Redis;

  constructor(private configService: ConfigService) {
    const redisUrl = this.configService.get<string>("REDIS_URL");
    this.client = redisUrl
      ? new Redis(redisUrl, { maxRetriesPerRequest: null })
      : new Redis({
          host: this.configService.get<string>("REDIS_HOST", "localhost"),
          port: this.configService.get<number>("REDIS_PORT", 6379),
          password:
            this.configService.get<string>("REDIS_PASSWORD") || undefined,
          maxRetriesPerRequest: null,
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
    const keys = await this.client.keys(pattern);
    if (keys.length > 0) {
      await this.client.del(...keys);
    }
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
