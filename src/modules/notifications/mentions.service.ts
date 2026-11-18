import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { NotificationsService } from "./notifications.service";

const MAX_MENTIONS = 5;
const HOURLY_LIMIT = 3;

/**
 * Turns `@project-slug` in comments and articles into PROJECT_MENTION
 * notifications for that project's owner. Capped and rate limited so it can't be used to spam.
 */
@Injectable()
export class MentionsService {
  private readonly logger = new Logger(MentionsService.name);

  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
    private notifications: NotificationsService,
  ) {}

  extract(text: string): string[] {
    const found = new Set<string>();
    for (const m of text.matchAll(/(?:^|[^\w@])@([a-z0-9][a-z0-9-]{1,60})/gi)) {
      found.add(m[1].toLowerCase());
      if (found.size >= MAX_MENTIONS) break;
    }
    return [...found];
  }

  /** Best effort; failures never reach the caller. */
  async notifyProjectMentions(args: {
    text: string;
    authorId: string;
    source: "COMMENT" | "ARTICLE";
    title: string;
    link: Record<string, unknown>;
    anonymous?: boolean;
  }) {
    try {
      const slugs = this.extract(args.text);
      if (!slugs.length) return;

      const projects = await this.prisma.project.findMany({
        where: { slug: { in: slugs }, deletedAt: null, status: "PUBLISHED" },
        select: { id: true, name: true, slug: true, ownerId: true },
      });
      const author = await this.prisma.user.findUnique({
        where: { id: args.authorId },
        select: { profile: { select: { displayName: true } } },
      });
      const who = args.anonymous
        ? "Someone"
        : (author?.profile?.displayName ?? "Someone");

      for (const p of projects) {
        if (p.ownerId === args.authorId) continue;
        const blocked = await this.prisma.userBlock.findFirst({
          where: { blockerId: p.ownerId, blockedId: args.authorId },
          select: { id: true },
        });
        if (blocked) continue;

        const key = `mention:${args.authorId}:${p.ownerId}`;
        const count = await this.redis.client.incr(key);
        if (count === 1) await this.redis.client.expire(key, 3600);
        if (count > HOURLY_LIMIT) continue;

        await this.notifications.notify(
          p.ownerId,
          "PROJECT_MENTION",
          `${p.name} was mentioned`,
          `${who} mentioned ${p.name} in ${args.source === "COMMENT" ? "a comment on" : "the article"} "${args.title}"`,
          { projectId: p.id, ...args.link },
        );
      }
    } catch (e) {
      this.logger.warn(`Mention handling failed: ${(e as Error).message}`);
    }
  }
}
