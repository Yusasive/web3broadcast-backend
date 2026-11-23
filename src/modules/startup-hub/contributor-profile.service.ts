import { Injectable, NotFoundException } from "@nestjs/common";
import { PostStatus, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { paginate } from "../../common/utils";
import {
  ContributorQueryDto,
  UpsertContributorProfileDto,
} from "./dto/contributor-profile.dto";

const PROFILE_INCLUDE = {
  projects: true,
  achievements: true,
  certifications: true,
} as const;

@Injectable()
export class ContributorProfileService {
  constructor(private prisma: PrismaService) {}

  async getMyProfile(userId: string) {
    const profile = await this.prisma.contributorProfile.findUnique({
      where: { userId },
      include: PROFILE_INCLUDE,
    });
    if (!profile) return null;
    return { ...profile, completionPercent: this._completion(profile) };
  }

  // ─── Discover ────────────────────────────────────────────────────────────

  async findAll(query: ContributorQueryDto) {
    const where: Prisma.ContributorProfileWhereInput = {
      status: PostStatus.PUBLISHED,
    };

    if (query.search) {
      where.OR = [
        { displayName: { contains: query.search, mode: "insensitive" } },
        { jobTitle: { contains: query.search, mode: "insensitive" } },
        { skills: { has: query.search } },
        {
          user: {
            profile: {
              firstName: { contains: query.search, mode: "insensitive" },
            },
          },
        },
        {
          user: {
            profile: {
              lastName: { contains: query.search, mode: "insensitive" },
            },
          },
        },
        {
          user: {
            profile: {
              username: { contains: query.search, mode: "insensitive" },
            },
          },
        },
      ];
    }
    if (query.coreCategory) {
      where.coreCategory = {
        in: query.coreCategory.split(",").map((c) => c.trim()),
      };
    }
    if (query.experienceLevel) {
      where.experienceLevel = {
        in: query.experienceLevel.split(",").map((e) => e.trim()),
      };
    }
    if (query.minAvailableHours != null) {
      where.availableHours = { gte: query.minAvailableHours };
    }
    if (query.school) {
      where.school = { contains: query.school, mode: "insensitive" };
    }
    if (query.country) {
      where.user = {
        profile: { country: { contains: query.country, mode: "insensitive" } },
      };
    }

    const orderBy: Prisma.ContributorProfileOrderByWithRelationInput =
      query.sortBy === "alphabetical"
        ? { displayName: "asc" }
        : { createdAt: "desc" };

    const [items, total] = await Promise.all([
      this.prisma.contributorProfile.findMany({
        where,
        include: {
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
                  location: true,
                  country: true,
                },
              },
            },
          },
        },
        orderBy,
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.contributorProfile.count({ where }),
    ]);

    return paginate(
      items.map((item) => this._formatContributor(item)),
      total,
      query,
    );
  }

  async findOne(id: string) {
    const isIdUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        id,
      );
    const profile = await this.prisma.contributorProfile.findFirst({
      where: {
        ...(isIdUuid
          ? { OR: [{ id }, { userId: id }] }
          : { user: { profile: { username: id } } }),
        status: PostStatus.PUBLISHED,
      },
      include: {
        ...PROFILE_INCLUDE,
        user: {
          select: {
            id: true,
            createdAt: true,
            profile: {
              select: {
                firstName: true,
                lastName: true,
                displayName: true,
                username: true,
                avatarKey: true,
                location: true,
                country: true,
              },
            },
          },
        },
      },
    });

    if (!profile) {
      throw new NotFoundException("Contributor profile not found");
    }

    // Increment profile views in background
    await this.prisma.contributorProfile
      .update({
        where: { id: profile.id },
        data: { views: { increment: 1 } },
      })
      .catch(() => null);

    // Active project membership if collaborating
    const activeMembership = await this.prisma.startupTeamMember.findFirst({
      where: { userId: profile.userId, listing: { deletedAt: null } },
      include: {
        listing: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
        },
      },
      orderBy: { joinedAt: "desc" },
    });

    const currentCollaboration = activeMembership
      ? {
          listingId: activeMembership.listing.id,
          listingName: activeMembership.listing.name,
          listingSlug: activeMembership.listing.slug,
          role: activeMembership.role || "Team Member",
          joinedAt: activeMembership.joinedAt,
        }
      : null;

    // Up to 3 similar contributors
    const similar = await this.prisma.contributorProfile.findMany({
      where: {
        id: { not: profile.id },
        status: PostStatus.PUBLISHED,
        ...(profile.coreCategory ? { coreCategory: profile.coreCategory } : {}),
      },
      include: {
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
                location: true,
                country: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 3,
    });

    return {
      ...this._formatContributor(profile),
      views: profile.views + 1,
      onPlatformSince: profile.user?.createdAt,
      currentCollaboration,
      similarContributors: similar.map((s) => this._formatContributor(s)),
    };
  }

  private _formatContributor(item: any) {
    const p = item.user?.profile;
    const name =
      item.displayName ||
      `${p?.firstName ?? ""} ${p?.lastName ?? ""}`.trim() ||
      p?.username ||
      "Contributor";

    return {
      ...item,
      name,
      location: p?.location || p?.country || null,
      avatarKey: p?.avatarKey ?? null,
    };
  }

  async upsert(userId: string, dto: UpsertContributorProfileDto) {
    const existing = await this.prisma.contributorProfile.findUnique({
      where: { userId },
    });

    const data = {
      displayName: dto.displayName,
      jobTitle: dto.jobTitle,
      coreCategory: dto.coreCategory,
      skills: dto.skills,
      languages: dto.languages,
      experienceLevel: dto.experienceLevel,
      school: dto.school,
      portfolioUrl: dto.portfolioUrl,
      githubUrl: dto.githubUrl,
      availability: dto.availability,
      availableHours: dto.availableHours,
      compensationPreference: dto.compensationPreference,
      socialLinks: dto.socialLinks,
      status: dto.status,
      publishedAt:
        dto.status === PostStatus.PUBLISHED &&
        existing?.status !== PostStatus.PUBLISHED
          ? new Date()
          : undefined,
    };

    const profile = existing
      ? await this.prisma.contributorProfile.update({
          where: { userId },
          data,
        })
      : await this.prisma.contributorProfile.create({
          data: { userId, ...data },
        });

    if (dto.projects !== undefined) {
      await this.prisma.contributorProject.deleteMany({
        where: { profileId: profile.id },
      });
      if (dto.projects.length) {
        await this.prisma.contributorProject.createMany({
          data: dto.projects.map((p) => ({
            profileId: profile.id,
            projectName: p.projectName,
            role: p.role,
            link: p.link,
          })),
        });
      }
    }

    if (dto.achievements !== undefined) {
      await this.prisma.contributorAchievement.deleteMany({
        where: { profileId: profile.id },
      });
      if (dto.achievements.length) {
        await this.prisma.contributorAchievement.createMany({
          data: dto.achievements.map((text) => ({
            profileId: profile.id,
            text,
          })),
        });
      }
    }

    if (dto.certifications !== undefined) {
      await this.prisma.contributorCertification.deleteMany({
        where: { profileId: profile.id },
      });
      if (dto.certifications.length) {
        await this.prisma.contributorCertification.createMany({
          data: dto.certifications.map((c) => ({
            profileId: profile.id,
            title: c.title,
            institute: c.institute,
          })),
        });
      }
    }

    return this.getMyProfile(userId);
  }

  private _completion(profile: {
    displayName: string | null;
    coreCategory: string | null;
    skills: string[];
    experienceLevel: string | null;
    portfolioUrl: string | null;
    githubUrl: string | null;
    availability: string | null;
    availableHours: number | null;
    projects: unknown[];
    achievements: unknown[];
    certifications: unknown[];
  }): number {
    const fields = [
      !!profile.displayName,
      !!profile.coreCategory,
      profile.skills.length > 0,
      !!profile.experienceLevel,
      !!(profile.portfolioUrl || profile.githubUrl),
      !!profile.availability,
      profile.availableHours != null,
      profile.projects.length > 0,
      profile.achievements.length > 0,
      profile.certifications.length > 0,
    ];
    const filled = fields.filter(Boolean).length;
    return Math.round((filled / fields.length) * 100);
  }
}
