import { ConfigService } from "@nestjs/config";
import { RedisOptions } from "ioredis";

export interface RedisConnectionOptions {
  url?: string;
  host?: string;
  port?: number;
  password?: string;
  username?: string;
  tls?: RedisOptions["tls"];
  connectTimeout: number;
  maxRetriesPerRequest: number | null;
  keepAlive: number;
  retryStrategy: (times: number) => number | null;
  family: number;
}

export function getRedisConfig(
  configService: ConfigService,
): RedisConnectionOptions {
  const redisUrl = configService.get<string>("REDIS_URL");
  const redisTls = configService.get<string>("REDIS_TLS") === "true";
  const connectTimeout = configService.get<number>(
    "REDIS_CONNECT_TIMEOUT",
    10000,
  );

  const commonOptions: Partial<RedisConnectionOptions> = {
    connectTimeout,
    maxRetriesPerRequest: null,
    keepAlive: 30000,
    family: 4,
    retryStrategy: (times: number) => {
      if (times > 5) return null; // give up after 5 retries — fail fast on bad config
      return Math.min(times * 1000, 5000);
    },
  };

  if (redisUrl) {
    const urlObj = new URL(redisUrl);
    const useTls = urlObj.protocol === "rediss:" || redisTls;

    return {
      ...commonOptions,
      url: redisUrl,
      tls: useTls ? { rejectUnauthorized: false } : undefined,
    } as RedisConnectionOptions;
  }

  return {
    ...commonOptions,
    host: configService.get<string>("REDIS_HOST", "localhost"),
    port: configService.get<number>("REDIS_PORT", 6379),
    username: configService.get<string>("REDIS_USERNAME") || undefined,
    password: configService.get<string>("REDIS_PASSWORD") || undefined,
    tls: redisTls ? { rejectUnauthorized: false } : undefined,
  } as RedisConnectionOptions;
}
