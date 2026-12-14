import { Injectable, NotFoundException, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../../prisma/prisma.service";
import { EmailService } from "../email/email.service";
import { RedisService } from "../../redis/redis.service";
import { SubscribeDto, VALID_CATEGORIES } from "./dto/subscriber.dto";

/** One confirmation email per address per this many seconds. */
const CONFIRM_RESEND_COOLDOWN_S = 600;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class SubscribersService {
  private readonly logger = new Logger(SubscribersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly emailService: EmailService,
    private readonly config: ConfigService,
    private readonly redis: RedisService,
  ) {}

  /**
   * Double opt-in. A new (or returning) address is stored inactive and sent a confirmation link; nothing else is
   * mailed until it's confirmed. The answer is the same whatever the address's state, so this can't be used to
   * learn who is subscribed, and confirmation mails to one address are rate-limited so it can't be used to spam.
   */
  async subscribe(dto: SubscribeDto) {
    const email = dto.email.toLowerCase().trim();
    const categories = dto.categories ?? [...VALID_CATEGORIES];
    const response = {
      message:
        "Check your inbox: we've sent a link to confirm your subscription.",
    };

    const existing = await this.prisma.subscriber.findUnique({
      where: { email },
    });
    if (existing?.isActive) return response;

    const cooldownKey = `subscribe:confirm:${email}`;
    if (await this.redis.get(cooldownKey)) return response;
    await this.redis.set(cooldownKey, "1", CONFIRM_RESEND_COOLDOWN_S);

    const subscriber = existing
      ? await this.prisma.subscriber.update({
          where: { email },
          data: { categories, name: dto.name ?? existing.name },
        })
      : await this.prisma.subscriber.create({
          data: { email, name: dto.name, categories, isActive: false },
        });

    await this.sendConfirmation(
      subscriber.email,
      subscriber.name ?? undefined,
      categories,
      subscriber.token,
      true,
    );
    return response;
  }

  /** Confirms a pending (or re-)subscription from the emailed link. */
  async confirm(token: string) {
    if (!token || !UUID_RE.test(token)) {
      throw new NotFoundException("This confirmation link is invalid");
    }
    const subscriber = await this.prisma.subscriber.findUnique({
      where: { token },
    });
    if (!subscriber) {
      throw new NotFoundException("This confirmation link is invalid");
    }
    if (!subscriber.isActive) {
      await this.prisma.subscriber.update({
        where: { token },
        data: {
          isActive: true,
          unsubscribedAt: null,
          subscribedAt: new Date(),
        },
      });
      await this.sendConfirmation(
        subscriber.email,
        subscriber.name ?? undefined,
        subscriber.categories,
        subscriber.token,
        false,
      );
    }
    return { message: "Your subscription is confirmed. Welcome aboard!" };
  }

  async unsubscribe(token: string) {
    if (!token || !UUID_RE.test(token)) {
      throw new NotFoundException(
        "Subscription not found or already cancelled",
      );
    }
    const subscriber = await this.prisma.subscriber.findUnique({
      where: { token },
    });

    if (!subscriber || !subscriber.isActive) {
      throw new NotFoundException(
        "Subscription not found or already cancelled",
      );
    }

    await this.prisma.subscriber.update({
      where: { token },
      data: { isActive: false, unsubscribedAt: new Date() },
    });

    return { message: "You have been unsubscribed from Web3Broadcast emails." };
  }

  async notifySubscribers(
    category: string,
    title: string,
    description: string,
    path: string,
  ) {
    const subscribers = await this.prisma.subscriber.findMany({
      where: { isActive: true, categories: { has: category } },
      select: { email: true, token: true },
    });

    if (subscribers.length === 0) return;

    const frontendUrl = this.config.get<string>(
      "FRONTEND_URL",
      "http://localhost:5173",
    );
    const apiUrl = this.config.get<string>("API_URL", "http://localhost:3000");
    const link = `${frontendUrl}${path}`;

    await Promise.allSettled(
      subscribers.map((s) =>
        this.emailService.sendSubscriberNotificationEmail(
          s.email,
          category,
          title,
          description,
          link,
          `${apiUrl}/api/v1/subscribers/unsubscribe?token=${s.token}`,
        ),
      ),
    );

    this.logger.log(
      `Subscriber notifications queued: category=${category} count=${subscribers.length}`,
    );
  }

  private async sendConfirmation(
    email: string,
    name: string | undefined,
    categories: string[],
    token: string,
    pending: boolean,
  ) {
    const apiUrl = this.config.get<string>("API_URL", "http://localhost:3000");
    const unsubscribeUrl = `${apiUrl}/api/v1/subscribers/unsubscribe?token=${token}`;
    const confirmUrl = pending
      ? `${apiUrl}/api/v1/subscribers/confirm?token=${token}`
      : undefined;
    await this.emailService.sendSubscriptionConfirmationEmail(
      email,
      name,
      categories,
      unsubscribeUrl,
      confirmUrl,
    );
  }
}
