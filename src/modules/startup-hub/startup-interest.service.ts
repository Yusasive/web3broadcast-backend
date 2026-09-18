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
} from "./dto/startup-interest.dto";

const userSelect = {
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
        (a.counterpart.name ?? "").localeCompare(b.counterpart.name ?? ""),
      );
    }
    // "newest" (default) is already the query's natural order (createdAt desc).

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const start = (page - 1) * limit;
    const paged = filtered.slice(start, start + limit);

    return { ...paginate(paged, filtered.length, query), counts };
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

    return {
      id: row.id,
      status: row.status,
      direction,
      viewerIsOwner,
      counterpart: {
        id: counterpartUser.id,
        name: this._formatName(counterpartUser.profile),
        avatarKey: counterpartUser.profile?.avatarKey ?? null,
      },
      listing: { id: row.listing.id, name: row.listing.name },
      role: row.role ? { id: row.role.id, title: row.role.title } : null,
      message: row.message,
      conversationId: row.conversationId,
      createdAt: row.createdAt,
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
        update: { role: role?.title },
        create: {
          listingId: interest.listingId,
          userId: interest.contributorId,
          role: role?.title,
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
