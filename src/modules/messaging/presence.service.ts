import { Injectable } from "@nestjs/common";
import { RedisService } from "../../redis/redis.service";

const TTL_MS = 90_000;
const key = (userId: string) => `presence:${userId}`;

/**
 * Who is connected right now, shared across server instances through Redis.
 * Each open socket is a member of a per-user sorted set scored by when it expires;
 * sockets refresh themselves with a heartbeat, so a crashed server's users go offline on their own.
 * Falls back to this instance's own sockets if Redis is unavailable.
 */
@Injectable()
export class PresenceService {
  private local = new Map<string, Set<string>>();

  constructor(private redis: RedisService) {}

  async connect(userId: string, socketId: string) {
    const set = this.local.get(userId) ?? new Set<string>();
    set.add(socketId);
    this.local.set(userId, set);
    await this.touch(userId, socketId);
  }

  /** Marks the socket as still alive. */
  async touch(userId: string, socketId: string) {
    try {
      const k = key(userId);
      await this.redis.client
        .multi()
        .zadd(k, Date.now() + TTL_MS, socketId)
        .pexpire(k, TTL_MS * 2)
        .exec();
    } catch {
      // local presence still works
    }
  }

  /** Returns true when that was the user's last open connection anywhere. */
  async disconnect(userId: string, socketId: string): Promise<boolean> {
    const set = this.local.get(userId);
    set?.delete(socketId);
    if (set && set.size === 0) this.local.delete(userId);
    try {
      await this.redis.client.zrem(key(userId), socketId);
      await this.redis.client.zremrangebyscore(key(userId), "-inf", Date.now());
      return (await this.redis.client.zcard(key(userId))) === 0;
    } catch {
      return !this.local.has(userId);
    }
  }

  async isOnline(userId: string): Promise<boolean> {
    return (await this.onlineSet([userId])).has(userId);
  }

  /** Which of these people are online (one Redis round trip). */
  async onlineSet(userIds: string[]): Promise<Set<string>> {
    const ids = [...new Set(userIds)];
    const online = new Set<string>();
    if (!ids.length) return online;
    try {
      const now = Date.now();
      const pipe = this.redis.client.pipeline();
      for (const id of ids) {
        pipe.zremrangebyscore(key(id), "-inf", now);
        pipe.zcard(key(id));
      }
      const res = (await pipe.exec()) ?? [];
      ids.forEach((id, i) => {
        const card = Number(res[i * 2 + 1]?.[1] ?? 0);
        if (card > 0) online.add(id);
      });
      return online;
    } catch {
      for (const id of ids)
        if ((this.local.get(id)?.size ?? 0) > 0) online.add(id);
      return online;
    }
  }

  /** Sockets of a user on this instance. */
  localSocketIds(userId: string): string[] {
    return [...(this.local.get(userId) ?? [])];
  }
}
