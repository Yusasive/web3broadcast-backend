import { ConfigService } from "@nestjs/config";

export interface RedisConnectionOptions {
  host: string;
  port: number;
  password?: string;
  username?: string;
  tls?: { rejectUnauthorized: boolean };
  connectTimeout: number;
  maxRetriesPerRequest?: number | null;
  keepAlive?: number;
  retryStrategy?: (times: number) => number | null;
  family?: number;
}

export function getRedisConfig(
  configService: ConfigService,
): RedisConnectionOptions {
  const redisUrl = configService.get<string>("REDIS_URL");
  const connectTimeout = configService.get<number>(
    "REDIS_CONNECT_TIMEOUT",
    10000,
  );

  const commonOptions: Partial<RedisConnectionOptions> = {
    connectTimeout,
    maxRetriesPerRequest: null, // Allow infinite retries to prevent MaxRetriesPerRequestError
    keepAlive: 30000,
    family: 0, // IPv4 or IPv6 auto-selection
    retryStrategy: (times: number) => {
      // Reconnect after 1s, 2s, 5s, 10s, 30s, then every 30s
      const delay = Math.min(times * 1000, 30000);
      return delay;
    },
  };

  if (redisUrl) {
    const url = new URL(redisUrl);
    const tls =
      url.protocol === "rediss:" ? { rejectUnauthorized: false } : undefined;

    return {
      ...commonOptions,
      host: url.hostname,
      port: parseInt(url.port || "6379", 10),
      username: url.username || undefined,
      password: url.password ? decodeURIComponent(url.password) : undefined,
      tls,
    } as RedisConnectionOptions;
  }

  return {
    ...commonOptions,
    host: configService.get<string>("REDIS_HOST", "localhost"),
    port: configService.get<number>("REDIS_PORT", 6379),
    password: configService.get<string>("REDIS_PASSWORD") || undefined,
  } as RedisConnectionOptions;
}
