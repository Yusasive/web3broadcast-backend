import { Injectable, OnModuleDestroy, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import Redis from "ioredis";
import { getRedisConfig } from "./redis.utils";

@Injectable()
export class RedisService implements OnModuleDestroy {
  public readonly client: Redis;
  private readonly logger = new Logger(RedisService.name);
  private _isReady = false;
  private _isShuttingDown = false;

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
      this._isReady = true;
      this.logger.log("Ready to accept commands");
    });

    this.client.on("reconnecting", (delay: number) => {
      this._isReady = false;
      this.logger.log(`Reconnecting in ${delay}ms...`);
    });

    this.client.on("close", () => {
      this._isReady = false;
      if (!this._isShuttingDown) {
        this.logger.warn("Connection closed");
      }
    });

    this.client.on("end", () => {
      this._isReady = false;
      if (!this._isShuttingDown) {
        this.logger.error("Connection ended permanently");
      } else {
        this.logger.log("Connection closed (shutdown)");
      }
    });
  }

  get isHealthy(): boolean {
    return this._isReady;
  }

  async onModuleDestroy() {
    this._isShuttingDown = true;
    await this.client.quit();
  }

  async get(key: string): Promise<string | null> {
    try {
      return await this.client.get(key);
    } catch (err) {
      this.logger.warn(`get("${key}") failed, returning null: ${err.message}`);
      return null;
    }
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    try {
      if (ttlSeconds) {
        await this.client.set(key, value, "EX", ttlSeconds);
      } else {
        await this.client.set(key, value);
      }
    } catch (err) {
      this.logger.warn(`set("${key}") failed, skipping: ${err.message}`);
    }
  }

  async del(key: string): Promise<void> {
    try {
      await this.client.del(key);
    } catch (err) {
      this.logger.warn(`del("${key}") failed, skipping: ${err.message}`);
    }
  }

  async delPattern(pattern: string): Promise<void> {
    let cursor = "0";
    try {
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
    } catch (err) {
      this.logger.error(
        `delPattern failed mid-scan for pattern "${pattern}"`,
        err,
      );
    }
  }

  async getJson<T>(key: string): Promise<T | null> {
    const value = await this.get(key);
    if (!value) return null;
    try {
      return JSON.parse(value) as T;
    } catch {
      this.logger.warn(`getJson("${key}") parse failed, returning null`);
      return null;
    }
  }

  async setJson<T>(key: string, value: T, ttlSeconds?: number): Promise<void> {
    await this.set(key, JSON.stringify(value), ttlSeconds);
  }

  /**
   * Revokes an access token. `reason` is kept so the client can be told why (e.g. SIGNED_IN_ELSEWHERE).
   */
  async blacklistToken(
    jti: string,
    expiresInSeconds: number,
    reason = "REVOKED",
  ): Promise<void> {
    try {
      await this.client.set(`bl:${jti}`, reason, "EX", expiresInSeconds);
    } catch (err) {
      this.logger.error(`blacklistToken failed for jti=${jti}: ${err.message}`);
      throw err;
    }
  }

  /** Why a token was revoked, or null if it wasn't (or Redis can't say). */
  async getRevocationReason(jti: string): Promise<string | null> {
    try {
      return await this.client.get(`bl:${jti}`);
    } catch {
      return null;
    }
  }

  async isTokenBlacklisted(jti: string): Promise<boolean> {
    try {
      const result = await this.client.get(`bl:${jti}`);
      return result !== null;
    } catch (err) {
      // Fail closed: deny access when we can't verify the blacklist
      this.logger.error(
        `isTokenBlacklisted failed for jti=${jti}, denying: ${err.message}`,
      );
      return true;
    }
  }
}
