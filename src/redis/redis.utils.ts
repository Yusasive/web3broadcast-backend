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
  const rejectUnauthorized =
    configService.get<string>("REDIS_TLS_REJECT_UNAUTHORIZED") !== "false";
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
      if (times > 20) return null; // give up after 20 retries (~2 min total)
      return Math.min(times * 500, 5000);
    },
  };

  if (redisUrl) {
    const urlObj = new URL(redisUrl);
    const useTls = urlObj.protocol === "rediss:" || redisTls;

    return {
      ...commonOptions,
      url: redisUrl,
      tls: useTls ? { rejectUnauthorized } : undefined,
    } as RedisConnectionOptions;
  }

  return {
    ...commonOptions,
    host: configService.get<string>("REDIS_HOST", "localhost"),
    port: configService.get<number>("REDIS_PORT", 6379),
    username: configService.get<string>("REDIS_USERNAME") || undefined,
    password: configService.get<string>("REDIS_PASSWORD") || undefined,
    tls: redisTls ? { rejectUnauthorized } : undefined,
  } as RedisConnectionOptions;
}
