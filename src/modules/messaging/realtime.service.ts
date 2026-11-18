import { Injectable, Logger, OnModuleDestroy } from "@nestjs/common";
import type Redis from "ioredis";
import { RedisService } from "../../redis/redis.service";

const CHANNEL = "messaging:events";

type Envelope = { room?: string; user?: string; event: string; data: unknown };
type Deliver = (e: Envelope) => void;

/**
 * Delivers socket events across several server instances through Redis pub/sub.
 * Each instance publishes here and re-emits to its own connected sockets. If Redis
 * is unavailable it falls back to delivering on this instance only.
 */
@Injectable()
export class RealtimeService implements OnModuleDestroy {
  private readonly log = new Logger(RealtimeService.name);
  private sub?: Redis;
  private deliver?: Deliver;

  constructor(private redis: RedisService) {}

  /** The gateway registers how to hand an event to the sockets on this instance. */
  register(deliver: Deliver) {
    this.deliver = deliver;
    if (this.sub) return;
    try {
      this.sub = this.redis.client.duplicate();
      this.sub.on("error", (e) =>
        this.log.warn(`Realtime subscriber error: ${e.message}`),
      );
      this.sub
        .subscribe(CHANNEL)
        .catch((e) => this.log.warn(`Realtime subscribe failed: ${e.message}`));
      this.sub.on("message", (_channel, raw) => {
        try {
          this.deliver?.(JSON.parse(raw) as Envelope);
        } catch {
          // ignore malformed payloads
        }
      });
    } catch (e) {
      this.log.warn(
        `Realtime pub/sub unavailable, using this instance only: ${(e as Error).message}`,
      );
    }
  }

  private async publish(e: Envelope) {
    try {
      const receivers = await this.redis.client.publish(
        CHANNEL,
        JSON.stringify(e),
      );
      if (receivers > 0) return;
    } catch {
      // fall through to local delivery
    }
    this.deliver?.(e);
  }

  toRoom(room: string, event: string, data: unknown) {
    return this.publish({ room, event, data });
  }

  toUser(user: string, event: string, data: unknown) {
    return this.publish({ user, event, data });
  }

  onModuleDestroy() {
    this.sub?.disconnect();
  }
}
