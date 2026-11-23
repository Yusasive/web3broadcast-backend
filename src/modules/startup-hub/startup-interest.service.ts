import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PostStatus, StartupInterestStatus } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { paginate, requireActive } from "../../common/utils";
import {
  ConnectionsQueryDto,
  ExpressInterestDto,
  OwnerOutreachDto,
  SendConnectionMessageDto,
} from "./dto/startup-interest.dto";

const userSelect = {
  id: true,
  contributorProfile: { select: { id: true } },
  profile: {
    select: {
      firstName: true,
      lastName: true,
      displayName: true,
      username: true,
      avatarKey: true,
    },
  },
} as const;

@Injectable()
export class StartupInterestService {
  constructor(private prisma: PrismaService) {}

  // ─── Create ──────────────────────────────────────────────────────────────

  async expressInterest(
    listingId: string,
    contributorId: string,
    dto: ExpressInterestDto,
  ) {
    const listing = requireActive(
      await this.prisma.startupListing.findUnique({
        where: { id: listingId },
      }),
      "Startup listing",
    );
    if (listing.status !== PostStatus.PUBLISHED) {
      throw new BadRequestException("Listing is not published");
    }
    if (listing.ownerId === contributorId) {
      throw new BadRequestException(
        "You cannot express interest in your own listing",
      );
    }
    if (dto.roleId) {
      const role = await this.prisma.startupRole.findFirst({
        where: { id: dto.roleId, listingId },
      });
      if (!role) throw new NotFoundException("Role not found");
    }

    const existing = await this.prisma.startupInterest.findFirst({
      where: {
        listingId,
        contributorId,
        status: StartupInterestStatus.PENDING,
      },
    });
    if (existing) {
      throw new BadRequestException(
        "You already have a pending request for this listing",
      );
    }

    return this._create(
      listing.ownerId,
      contributorId,
      listingId,
      dto.roleId,
      "CONTRIBUTOR",
      dto.message,
    );
  }

  async ownerOutreach(
    listingId: string,
    ownerId: string,
    dto: OwnerOutreachDto,
  ) {
    const listing = requireActive(
      await this.prisma.startupListing.findUnique({
        where: { id: listingId },
      }),
      "Startup listing",
    );
    if (listing.ownerId !== ownerId) {
      throw new ForbiddenException("Insufficient permissions");
    }
    if (dto.contributorId === ownerId) {
      throw new BadRequestException("You cannot reach out to yourself");
    }
    if (dto.roleId) {
      const role = await this.prisma.startupRole.findFirst({
        where: { id: dto.roleId, listingId },
      });
      if (!role) throw new NotFoundException("Role not found");
    }
    const contributor = await this.prisma.user.findUnique({
      where: { id: dto.contributorId },
    });
    if (!contributor) throw new NotFoundException("Contributor not found");

    return this._create(
      ownerId,
      dto.contributorId,
      listingId,
      dto.roleId,
      "OWNER",
      dto.message,
    );
  }

  private async _create(
    ownerId: string,
    contributorId: string,
    listingId: string,
    roleId: string | undefined,
    initiatedBy: "CONTRIBUTOR" | "OWNER",
    message?: string,
  ) {
    const conversation = await this.prisma.conversation.create({
      data: {
        participants: {
          createMany: {
            data: [{ userId: ownerId }, { userId: contributorId }],
          },
        },
      },
    });

    const interest = await this.prisma.startupInterest.create({
      data: {
        listingId,
        roleId,
        contributorId,
        initiatedBy,
        message,
        conversationId: conversation.id,
      },
    });

    if (message) {
      await this.prisma.message.create({
        data: {
          conversationId: conversation.id,
          senderId: initiatedBy === "CONTRIBUTOR" ? contributorId : ownerId,
          body: message,
        },
      });
    }

    return interest;
  }

  // ─── List ────────────────────────────────────────────────────────────────

