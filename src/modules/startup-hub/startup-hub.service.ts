import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PostStatus, Prisma, StartupStage } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import {
  generateUniqueSlug,
  paginate,
  requireActive,
} from "../../common/utils";
import {
  AddStartupTeamMemberDto,
  CreateListingDto,
  ListingQueryDto,
  MyListingsQueryDto,
  SetTeamCompleteDto,
  StartupRoleInputDto,
  UpdateListingDto,
  UpdateStartupRoleDto,
} from "./dto/startup-hub.dto";

@Injectable()
export class StartupHubService {
  constructor(private prisma: PrismaService) {}

  private readonly ownerSelect = {
    include: {
      profile: {
        select: {
          firstName: true,
          lastName: true,
          displayName: true,
          username: true,
          avatarKey: true,
          country: true,
        },
      },
    },
  } as const;

  private readonly memberSelect = {
    select: {
      id: true,
      role: true,
      joinedAt: true,
      user: {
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
  } as const;

  private readonly listingInclude = {
    owner: this.ownerSelect,
    roles: {
      orderBy: { createdAt: "asc" as const },
      include: {
        _count: {
          select: { interests: { where: { status: "PENDING" as const } } },
        },
      },
    },
    teamMembers: this.memberSelect,
  } as const;

  private async assertOwner(listingId: string, userId: string) {
    const listing = requireActive(
      await this.prisma.startupListing.findUnique({
        where: { id: listingId },
      }),
      "Startup listing",
    );
    if (listing.ownerId !== userId) {
      throw new ForbiddenException("Insufficient permissions");
    }
    return listing;
  }

  // ─── Discover ────────────────────────────────────────────────────────────

  async findAll(query: ListingQueryDto) {
    const where: Prisma.StartupListingWhereInput = {
      deletedAt: null,
      status: PostStatus.PUBLISHED,
    };

    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: "insensitive" } },
        { shortDescription: { contains: query.search, mode: "insensitive" } },
        { category: { contains: query.search, mode: "insensitive" } },
        {
          roles: {
            some: { title: { contains: query.search, mode: "insensitive" } },
          },
        },
      ];
    }
    if (query.category) {
      where.category = { in: query.category.split(",").map((c) => c.trim()) };
    }
    if (query.stage) {
      where.stage = {
        in: query.stage
          .split(",")
          .map((s) => s.trim().toUpperCase()) as StartupStage[],
      };
    }
    if (query.fundingStatus) {
      where.fundingStatus = {
        in: query.fundingStatus.split(",").map((f) => f.trim()),
      };
    }
    if (query.country) {
      where.owner = {
        profile: { country: { contains: query.country, mode: "insensitive" } },
      };
    }

    const orderBy: Prisma.StartupListingOrderByWithRelationInput =
      query.sortBy === "alphabetical"
        ? { name: "asc" }
        : query.sortBy === "most_interest"
          ? { interests: { _count: "desc" } }
          : { createdAt: "desc" };

    const [items, total] = await Promise.all([
      this.prisma.startupListing.findMany({
        where,
        include: this.listingInclude,
        orderBy,
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.startupListing.count({ where }),
    ]);

    return paginate(
      items.map((l) => this._formatListing(l)),
      total,
      query,
    );
  }

  async findOne(id: string) {
    const listing = await this.prisma.startupListing.findFirst({
      where: { id, deletedAt: null, status: PostStatus.PUBLISHED },
      include: this.listingInclude,
    });
    if (!listing) throw new NotFoundException("Startup listing not found");
    return this._formatListing(listing);
  }

  // ─── My Listings ─────────────────────────────────────────────────────────

  async getMyListings(userId: string, query: MyListingsQueryDto) {
    const ownedWhere: Prisma.StartupListingWhereInput = {
      ownerId: userId,
      deletedAt: null,
    };
    const memberWhere: Prisma.StartupListingWhereInput = {
      deletedAt: null,
      teamMembers: { some: { userId } },
    };

    const [ownedCount, memberCount, totalInterestReceived] = await Promise.all([
      this.prisma.startupListing.count({ where: ownedWhere }),
      this.prisma.startupListing.count({ where: memberWhere }),
      this.prisma.startupInterest.count({
        where: { listing: { ownerId: userId }, initiatedBy: "CONTRIBUTOR" },
      }),
    ]);

    let where: Prisma.StartupListingWhereInput;
    if (query.filter === "owned") where = ownedWhere;
    else if (query.filter === "member") where = memberWhere;
    else where = { OR: [ownedWhere, memberWhere] };

    if (query.search) {
      where = {
        AND: [where, { name: { contains: query.search, mode: "insensitive" } }],
      };
    }

    const orderBy: Prisma.StartupListingOrderByWithRelationInput =
      query.sortBy === "alphabetical"
        ? { name: "asc" }
        : query.sortBy === "most_interest"
          ? { interests: { _count: "desc" } }
          : { createdAt: "desc" };

    const [items, total] = await Promise.all([
      this.prisma.startupListing.findMany({
        where,
        include: this.listingInclude,
        orderBy,
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.startupListing.count({ where }),
    ]);

    return {
      ...paginate(
        items.map((l) => ({
          ...this._formatListing(l),
          isOwner: l.ownerId === userId,
        })),
        total,
        query,
      ),
      stats: { ownedCount, memberCount, totalInterestReceived },
    };
  }

  async getMyListingDetail(id: string, userId: string) {
    const listing = await this.prisma.startupListing.findFirst({
      where: { id, deletedAt: null },
      include: this.listingInclude,
    });
    if (!listing) throw new NotFoundException("Startup listing not found");

    const isOwner = listing.ownerId === userId;
    const isMember = listing.teamMembers.some((m) => m.user.id === userId);
    if (!isOwner && !isMember) {
      throw new ForbiddenException("Insufficient permissions");
    }

    const pendingInterests = isOwner
      ? await this.prisma.startupInterest.findMany({
          where: {
            listingId: id,
            status: "PENDING",
            initiatedBy: "CONTRIBUTOR",
          },
          include: {
            contributor: {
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
            role: { select: { id: true, title: true } },
          },
          orderBy: { createdAt: "desc" },
        })
      : [];

    return {
      ...this._formatListing(listing),
      isOwner,
      pendingInterests: pendingInterests.map((i) => ({
        id: i.id,
        contributor: {
          id: i.contributor.id,
          name:
            i.contributor.profile?.displayName ||
            `${i.contributor.profile?.firstName ?? ""} ${i.contributor.profile?.lastName ?? ""}`.trim() ||
            i.contributor.profile?.username ||
            null,
          avatarKey: i.contributor.profile?.avatarKey ?? null,
        },
        role: i.role ? { id: i.role.id, title: i.role.title } : null,
        message: i.message,
        createdAt: i.createdAt,
      })),
    };
  }

  // ─── Mutations ───────────────────────────────────────────────────────────

  async create(ownerId: string, dto: CreateListingDto) {
    const slug = await generateUniqueSlug(dto.name, (s) =>
      this.prisma.startupListing.findUnique({ where: { slug: s } }),
    );

    const listing = await this.prisma.startupListing.create({
      data: {
        ownerId,
        name: dto.name,
        slug,
        category: dto.category,
        shortDescription: dto.shortDescription,
        problemStatement: dto.problemStatement,
        proposedSolution: dto.proposedSolution,
        stage: dto.stage,
        websiteUrl: dto.websiteUrl,
        githubUrl: dto.githubUrl,
        gitbookUrl: dto.gitbookUrl,
        figmaUrl: dto.figmaUrl,
        testnetUrl: dto.testnetUrl,
        pitchVideoKey: dto.pitchVideoKey,
        pitchVideoUrl: dto.pitchVideoUrl,
        teamStatus: dto.teamStatus,
        teamSize: dto.teamSize,
        fundingStatus: dto.fundingStatus,
        tokenStatus: dto.tokenStatus,
        compensationModel: dto.compensationModel ?? [],
        timeCommitment: dto.timeCommitment,
        socialLinks: dto.socialLinks ?? {},
        status: dto.status ?? PostStatus.DRAFT,
        publishedAt: dto.status === PostStatus.PUBLISHED ? new Date() : null,
        roles: dto.roles?.length
          ? {
              createMany: {
                data: dto.roles.map((r: StartupRoleInputDto) => ({
                  title: r.title,
                  experienceLevel: r.experienceLevel,
                  employmentType: r.employmentType,
                  compensation: r.compensation,
                  openings: r.openings ?? 1,
                })),
              },
            }
          : undefined,
      },
      include: this.listingInclude,
    });

    return this._formatListing(listing);
  }

  async update(id: string, userId: string, dto: UpdateListingDto) {
    await this.assertOwner(id, userId);

    const existing = await this.prisma.startupListing.findUniqueOrThrow({
      where: { id },
    });

    const updated = await this.prisma.startupListing.update({
      where: { id },
      data: {
        ...dto,
        publishedAt:
          dto.status === PostStatus.PUBLISHED &&
          existing.status !== PostStatus.PUBLISHED
            ? new Date()
            : undefined,
      },
      include: this.listingInclude,
    });

    return this._formatListing(updated);
  }

  async remove(id: string, userId: string) {
    await this.assertOwner(id, userId);
    await this.prisma.startupListing.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    return { message: "Startup listing deleted" };
  }

  async setTeamComplete(id: string, userId: string, dto: SetTeamCompleteDto) {
    await this.assertOwner(id, userId);
    const updated = await this.prisma.startupListing.update({
      where: { id },
      data: { teamComplete: dto.teamComplete },
    });
    return { teamComplete: updated.teamComplete };
  }

  // ─── Roles ───────────────────────────────────────────────────────────────

  async addRole(id: string, userId: string, dto: StartupRoleInputDto) {
    await this.assertOwner(id, userId);
    return this.prisma.startupRole.create({
      data: {
        listingId: id,
        title: dto.title,
        experienceLevel: dto.experienceLevel,
        employmentType: dto.employmentType,
        compensation: dto.compensation,
        openings: dto.openings ?? 1,
      },
    });
  }

  async updateRole(
    id: string,
    roleId: string,
    userId: string,
    dto: UpdateStartupRoleDto,
  ) {
    await this.assertOwner(id, userId);
    const role = await this.prisma.startupRole.findFirst({
      where: { id: roleId, listingId: id },
    });
    if (!role) throw new NotFoundException("Role not found");

    return this.prisma.startupRole.update({
      where: { id: roleId },
      data: dto,
    });
  }

  async removeRole(id: string, roleId: string, userId: string) {
    await this.assertOwner(id, userId);
    const role = await this.prisma.startupRole.findFirst({
      where: { id: roleId, listingId: id },
    });
    if (!role) throw new NotFoundException("Role not found");

    await this.prisma.startupRole.delete({ where: { id: roleId } });
    return { message: "Role removed" };
  }

  // ─── Team ────────────────────────────────────────────────────────────────

  async addTeamMember(
    id: string,
    userId: string,
    dto: AddStartupTeamMemberDto,
  ) {
    await this.assertOwner(id, userId);

    const member = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase().trim() },
    });
    if (!member) throw new NotFoundException("No user found with that email");

    try {
      return await this.prisma.startupTeamMember.create({
        data: { listingId: id, userId: member.id, role: dto.role },
        select: this.memberSelect.select,
      });
    } catch (err: any) {
      if (err?.code === "P2002") {
        throw new BadRequestException("User is already a team member");
      }
      throw err;
    }
  }

  async removeTeamMember(id: string, memberId: string, userId: string) {
    await this.assertOwner(id, userId);
    const member = await this.prisma.startupTeamMember.findFirst({
      where: { id: memberId, listingId: id },
    });
    if (!member) throw new NotFoundException("Team member not found");

    await this.prisma.startupTeamMember.delete({ where: { id: memberId } });
    return { message: "Team member removed" };
  }

  async leave(id: string, userId: string) {
    const listing = requireActive(
      await this.prisma.startupListing.findUnique({ where: { id } }),
      "Startup listing",
    );
    if (listing.ownerId === userId) {
      throw new BadRequestException(
        "The owner cannot leave their own listing — delete it instead",
      );
    }

    const member = await this.prisma.startupTeamMember.findFirst({
      where: { listingId: id, userId },
    });
    if (!member) throw new NotFoundException("You are not on this team");

    await this.prisma.startupTeamMember.delete({ where: { id: member.id } });
    return { message: "You have left the project" };
  }

  // ─── Private helpers ─────────────────────────────────────────────────────

  private _formatListing(listing: any) {
    const roles = (listing.roles ?? []).map((r: any) => ({
      ...r,
      interestedCount: r._count?.interests ?? 0,
    }));
    return {
      ...listing,
      roles,
      openRolesCount: roles.reduce(
        (sum: number, r: any) => sum + (r.openings ?? 0),
        0,
      ),
      openRoles: roles.map((r: any) => r.title),
      teamCount: (listing.teamMembers ?? []).length,
      setupProgress: this._setupProgress(listing, roles),
    };
  }

  // Checklist of what's still missing before a draft listing can be
  // published. Mirrors ContributorProfileService's _completion() but as a
  // pass/fail checklist rather than a percentage, matching the "Setup
  // Progress" copy shown on draft listings.
  private _setupProgress(listing: any, roles: any[]) {
    const missing: string[] = [];
    if (!roles.length) missing.push("Roles Needed");
    if (!listing.compensationModel?.length) missing.push("Compensation Model");
    const hasDemoLink = !!(
      listing.websiteUrl ||
      listing.githubUrl ||
      listing.gitbookUrl ||
      listing.figmaUrl ||
      listing.testnetUrl ||
      listing.pitchVideoUrl
    );
    if (!hasDemoLink) missing.push("Demo Links");
    if (!listing.shortDescription) missing.push("Short Description");

    return { isComplete: missing.length === 0, missingFields: missing };
  }
}
