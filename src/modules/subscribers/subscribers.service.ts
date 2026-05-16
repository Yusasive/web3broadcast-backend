import {
  Injectable,
  ConflictException,
  NotFoundException,
  Logger,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../../prisma/prisma.service";
import { EmailService } from "../email/email.service";
import { SubscribeDto, VALID_CATEGORIES } from "./dto/subscriber.dto";

@Injectable()
export class SubscribersService {
  private readonly logger = new Logger(SubscribersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly emailService: EmailService,
    private readonly config: ConfigService,
  ) {}

  async subscribe(dto: SubscribeDto) {
    const email = dto.email.toLowerCase().trim();
    const categories = dto.categories ?? [...VALID_CATEGORIES];

    const existing = await this.prisma.subscriber.findUnique({
      where: { email },
    });

    if (existing) {
      if (existing.isActive) {
        throw new ConflictException("This email is already subscribed");
      }
      // Re-subscribe
      const updated = await this.prisma.subscriber.update({
        where: { email },
        data: { isActive: true, categories, unsubscribedAt: null },
      });
      await this.sendConfirmation(
        updated.email,
        updated.name ?? undefined,
        categories,
        updated.token,
      );
      return {
        message: "You have been re-subscribed to Web3Broadcast updates.",
      };
    }

    const subscriber = await this.prisma.subscriber.create({
      data: { email, name: dto.name, categories },
    });

    await this.sendConfirmation(
      subscriber.email,
      subscriber.name ?? undefined,
      categories,
      subscriber.token,
    );
    return {
      message: "Subscribed successfully. Check your email for confirmation.",
    };
  }

  async unsubscribe(token: string) {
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
  ) {
    const apiUrl = this.config.get<string>("API_URL", "http://localhost:3000");
    const unsubscribeUrl = `${apiUrl}/api/v1/subscribers/unsubscribe?token=${token}`;
    await this.emailService.sendSubscriptionConfirmationEmail(
      email,
      name,
      categories,
      unsubscribeUrl,
    );
  }
}
