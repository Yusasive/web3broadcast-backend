import { Injectable } from "@nestjs/common";
import { RedisService } from "../../redis/redis.service";

interface StorageRecord {
  totalHits: number;
  timeToExpire: number;
  isBlocked: boolean;
  timeToBlockExpire: number;
}

@Injectable()
export class RedisThrottlerStorage {
  constructor(private readonly redis: RedisService) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<StorageRecord> {
    const hitKey = `throttle:${throttlerName}:${key}`;
    const blockKey = `throttle:block:${throttlerName}:${key}`;

    // Check active block
    const blockTtl = await this.redis.client.pttl(blockKey);
    if (blockTtl > 0) {
      return {
        totalHits: limit + 1,
        timeToExpire: 0,
        isBlocked: true,
        timeToBlockExpire: blockTtl,
      };
    }

    const pipe = this.redis.client.pipeline();
    pipe.incr(hitKey);
    pipe.pttl(hitKey);
    const results = await pipe.exec();

    const totalHits = (results?.[0]?.[1] as number) ?? 1;
    let timeToExpire = (results?.[1]?.[1] as number) ?? -1;

    if (timeToExpire <= 0) {
      await this.redis.client.pexpire(hitKey, ttl);
      timeToExpire = ttl;
    }

    if (totalHits > limit && blockDuration > 0) {
      await this.redis.client.set(blockKey, "1", "PX", blockDuration);
      return {
        totalHits,
        timeToExpire,
        isBlocked: true,
        timeToBlockExpire: blockDuration,
      };
    }

    return {
      totalHits,
      timeToExpire,
      isBlocked: false,
      timeToBlockExpire: 0,
    };
  }
}