  async getConnections(userId: string, query: ConnectionsQueryDto) {
    const rows = await this.prisma.startupInterest.findMany({
      where: {
        status: {
          in: [StartupInterestStatus.PENDING, StartupInterestStatus.ACCEPTED],
        },
        OR: [{ contributorId: userId }, { listing: { ownerId: userId } }],
      },
      include: {
        listing: {
          select: {
            id: true,
            name: true,
            ownerId: true,
            owner: { select: userSelect },
          },
        },
        role: { select: { id: true, title: true } },
        contributor: { select: userSelect },
        conversation: {
          select: {
            messages: {
              orderBy: { createdAt: "desc" },
              take: 1,
              select: {
                id: true,
                body: true,
                createdAt: true,
                senderId: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const formatted = rows.map((r) => this._formatConnection(r, userId));

    const counts = {
      all: formatted.length,
      pending: formatted.filter((c) => c.direction === "pending").length,
      sent: formatted.filter((c) => c.direction === "sent").length,
      connected: formatted.filter((c) => c.direction === "connected").length,
    };

    let filtered =
      !query.filter || query.filter === "all"
        ? formatted
        : formatted.filter((c) => c.direction === query.filter);

    if (query.search) {
      const q = query.search.toLowerCase();
      filtered = filtered.filter(
        (c) =>
          c.title?.toLowerCase().includes(q) ||
          c.counterpart.name?.toLowerCase().includes(q) ||
          c.listing.name.toLowerCase().includes(q),
      );
    }

    if (query.sortBy === "oldest") {
      filtered = [...filtered].sort(
        (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
      );
    } else if (query.sortBy === "alphabetical") {
      filtered = [...filtered].sort((a, b) =>
        (a.title ?? "").localeCompare(b.title ?? ""),
      );
    }
    // "newest" (default) is already the query's natural order (createdAt desc).

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const start = (page - 1) * limit;
    const paged = filtered.slice(start, start + limit);

    return { ...paginate(paged, filtered.length, query), counts };
  }

  async getConnection(id: string, userId: string) {
    const row = await this.prisma.startupInterest.findUnique({
      where: { id },
      include: {
        listing: {
          select: {
            id: true,
            name: true,
            ownerId: true,
            owner: { select: userSelect },
          },
        },
        role: { select: { id: true, title: true } },
        contributor: { select: userSelect },
        conversation: {
          include: {
            messages: {
              orderBy: { createdAt: "asc" },
              include: {
                sender: {
                  select: {
                    id: true,
                    profile: {
                      select: {
                        firstName: true,
                        lastName: true,
                        displayName: true,
                        username: true,
                        avatarKey: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!row) throw new NotFoundException("Connection not found");
    if (row.contributorId !== userId && row.listing.ownerId !== userId) {
      throw new ForbiddenException("Insufficient permissions");
    }

    const formatted = this._formatConnection(row, userId);
    const messages = (row.conversation?.messages ?? []).map((m) => ({
      id: m.id,
      senderId: m.senderId,
      senderName: this._formatName(m.sender?.profile),
      isMe: m.senderId === userId,
      body: m.body,
      createdAt: m.createdAt,
    }));

    return {
      ...formatted,
      messages,
    };
  }

  async sendMessage(id: string, userId: string, dto: SendConnectionMessageDto) {
    const interest = await this.prisma.startupInterest.findUnique({
      where: { id },
      include: { listing: true },
    });
    if (!interest) throw new NotFoundException("Connection not found");
    if (
      interest.contributorId !== userId &&
      interest.listing.ownerId !== userId
    ) {
      throw new ForbiddenException("Insufficient permissions");
    }

    let conversationId = interest.conversationId;
    if (!conversationId) {
      const conv = await this.prisma.conversation.create({
        data: {
          participants: {
            createMany: {
              data: [
                { userId: interest.listing.ownerId },
                { userId: interest.contributorId },
              ],
            },
          },
        },
      });
      conversationId = conv.id;
      await this.prisma.startupInterest.update({
        where: { id },
        data: { conversationId },
      });
    }

    const message = await this.prisma.message.create({
      data: {
        conversationId,
        senderId: userId,
        body: dto.body,
      },
    });

    return {
      id: message.id,
      conversationId: message.conversationId,
      senderId: message.senderId,
      body: message.body,
      createdAt: message.createdAt,
    };
  }

  private _formatName(
    profile: {
      firstName?: string | null;
      lastName?: string | null;
      displayName?: string | null;
      username?: string | null;
    } | null,
  ) {
    if (!profile) return null;
    return (
      profile.displayName ||
      `${profile.firstName ?? ""} ${profile.lastName ?? ""}`.trim() ||
      profile.username ||
      null
    );
  }

  private _formatConnection(row: any, viewerId: string) {
    const viewerIsOwner = row.listing.ownerId === viewerId;
    const counterpartUser = viewerIsOwner ? row.contributor : row.listing.owner;

    let direction: "pending" | "sent" | "connected";
    if (row.status === "ACCEPTED") {
      direction = "connected";
    } else if (viewerIsOwner) {
      direction = row.initiatedBy === "CONTRIBUTOR" ? "pending" : "sent";
    } else {
      direction = row.initiatedBy === "OWNER" ? "pending" : "sent";
    }

    const counterpartName = this._formatName(counterpartUser.profile) || "User";
    const roleTitle = row.role?.title || "General Collaboration";

    let title = counterpartName;
    let subtitle = "";
    let actionType:
      | "PENDING_RECEIVED"
      | "PENDING_SENT"
      | "CONNECTED_MEMBER"
      | "CONNECTED_OWNER";

    if (direction === "connected" && !viewerIsOwner) {
      title = row.listing.name;
      subtitle = `You joined as ${roleTitle}`;
      actionType = "CONNECTED_MEMBER";
    } else if (direction === "connected" && viewerIsOwner) {
      title = counterpartName;
      subtitle = `Joined ${row.listing.name} as ${roleTitle}`;
      actionType = "CONNECTED_OWNER";
    } else if (direction === "pending") {
      title = counterpartName;
      subtitle = `Interested in ${row.listing.name} — ${roleTitle}`;
      actionType = "PENDING_RECEIVED";
    } else {
      title = counterpartName;
      subtitle = `You reached out about ${row.listing.name} — ${roleTitle}`;
      actionType = "PENDING_SENT";
    }

    const latestMessage = row.conversation?.messages?.[0];
    const snippet = latestMessage?.body || row.message || null;
    const lastMessageAt = latestMessage?.createdAt || row.createdAt;

    return {
      id: row.id,
      status: row.status,
      direction,
      viewerIsOwner,
      title,
      subtitle,
      snippet,
      tag: direction.toUpperCase(),
      actionType,
      counterpart: {
        id: counterpartUser.id,
        name: counterpartName,
        avatarKey: counterpartUser.profile?.avatarKey ?? null,
        contributorProfileId: counterpartUser.contributorProfile?.id ?? null,
      },
      listing: { id: row.listing.id, name: row.listing.name },
      role: row.role ? { id: row.role.id, title: row.role.title } : null,
      roleTitle,
      message: row.message,
      conversationId: row.conversationId,
      createdAt: row.createdAt,
      lastMessageAt,
      respondedAt: row.respondedAt,
    };
  }

  // ─── Respond ─────────────────────────────────────────────────────────────

  async accept(interestId: string, userId: string) {
    const interest = await this._getForResponder(interestId, userId);

    const role = interest.roleId
      ? await this.prisma.startupRole.findUnique({
          where: { id: interest.roleId },
        })
      : null;

    await this.prisma.$transaction([
      this.prisma.startupInterest.update({
        where: { id: interestId },
        data: {
          status: StartupInterestStatus.ACCEPTED,
          respondedAt: new Date(),
        },
      }),
      this.prisma.startupTeamMember.upsert({
        where: {
          listingId_userId: {
            listingId: interest.listingId,
            userId: interest.contributorId,
          },
        },
        update: { role: role?.title ?? "Collaborator" },
        create: {
          listingId: interest.listingId,
          userId: interest.contributorId,
          role: role?.title ?? "Collaborator",
        },
      }),
    ]);

    return { message: "Connection accepted" };
  }

  async decline(interestId: string, userId: string) {
    await this._getForResponder(interestId, userId);
    await this.prisma.startupInterest.update({
      where: { id: interestId },
      data: { status: StartupInterestStatus.DECLINED, respondedAt: new Date() },
    });
    return { message: "Connection declined" };
  }

  async withdraw(interestId: string, userId: string) {
    const interest = await this.prisma.startupInterest.findUnique({
      where: { id: interestId },
      include: { listing: true },
    });
    if (!interest) throw new NotFoundException("Connection not found");

    const initiatorId =
      interest.initiatedBy === "CONTRIBUTOR"
        ? interest.contributorId
        : interest.listing.ownerId;
    if (initiatorId !== userId) {
      throw new ForbiddenException(
        "Only the person who sent this request can withdraw it",
      );
    }
    if (interest.status !== StartupInterestStatus.PENDING) {
      throw new BadRequestException("Only pending requests can be withdrawn");
    }

    await this.prisma.startupInterest.update({
      where: { id: interestId },
      data: {
        status: StartupInterestStatus.WITHDRAWN,
        respondedAt: new Date(),
      },
    });
    return { message: "Request withdrawn" };
  }

  private async _getForResponder(interestId: string, userId: string) {
    const interest = await this.prisma.startupInterest.findUnique({
      where: { id: interestId },
      include: { listing: true },
    });
    if (!interest) throw new NotFoundException("Connection not found");
    if (interest.status !== StartupInterestStatus.PENDING) {
      throw new BadRequestException(
        "Only pending requests can be responded to",
      );
    }

    const responderId =
      interest.initiatedBy === "CONTRIBUTOR"
        ? interest.listing.ownerId
        : interest.contributorId;
    if (responderId !== userId) {
      throw new ForbiddenException(
        "You are not authorized to respond to this request",
      );
    }

    return interest;
  }
}
