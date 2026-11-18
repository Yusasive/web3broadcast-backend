import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PostStatus, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import {
  ProjectProfileService,
  ProjectForProfile,
} from "../projects/project-profile.service";
import { generateUniqueSlug } from "../../common/utils";
import {
  AuditDto,
  ProjectPersonDto,
  RoadmapItemDto,
  UpdateProjectProfileDto,
  UpsertProjectDto,
} from "./dto/project-owner-project.dto";

const METRIC_KEYS = [
  "tvl",
  "tokenPrice",
  "marketCap",
  "circulatingSupply",
] as const;

@Injectable()
export class ProjectOwnerProjectService {
  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
    private profiles: ProjectProfileService,
  ) {}

  // ─── helpers ──────────────────────────────────────────────────────────────

  private async load(userId: string, role: string, projectId?: string) {
    const project = await this.prisma.project.findFirst({
      where: projectId
        ? { id: projectId, deletedAt: null }
        : { ownerId: userId, deletedAt: null },
      orderBy: { createdAt: "asc" },
      include: ProjectProfileService.include,
    });
    if (!project) throw new NotFoundException("You don't have a project yet");
    if (project.ownerId !== userId && role !== "ADMIN") {
      throw new ForbiddenException("Insufficient permissions");
    }
    return project;
  }

  private async view(project: ProjectForProfile) {
    return this.profiles.build(project, {
      viewerId: project.ownerId,
      owner: true,
    });
  }

  private plain(v: unknown): any {
    return JSON.parse(JSON.stringify(v));
  }

  /** Accepts "example.com/x" or an http(s) URL; rejects other schemes (e.g. javascript:). */
  private normalizeUrl(
    label: string,
    value?: string | null,
  ): string | undefined {
    if (value == null || value === "") return undefined;
    const v = value.trim();
    if (/^https?:\/\/\S+$/i.test(v)) return v;
    if (/^[a-z][a-z0-9+.-]*:/i.test(v)) {
      throw new BadRequestException(`${label} must be an http(s) URL`);
    }
    if (/^[A-Za-z0-9.-]+\.[A-Za-z]{2,}([/?#]\S*)?$/.test(v))
      return `https://${v}`;
    throw new BadRequestException(`${label} must be a valid URL`);
  }

  /** Visibility from the two toggles: off = private, on+search = public, on = unlisted. */
  private visibilityFrom(
    dto: {
      publicProfile?: boolean;
      showInSearch?: boolean;
      visibility?: string;
    },
    current?: string,
  ): "PUBLIC" | "UNLISTED" | "PRIVATE" | undefined {
    if (dto.publicProfile === undefined && dto.showInSearch === undefined) {
      return dto.visibility as any;
    }
    const pub = dto.publicProfile ?? (current ? current !== "PRIVATE" : true);
    const search = dto.showInSearch ?? (current ? current === "PUBLIC" : true);
    return !pub ? "PRIVATE" : search ? "PUBLIC" : "UNLISTED";
  }

  private assertDistribution(items?: { percent: number }[]) {
    if (!items?.length) return;
    const sum = items.reduce((n, i) => n + i.percent, 0);
    if (Math.abs(sum - 100) > 0.01) {
      throw new BadRequestException(
        `Token distribution must add up to 100% (currently ${Math.round(sum * 100) / 100}%)`,
      );
    }
  }

  private data(
    dto: Partial<UpsertProjectDto>,
    currentVisibility?: string,
  ): Prisma.ProjectUpdateInput {
    this.assertDistribution(dto.tokenDistribution);

    const links = dto.socialLinks ? this.plain(dto.socialLinks) : undefined;
    return {
      name: dto.name,
      tokenTicker: dto.tokenTicker?.toUpperCase(),
      tagline: dto.tagline,
      foundedYear: dto.foundedYear,
      stage: dto.stage,
      networks: dto.networks,
      // Keep the legacy single-chain column in step with the first network.
      ...(dto.networks && { blockchain: dto.networks[0] ?? null }),
      logoKey: dto.logoKey,
      logoEmoji: dto.logoEmoji,
      logoTheme: dto.logoTheme,
      bannerKey: dto.bannerKey,
      category: dto.category,
      subCategories: dto.subCategories,
      tags: dto.tags,
      shortDescription: dto.shortDescription,
      description: dto.description,
      tvl: dto.tvl,
      protocolVersion: dto.protocolVersion,
      license: dto.license,
      hqRegion: dto.hqRegion,
      teamSize: dto.teamSize,
      tokenPrice: dto.tokenPrice,
      totalSupply: dto.totalSupply,
      circulatingSupply: dto.circulatingSupply,
      marketCap: dto.marketCap,
      tokenDistribution: dto.tokenDistribution
        ? this.plain(dto.tokenDistribution)
        : undefined,
      socialLinks: links,
      ...(links?.website && { websiteUrl: links.website }),
      whitepaperKey: dto.whitepaperKey,
      whitepaperUrl: this.normalizeUrl("whitepaperUrl", dto.whitepaperUrl),
      pitchDeckKey: dto.pitchDeckKey,
      pitchDeckUrl: this.normalizeUrl("pitchDeckUrl", dto.pitchDeckUrl),
      introVideoUrl: this.normalizeUrl("introVideoUrl", dto.introVideoUrl),
      tokenName: dto.tokenName,
      tokenStandard: dto.tokenStandard,
      showApplicantCounts: dto.showApplicantCounts,
      showTeam: dto.showTeam,
      showTokenomics: dto.showTokenomics,
      allowWatchlist: dto.allowWatchlist,
      visibility: this.visibilityFrom(dto, currentVisibility),
      seoTitle: dto.seoTitle,
      seoDescription: dto.seoDescription,
      ogImageKey: dto.ogImageKey,
    };
  }

  private async assertSlugFree(slug: string, exceptId?: string) {
    const existing = await this.prisma.project.findUnique({ where: { slug } });
    if (existing && existing.id !== exceptId) {
      throw new BadRequestException("Slug is already in use");
    }
  }

  /** Records a metric snapshot when any tracked number changed. */
  private async snapshot(
    tx: Prisma.TransactionClient,
    projectId: string,
    before: Record<string, any> | null,
    after: Record<string, any>,
  ) {
    const changed = METRIC_KEYS.some(
      (k) =>
        after[k] != null && Number(after[k]) !== Number(before?.[k] ?? NaN),
    );
    if (!changed) return;
    await tx.projectMetricSnapshot.create({
      data: {
        projectId,
        tvl: after.tvl ?? undefined,
        tokenPrice: after.tokenPrice ?? undefined,
        marketCap: after.marketCap ?? undefined,
        circulatingSupply: after.circulatingSupply ?? undefined,
      },
    });
  }

  // ─── Read ─────────────────────────────────────────────────────────────────

  async get(userId: string, role: string, projectId?: string) {
    return this.view(await this.load(userId, role, projectId));
  }

  // ─── Create / update ──────────────────────────────────────────────────────

  async create(userId: string, dto: UpsertProjectDto) {
    const status = (dto.status as PostStatus) ?? PostStatus.DRAFT;
    if (status === PostStatus.PUBLISHED) {
      const missing = this.profiles.publishBlockers({
        ...dto,
        blockchain: dto.networks?.[0],
      });
      if (missing.length) {
        throw new BadRequestException(
          `Project is not ready to publish. Missing: ${missing.join(", ")}`,
        );
      }
    }
    let slug: string;
    if (dto.slug) {
      await this.assertSlugFree(dto.slug);
      slug = dto.slug;
    } else {
      slug = await generateUniqueSlug(dto.name, (s) =>
        this.prisma.project.findUnique({ where: { slug: s } }),
      );
    }

    const body = this.data(dto) as Prisma.ProjectUncheckedCreateInput;
    const project = await this.prisma.$transaction(async (tx) => {
      const created = await tx.project.create({
        data: {
          ...body,
          ownerId: userId,
          name: dto.name,
          slug,
          description: dto.description ?? dto.shortDescription ?? "",
          status,
          publishedAt: status === PostStatus.PUBLISHED ? new Date() : null,
        },
      });
      await this.snapshot(tx, created.id, null, created);
      return created;
    });
    await this.redis.delPattern("projects:*");
    return this.get(userId, "PROJECT_OWNER", project.id);
  }

  async update(
    userId: string,
    role: string,
    dto: UpdateProjectProfileDto,
    projectId?: string,
  ) {
    const p = await this.load(userId, role, projectId);
    if (dto.slug && dto.slug !== p.slug)
      await this.assertSlugFree(dto.slug, p.id);

    const merged = {
      ...p,
      ...Object.fromEntries(
        Object.entries(dto).filter(([, v]) => v !== undefined),
      ),
    } as any;
    const publishing =
      dto.status === "PUBLISHED" && p.status !== PostStatus.PUBLISHED;
    if (publishing) {
      const missing = this.profiles.publishBlockers({
        ...merged,
        blockchain: merged.networks?.[0] ?? p.blockchain,
      });
      if (missing.length) {
        throw new BadRequestException(
          `Project is not ready to publish. Missing: ${missing.join(", ")}`,
        );
      }
    }

    const body = this.data(dto, p.visibility);
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.project.update({
        where: { id: p.id },
        data: {
          ...body,
          ...(dto.slug && { slug: dto.slug }),
          ...(dto.status && { status: dto.status as PostStatus }),
          ...(publishing && !p.publishedAt && { publishedAt: new Date() }),
        },
      });
      await this.snapshot(tx, p.id, p, updated);
    });
    await this.redis.delPattern("projects:*");
    return this.get(userId, role, p.id);
  }

  async publish(userId: string, role: string, projectId?: string) {
    const p = await this.load(userId, role, projectId);
    const missing = this.profiles.publishBlockers(p);
    if (missing.length) {
      throw new BadRequestException(
        `Project is not ready to publish. Missing: ${missing.join(", ")}`,
      );
    }
    await this.prisma.project.update({
      where: { id: p.id },
      data: {
        status: PostStatus.PUBLISHED,
        publishedAt: p.publishedAt ?? new Date(),
      },
    });
    await this.redis.delPattern("projects:*");
    return this.get(userId, role, p.id);
  }

  async unpublish(userId: string, role: string, projectId?: string) {
    const p = await this.load(userId, role, projectId);
    await this.prisma.project.update({
      where: { id: p.id },
      data: { status: PostStatus.DRAFT },
    });
    await this.redis.delPattern("projects:*");
    return this.get(userId, role, p.id);
  }

  /** Hides the profile from everyone but the owner; content and data are kept. */
  async takeOffline(userId: string, role: string, projectId?: string) {
    const p = await this.load(userId, role, projectId);
    await this.prisma.project.update({
      where: { id: p.id },
      data: { visibility: "PRIVATE" },
    });
    await this.redis.delPattern("projects:*");
    return this.get(userId, role, p.id);
  }

  /** Restores a profile that was taken offline (same as turning Public Profile Visible on). */
  async bringOnline(userId: string, role: string, projectId?: string) {
    const p = await this.load(userId, role, projectId);
    await this.prisma.project.update({
      where: { id: p.id },
      data: { visibility: "PUBLIC" },
    });
    await this.redis.delPattern("projects:*");
    return this.get(userId, role, p.id);
  }

  // ─── List sections (replace-all) ──────────────────────────────────────────

  private async replacePeople(
    kind: "team" | "investors",
    userId: string,
    role: string,
    people: ProjectPersonDto[],
    projectId?: string,
  ) {
    const p = await this.load(userId, role, projectId);
    const userIds = people.map((m) => m.userId).filter((x): x is string => !!x);
    if (new Set(userIds).size !== userIds.length) {
      throw new BadRequestException("A user can only appear once");
    }
    if (userIds.length) {
      const found = await this.prisma.user.count({
        where: { id: { in: userIds }, deletedAt: null },
      });
      if (found !== userIds.length)
        throw new BadRequestException("One or more users were not found");
    }

    const table: any =
      kind === "team"
        ? this.prisma.projectTeamMember
        : this.prisma.projectInvestor;
    const existing: { id: string }[] = await table.findMany({
      where: { projectId: p.id },
      select: { id: true },
    });
    const existingIds = new Set(existing.map((e) => e.id));
    const keep = new Set(
      people
        .map((m) => m.id)
        .filter((x): x is string => !!x && existingIds.has(x)),
    );

    await this.prisma.$transaction(async (tx) => {
      const t: any =
        kind === "team" ? tx.projectTeamMember : tx.projectInvestor;
      const toDelete = [...existingIds].filter((id) => !keep.has(id));
      if (toDelete.length)
        await t.deleteMany({ where: { id: { in: toDelete } } });

      for (const [i, m] of people.entries()) {
        const data = {
          name: m.name,
          title: m.title,
          avatarKey: m.avatarKey,
          links: this.plain(m.links ?? {}),
          userId: m.userId ?? null,
          sortOrder: i,
        };
        if (m.id && keep.has(m.id))
          await t.update({ where: { id: m.id }, data });
        else await t.create({ data: { ...data, projectId: p.id } });
      }
    });
    await this.redis.delPattern("projects:*");
    return this.get(userId, role, p.id);
  }

  replaceTeam(
    userId: string,
    role: string,
    members: ProjectPersonDto[],
    projectId?: string,
  ) {
    return this.replacePeople("team", userId, role, members, projectId);
  }

  replaceInvestors(
    userId: string,
    role: string,
    investors: ProjectPersonDto[],
    projectId?: string,
  ) {
    return this.replacePeople("investors", userId, role, investors, projectId);
  }

  async replaceRoadmap(
    userId: string,
    role: string,
    items: RoadmapItemDto[],
    projectId?: string,
  ) {
    const p = await this.load(userId, role, projectId);
    const existing = new Set(p.roadmapItems.map((r) => r.id));
    const keep = new Set(
      items.map((i) => i.id).filter((x): x is string => !!x && existing.has(x)),
    );

    await this.prisma.$transaction(async (tx) => {
      const toDelete = [...existing].filter((id) => !keep.has(id));
      if (toDelete.length)
        await tx.projectRoadmapItem.deleteMany({
          where: { id: { in: toDelete } },
        });
      for (const [i, it] of items.entries()) {
        const data = {
          period: it.period,
          title: it.title,
          description: it.description,
          status: it.status,
          sortOrder: i,
        };
        if (it.id && keep.has(it.id))
          await tx.projectRoadmapItem.update({ where: { id: it.id }, data });
        else
          await tx.projectRoadmapItem.create({
            data: { ...data, projectId: p.id },
          });
      }
    });
    await this.redis.delPattern("projects:*");
    return this.get(userId, role, p.id);
  }

  async replaceAudits(
    userId: string,
    role: string,
    audits: AuditDto[],
    projectId?: string,
  ) {
    const p = await this.load(userId, role, projectId);
    const existing = new Set(p.audits.map((a) => a.id));
    const keep = new Set(
      audits
        .map((a) => a.id)
        .filter((x): x is string => !!x && existing.has(x)),
    );

    await this.prisma.$transaction(async (tx) => {
      const toDelete = [...existing].filter((id) => !keep.has(id));
      if (toDelete.length)
        await tx.projectAudit.deleteMany({ where: { id: { in: toDelete } } });
      for (const [i, a] of audits.entries()) {
        const data = {
          firm: a.firm,
          completedAt: a.completedAt,
          status: a.status,
          reportUrl: this.normalizeUrl("reportUrl", a.reportUrl),
          notes: a.notes,
          critical: a.critical ?? 0,
          high: a.high ?? 0,
          medium: a.medium ?? 0,
          low: a.low ?? 0,
          sortOrder: i,
        };
        if (a.id && keep.has(a.id))
          await tx.projectAudit.update({ where: { id: a.id }, data });
        else
          await tx.projectAudit.create({ data: { ...data, projectId: p.id } });
      }
    });
    await this.redis.delPattern("projects:*");
    return this.get(userId, role, p.id);
  }
}
