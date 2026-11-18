import {
  BadRequestException,
  Injectable,
  Logger,
  OnModuleInit,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as webpush from "web-push";
import { PrismaService } from "../../prisma/prisma.service";

const MAX_PER_USER = 10;

/** Only real browser push services; stops anyone pointing the server at an internal address. */
const ALLOWED_HOSTS = [
  /(^|\.)fcm\.googleapis\.com$/,
  /(^|\.)android\.googleapis\.com$/,
  /(^|\.)push\.services\.mozilla\.com$/,
  /(^|\.)push\.apple\.com$/,
  /(^|\.)notify\.windows\.com$/,
];

@Injectable()
export class PushService implements OnModuleInit {
  private readonly logger = new Logger(PushService.name);
  private ready = false;

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
  ) {}

  onModuleInit() {
    const pub = this.config.get<string>("VAPID_PUBLIC_KEY");
    const priv = this.config.get<string>("VAPID_PRIVATE_KEY");
    if (!pub || !priv) {
      this.logger.warn("VAPID keys not set; push notifications are off");
      return;
    }
    webpush.setVapidDetails(
      this.config.get<string>(
        "VAPID_SUBJECT",
        "mailto:support@web3broadcast.com",
      ),
      pub,
      priv,
    );
    this.ready = true;
  }

  publicKey() {
    return {
      enabled: this.ready,
      publicKey: this.ready
        ? this.config.get<string>("VAPID_PUBLIC_KEY")
        : null,
    };
  }

  private assertEndpoint(endpoint: string) {
    let u: URL;
    try {
      u = new URL(endpoint);
    } catch {
      throw new BadRequestException("Invalid push endpoint");
    }
    if (
      u.protocol !== "https:" ||
      !ALLOWED_HOSTS.some((r) => r.test(u.hostname))
    ) {
      throw new BadRequestException("Unsupported push service");
    }
  }

  async subscribe(
    userId: string,
    sub: { endpoint: string; p256dh: string; auth: string },
    userAgent?: string,
  ) {
    if (!this.ready)
      throw new BadRequestException("Push notifications are not enabled");
    this.assertEndpoint(sub.endpoint);
    const existing = await this.prisma.pushSubscription.findUnique({
      where: { endpoint: sub.endpoint },
    });
    if (!existing) {
      const count = await this.prisma.pushSubscription.count({
        where: { userId },
      });
      if (count >= MAX_PER_USER) {
        // Drop the oldest so a new device always works.
        const oldest = await this.prisma.pushSubscription.findFirst({
          where: { userId },
          orderBy: { createdAt: "asc" },
        });
        if (oldest)
          await this.prisma.pushSubscription.delete({
            where: { id: oldest.id },
          });
      }
    }
    // The same browser may move between accounts; the endpoint belongs to whoever subscribed last.
    await this.prisma.pushSubscription.upsert({
      where: { endpoint: sub.endpoint },
      create: {
        userId,
        endpoint: sub.endpoint,
        p256dh: sub.p256dh,
        auth: sub.auth,
        userAgent: userAgent?.slice(0, 300),
      },
      update: {
        userId,
        p256dh: sub.p256dh,
        auth: sub.auth,
        userAgent: userAgent?.slice(0, 300),
      },
    });
    return { subscribed: true };
  }

  async unsubscribe(userId: string, endpoint: string) {
    await this.prisma.pushSubscription.deleteMany({
      where: { userId, endpoint },
    });
    return { subscribed: false };
  }

  /** Best effort: never throws into the caller. */
  async send(
    userId: string,
    payload: { title: string; body?: string; link?: string },
  ) {
    if (!this.ready) return;
    const subs = await this.prisma.pushSubscription.findMany({
      where: { userId },
    });
    const body = JSON.stringify({
      title: payload.title,
      body: payload.body ?? "",
      link: payload.link ?? null,
    });
    await Promise.all(
      subs.map(async (s) => {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            body,
            { TTL: 3600 },
          );
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) {
            await this.prisma.pushSubscription
              .delete({ where: { id: s.id } })
              .catch(() => {});
          } else {
            this.logger.warn(`Push failed (${code ?? "error"})`);
          }
        }
      }),
    );
  }
}
