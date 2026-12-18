import { randomUUID } from "crypto";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import {
  AddSiteSectionDto,
  CreateSitePageDto,
  PublishSitePageDto,
  SavePageSectionsDto,
  SitePageGroup,
  SitePageStatus,
  SiteSectionStatus,
  SiteSectionType,
  UpdateSitePageSettingsDto,
  UpdateSiteSectionDto,
} from "./dto/admin-site-settings.dto";

export interface SitePageSection {
  id: string;
  type: SiteSectionType;
  title: string;
  visible: boolean;
  status: SiteSectionStatus;
  anchorId: string;
  topPadding: string;
  bottomPadding: string;
  showOnMobile: boolean;
  config: Record<string, unknown>;
}

const DEFAULT_HOME_SECTIONS: SitePageSection[] = [
  {
    id: "sec-nav",
    type: SiteSectionType.NAVIGATION,
    title: "Navigation Bar",
    visible: true,
    status: SiteSectionStatus.LIVE,
    anchorId: "#navigation-section",
    topPadding: "Default",
    bottomPadding: "Default",
    showOnMobile: true,
    config: {
      logoText: "Web3Broadcast",
      links: [
        { label: "News", href: "/news" },
        { label: "Jobs", href: "/jobs" },
        { label: "Airdrops", href: "/airdrops" },
        { label: "Research", href: "/research" },
      ],
      ctaButtons: [
        { label: "Get Started", variant: "primary", href: "/signup" },
        { label: "Sign In", variant: "secondary", href: "/signin" },
      ],
      stickyOnScroll: true,
      transparentBackground: true,
    },
  },
  {
    id: "sec-hero",
    type: SiteSectionType.HERO,
    title: "Hero Section",
    visible: true,
    status: SiteSectionStatus.LIVE,
    anchorId: "#hero-section",
    topPadding: "Default",
    bottomPadding: "Default",
    showOnMobile: true,
    config: {
      badge: "The Web3 Discovery Platform",
      headline: "Discover, Connect & Build in Web3",
      subtitle:
        "Your gateway to web3 opportunities. Access news, jobs, airdrops, ambassador programs, events, and project directories — all in one place.",
      primaryButtonText: "Download Mobile App",
      primaryButtonLink: "/download",
      stats: [
        { value: "125K+", label: "Active Users" },
        { value: "3.5K+", label: "Projects Listed" },
        { value: "890+", label: "Job Listings" },
        { value: "450+", label: "Active Airdrops" },
      ],
    },
  },
  {
    id: "sec-stats",
    type: SiteSectionType.STATS,
    title: "Platform Statistics",
    visible: false,
    status: SiteSectionStatus.DRAFT,
    anchorId: "#stat-section",
    topPadding: "Default",
    bottomPadding: "Default",
    showOnMobile: true,
    config: {
      stats: [
        { value: "125K+", label: "Active Users" },
        { value: "3.5K+", label: "Projects Listed" },
        { value: "890+", label: "Job Listings" },
        { value: "450+", label: "Active Airdrops" },
      ],
    },
  },
  {
    id: "sec-features",
    type: SiteSectionType.FEATURES,
    title: "Key Features",
    visible: true,
    status: SiteSectionStatus.LIVE,
    anchorId: "#features-section",
    topPadding: "Default",
    bottomPadding: "Default",
    showOnMobile: true,
    config: {
      heading: "Everything You Need in Web3",
      items: [
        {
          title: "News & Research",
          description: "Curated Web3 content from top sources",
        },
        { title: "Job Board", description: "Find your next Web3 role" },
        { title: "Events", description: "Conferences, hackathons & AMAs" },
        {
          title: "Bounties",
          description: "Earn from open-source contributions",
        },
      ],
    },
  },
  {
    id: "sec-content-grid",
    type: SiteSectionType.CONTENT_GRID,
    title: "Latest Content",
    visible: true,
    status: SiteSectionStatus.LIVE,
    anchorId: "#latest-content",
    topPadding: "Default",
    bottomPadding: "Default",
    showOnMobile: true,
    config: {
      heading: "Latest on the Platform",
      maxItems: 3,
      sources: ["News", "Jobs", "Events"],
    },
  },
  {
    id: "sec-cta",
    type: SiteSectionType.CTA,
    title: "Call to Action",
    visible: true,
    status: SiteSectionStatus.LIVE,
    anchorId: "#cta-section",
    topPadding: "Default",
    bottomPadding: "Default",
    showOnMobile: true,
    config: {
      headline: "Ready to Join the Web3 Ecosystem?",
      subtitle:
        "Connect with thousands of professionals, projects, and opportunities.",
      buttonText: "Create Free Account",
      buttonLink: "/signup",
      backgroundColor: "#0f172a",
    },
  },
];

const DEFAULT_PAGES: Array<{
  name: string;
  slug: string;
  group: SitePageGroup;
  pageTitle: string;
  metaDescription: string;
  sections: SitePageSection[];
}> = [
  {
    name: "Home",
    slug: "/",
    group: SitePageGroup.CORE_PAGES,
    pageTitle: "Web3Broadcast — Discover, Learn & Grow",
    metaDescription:
      "The platform connecting Web3 professionals with opportunities, knowledge, and community worldwide.",
    sections: DEFAULT_HOME_SECTIONS,
  },
  {
    name: "About Us",
    slug: "/about",
    group: SitePageGroup.CORE_PAGES,
    pageTitle: "About Web3Broadcast",
    metaDescription:
      "Learn about Web3Broadcast's mission and global Web3 community.",
    sections: [],
  },
  {
    name: "Contact",
    slug: "/contact",
    group: SitePageGroup.CORE_PAGES,
    pageTitle: "Contact Us — Web3Broadcast",
    metaDescription: "Get in touch with the Web3Broadcast team.",
    sections: [],
  },
  {
    name: "News",
    slug: "/news",
    group: SitePageGroup.CONTENT_PAGES,
    pageTitle: "Web3 News — Web3Broadcast",
    metaDescription: "Latest curated Web3 news and insights.",
    sections: [],
  },
  {
    name: "Jobs",
    slug: "/jobs",
    group: SitePageGroup.CONTENT_PAGES,
    pageTitle: "Web3 Jobs — Web3Broadcast",
    metaDescription: "Explore verified Web3 job listings worldwide.",
    sections: [],
  },
  {
    name: "Airdrops",
    slug: "/airdrops",
    group: SitePageGroup.CONTENT_PAGES,
    pageTitle: "Active Airdrops — Web3Broadcast",
    metaDescription: "Discover active Web3 airdrops and bounties.",
    sections: [],
  },
  {
    name: "Ambassadors",
    slug: "/ambassadors",
    group: SitePageGroup.CONTENT_PAGES,
    pageTitle: "Ambassador Programs — Web3Broadcast",
    metaDescription: "Apply to leading Web3 ambassador programs.",
    sections: [],
  },
  {
    name: "Events",
    slug: "/events",
    group: SitePageGroup.CONTENT_PAGES,
    pageTitle: "Web3 Events — Web3Broadcast",
    metaDescription: "Conferences, hackathons, and community AMAs.",
    sections: [],
  },
  {
    name: "Projects",
    slug: "/projects",
    group: SitePageGroup.CONTENT_PAGES,
    pageTitle: "Web3 Projects Directory — Web3Broadcast",
    metaDescription: "Explore vetted Web3 protocols and startups.",
    sections: [],
  },
  {
    name: "Research",
    slug: "/research",
    group: SitePageGroup.CONTENT_PAGES,
    pageTitle: "Web3 Research Reports — Web3Broadcast",
    metaDescription: "In-depth institutional Web3 research.",
    sections: [],
  },
  {
    name: "Sign In",
    slug: "/signin",
    group: SitePageGroup.AUTH_LEGAL,
    pageTitle: "Sign In — Web3Broadcast",
    metaDescription: "Sign in to your Web3Broadcast account.",
    sections: [],
  },
  {
    name: "Sign Up",
    slug: "/signup",
    group: SitePageGroup.AUTH_LEGAL,
    pageTitle: "Create Account — Web3Broadcast",
    metaDescription: "Join the Web3Broadcast ecosystem.",
    sections: [],
  },
  {
    name: "Privacy Policy",
    slug: "/privacy",
    group: SitePageGroup.AUTH_LEGAL,
    pageTitle: "Privacy Policy — Web3Broadcast",
    metaDescription: "How Web3Broadcast protects your data.",
    sections: [],
  },
  {
    name: "Terms of Service",
    slug: "/terms",
    group: SitePageGroup.AUTH_LEGAL,
    pageTitle: "Terms of Service — Web3Broadcast",
    metaDescription: "Web3Broadcast Terms of Service.",
    sections: [],
  },
];

@Injectable()
export class AdminSiteSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async listPages(search?: string) {
    await this.ensureDefaultPages();

    const pages = await this.prisma.sitePage.findMany({
      orderBy: { createdAt: "asc" },
      include: { _count: { select: { versions: true } } },
    });

    const q = search?.trim().toLowerCase() ?? "";
    const filtered = q
      ? pages.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.slug.toLowerCase().includes(q) ||
            p.pageTitle.toLowerCase().includes(q),
        )
      : pages;

    const mapped = filtered.map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      group: p.group,
      pageTitle: p.pageTitle,
      status: p.status,
      indexable: p.indexable,
      sectionCount: Array.isArray(p.sections) ? p.sections.length : 0,
      versionCount: p._count.versions,
      publishedAt: p.publishedAt?.toISOString() ?? null,
      updatedAt: p.updatedAt.toISOString(),
    }));

    return {
      groups: {
        CORE_PAGES: mapped.filter((p) => p.group === SitePageGroup.CORE_PAGES),
        CONTENT_PAGES: mapped.filter(
          (p) => p.group === SitePageGroup.CONTENT_PAGES,
        ),
        AUTH_LEGAL: mapped.filter((p) => p.group === SitePageGroup.AUTH_LEGAL),
      },
      data: mapped,
    };
  }

  async getPage(pageId: string) {
    await this.ensureDefaultPages();
    const page = await this.prisma.sitePage.findUnique({
      where: { id: pageId },
      include: { _count: { select: { versions: true } } },
    });
    if (!page) {
      throw new NotFoundException("Site page not found");
    }
    return {
      ...page,
      sections: Array.isArray(page.sections) ? page.sections : [],
      versionCount: page._count.versions,
    };
  }

  async getPublicPageBySlug(slug: string) {
    await this.ensureDefaultPages();
    const normalized = this.normalizeSlug(slug);
    const page = await this.prisma.sitePage.findUnique({
      where: { slug: normalized },
    });
    if (!page || page.status !== SitePageStatus.PUBLISHED) {
      throw new NotFoundException("Published page not found");
    }
    const sections = (
      Array.isArray(page.sections)
        ? (page.sections as unknown as SitePageSection[])
        : []
    ).filter((s) => s.visible !== false && s.status === SiteSectionStatus.LIVE);

    return {
      id: page.id,
      name: page.name,
      slug: page.slug,
      pageTitle: page.pageTitle,
      metaDescription: page.metaDescription,
      indexable: page.indexable,
      sections,
      publishedAt: page.publishedAt?.toISOString() ?? null,
    };
  }

  async createPage(dto: CreateSitePageDto, actorId: string) {
    const slug = this.normalizeSlug(dto.slug);
    const existing = await this.prisma.sitePage.findUnique({ where: { slug } });
    if (existing) {
      throw new ConflictException(`A page with slug "${slug}" already exists`);
    }

    const page = await this.prisma.sitePage.create({
      data: {
        name: dto.name.trim(),
        slug,
        group: dto.group ?? SitePageGroup.CORE_PAGES,
        pageTitle: `${dto.name.trim()} — Web3Broadcast`,
        metaDescription: "",
        status: SitePageStatus.DRAFT,
        indexable: true,
        sections: [],
        updatedById: actorId,
      },
    });

    await this.createVersionSnapshot(page.id, "Page created as draft", actorId);

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "site_settings.page_created",
        targetType: "SitePage",
        targetId: page.id,
        details: { name: page.name, slug: page.slug },
      },
    });

    return { message: `Page "${page.name}" created as draft`, data: page };
  }

  async updatePageSettings(
    pageId: string,
    dto: UpdateSitePageSettingsDto,
    actorId: string,
  ) {
    const existing = await this.prisma.sitePage.findUnique({
      where: { id: pageId },
    });
    if (!existing) {
      throw new NotFoundException("Site page not found");
    }

    let nextSlug = existing.slug;
    if (dto.slug !== undefined) {
      nextSlug = this.normalizeSlug(dto.slug);
      if (nextSlug !== existing.slug) {
        const conflict = await this.prisma.sitePage.findUnique({
          where: { slug: nextSlug },
        });
        if (conflict) {
          throw new ConflictException(
            `A page with slug "${nextSlug}" already exists`,
          );
        }
      }
    }

    const updated = await this.prisma.sitePage.update({
      where: { id: pageId },
      data: {
        pageTitle: dto.pageTitle ?? existing.pageTitle,
        metaDescription: dto.metaDescription ?? existing.metaDescription,
        slug: nextSlug,
        status: dto.status ?? existing.status,
        indexable: dto.indexable ?? existing.indexable,
        publishedAt:
          dto.status === SitePageStatus.PUBLISHED && !existing.publishedAt
            ? new Date()
            : existing.publishedAt,
        updatedById: actorId,
      },
    });

    await this.createVersionSnapshot(pageId, "Page settings updated", actorId);

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "site_settings.page_settings_updated",
        targetType: "SitePage",
        targetId: pageId,
        details: {
          slug: updated.slug,
          status: updated.status,
          indexable: updated.indexable,
        },
      },
    });

    return { message: "Page settings saved", data: updated };
  }

  async savePageSections(
    pageId: string,
    dto: SavePageSectionsDto,
    actorId: string,
  ) {
    const existing = await this.prisma.sitePage.findUnique({
      where: { id: pageId },
    });
    if (!existing) {
      throw new NotFoundException("Site page not found");
    }

    const updated = await this.prisma.sitePage.update({
      where: { id: pageId },
      data: {
        sections: dto.sections as unknown as Prisma.InputJsonValue,
        updatedById: actorId,
      },
    });

    await this.createVersionSnapshot(
      pageId,
      dto.summary?.trim() || "Sections updated",
      actorId,
    );

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "site_settings.sections_saved",
        targetType: "SitePage",
        targetId: pageId,
        details: {
          slug: existing.slug,
          sectionCount: dto.sections.length,
          summary: dto.summary ?? null,
        },
      },
    });

    return { message: "Page changes saved", data: updated };
  }

  async addSection(pageId: string, dto: AddSiteSectionDto, actorId: string) {
    const existing = await this.prisma.sitePage.findUnique({
      where: { id: pageId },
    });
    if (!existing) {
      throw new NotFoundException("Site page not found");
    }

    const sections = this.asSections(existing.sections);
    const title = dto.title?.trim() || this.defaultTitleForSection(dto.type);
    const newSection: SitePageSection = {
      id: `sec-${randomUUID().slice(0, 8)}`,
      type: dto.type,
      title,
      visible: dto.visible ?? true,
      status: dto.status ?? SiteSectionStatus.DRAFT,
      anchorId: `#${dto.type.toLowerCase().replace(/_/g, "-")}-${sections.length + 1}`,
      topPadding: "Default",
      bottomPadding: "Default",
      showOnMobile: true,
      config: dto.config ?? {},
    };

    const nextSections = [...sections, newSection];
    await this.prisma.sitePage.update({
      where: { id: pageId },
      data: {
        sections: nextSections as unknown as Prisma.InputJsonValue,
        updatedById: actorId,
      },
    });

    await this.createVersionSnapshot(pageId, `${title} section added`, actorId);

    return {
      message: `${title} section added`,
      section: newSection,
      sections: nextSections,
    };
  }

  async updateSection(
    pageId: string,
    sectionId: string,
    dto: UpdateSiteSectionDto,
    actorId: string,
  ) {
    const existing = await this.prisma.sitePage.findUnique({
      where: { id: pageId },
    });
    if (!existing) {
      throw new NotFoundException("Site page not found");
    }

    const sections = this.asSections(existing.sections);
    const idx = sections.findIndex((s) => s.id === sectionId);
    if (idx === -1) {
      throw new NotFoundException("Section not found on this page");
    }

    const current = sections[idx];
    const updatedSection: SitePageSection = {
      ...current,
      title: dto.title ?? current.title,
      visible: dto.visible ?? current.visible,
      status: dto.status ?? current.status,
      anchorId: dto.anchorId ?? current.anchorId,
      topPadding: dto.topPadding ?? current.topPadding,
      bottomPadding: dto.bottomPadding ?? current.bottomPadding,
      showOnMobile: dto.showOnMobile ?? current.showOnMobile,
      config: dto.config
        ? { ...current.config, ...dto.config }
        : current.config,
    };

    const nextSections = [...sections];
    nextSections[idx] = updatedSection;

    await this.prisma.sitePage.update({
      where: { id: pageId },
      data: {
        sections: nextSections as unknown as Prisma.InputJsonValue,
        updatedById: actorId,
      },
    });

    await this.createVersionSnapshot(
      pageId,
      `${updatedSection.title} updated`,
      actorId,
    );

    return {
      message: `${updatedSection.title} saved`,
      section: updatedSection,
      sections: nextSections,
    };
  }

  async deleteSection(pageId: string, sectionId: string, actorId: string) {
    const existing = await this.prisma.sitePage.findUnique({
      where: { id: pageId },
    });
    if (!existing) {
      throw new NotFoundException("Site page not found");
    }

    const sections = this.asSections(existing.sections);
    const target = sections.find((s) => s.id === sectionId);
    if (!target) {
      throw new NotFoundException("Section not found on this page");
    }

    const nextSections = sections.filter((s) => s.id !== sectionId);
    await this.prisma.sitePage.update({
      where: { id: pageId },
      data: {
        sections: nextSections as unknown as Prisma.InputJsonValue,
        updatedById: actorId,
      },
    });

    await this.createVersionSnapshot(
      pageId,
      `${target.title} section removed`,
      actorId,
    );

    return {
      message: `${target.title} removed`,
      sections: nextSections,
    };
  }

  async publishPage(pageId: string, dto: PublishSitePageDto, actorId: string) {
    const existing = await this.prisma.sitePage.findUnique({
      where: { id: pageId },
    });
    if (!existing) {
      throw new NotFoundException("Site page not found");
    }

    const published = await this.prisma.sitePage.update({
      where: { id: pageId },
      data: {
        status: SitePageStatus.PUBLISHED,
        publishedAt: new Date(),
        updatedById: actorId,
      },
    });

    const version = await this.createVersionSnapshot(
      pageId,
      dto.summary?.trim() || "Page published",
      actorId,
    );

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "site_settings.page_published",
        targetType: "SitePage",
        targetId: pageId,
        details: {
          slug: published.slug,
          versionNumber: version.versionNumber,
        },
      },
    });

    return {
      message: `Page "${published.name}" published`,
      data: published,
      version,
    };
  }

  async listVersions(pageId: string) {
    const page = await this.prisma.sitePage.findUnique({
      where: { id: pageId },
      select: { id: true, name: true },
    });
    if (!page) {
      throw new NotFoundException("Site page not found");
    }

    const versions = await this.prisma.sitePageVersion.findMany({
      where: { pageId },
      orderBy: { createdAt: "desc" },
      take: 30,
    });

    return {
      pageId: page.id,
      pageName: page.name,
      data: versions.map((v, idx) => ({
        id: v.id,
        versionNumber: v.versionNumber,
        summary: v.summary,
        createdByName: v.createdByName,
        isCurrent: idx === 0,
        createdAt: v.createdAt.toISOString(),
      })),
    };
  }

  async restoreVersion(pageId: string, versionId: string, actorId: string) {
    const [page, targetVersion] = await Promise.all([
      this.prisma.sitePage.findUnique({ where: { id: pageId } }),
      this.prisma.sitePageVersion.findFirst({
        where: { id: versionId, pageId },
      }),
    ]);

    if (!page) throw new NotFoundException("Site page not found");
    if (!targetVersion) throw new NotFoundException("Page version not found");

    // Automatically save current state as a version before restoring
    await this.createVersionSnapshot(
      pageId,
      "Auto-saved before version restore",
      actorId,
    );

    const restored = await this.prisma.sitePage.update({
      where: { id: pageId },
      data: {
        pageTitle: targetVersion.pageTitle,
        metaDescription: targetVersion.metaDescription,
        status: targetVersion.status,
        indexable: targetVersion.indexable,
        sections: targetVersion.sections as Prisma.InputJsonValue,
        updatedById: actorId,
      },
    });

    await this.createVersionSnapshot(
      pageId,
      `Restored to v${targetVersion.versionNumber} (${targetVersion.summary})`,
      actorId,
    );

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "site_settings.version_restored",
        targetType: "SitePage",
        targetId: pageId,
        details: {
          restoredVersionId: versionId,
          restoredVersionNumber: targetVersion.versionNumber,
        },
      },
    });

    return {
      message: `Restored page to version ${targetVersion.versionNumber}`,
      data: restored,
    };
  }

  async deletePage(pageId: string, actorId: string) {
    const page = await this.prisma.sitePage.findUnique({
      where: { id: pageId },
    });
    if (!page) {
      throw new NotFoundException("Site page not found");
    }
    if (page.slug === "/") {
      throw new BadRequestException("The Home page cannot be deleted");
    }

    await this.prisma.sitePage.delete({ where: { id: pageId } });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "site_settings.page_deleted",
        targetType: "SitePage",
        targetId: pageId,
        details: { name: page.name, slug: page.slug },
      },
    });

    return { message: `Page "${page.name}" deleted`, id: pageId };
  }

  private async ensureDefaultPages() {
    const count = await this.prisma.sitePage.count();
    if (count > 0) return;

    const now = new Date();
    for (const def of DEFAULT_PAGES) {
      const created = await this.prisma.sitePage
        .create({
          data: {
            name: def.name,
            slug: def.slug,
            group: def.group,
            pageTitle: def.pageTitle,
            metaDescription: def.metaDescription,
            status: SitePageStatus.PUBLISHED,
            indexable: true,
            sections: def.sections as unknown as Prisma.InputJsonValue,
            publishedAt: now,
          },
        })
        .catch(() => null);

      if (created) {
        await this.prisma.sitePageVersion.create({
          data: {
            pageId: created.id,
            versionNumber: 1,
            summary: "Initial published version",
            pageTitle: created.pageTitle,
            metaDescription: created.metaDescription,
            status: created.status,
            indexable: created.indexable,
            sections: created.sections as Prisma.InputJsonValue,
            createdByName: "Super Admin",
          },
        });
      }
    }
  }

  private async createVersionSnapshot(
    pageId: string,
    summary: string,
    actorId: string,
  ) {
    const [page, latest, actor] = await Promise.all([
      this.prisma.sitePage.findUnique({ where: { id: pageId } }),
      this.prisma.sitePageVersion.findFirst({
        where: { pageId },
        orderBy: { versionNumber: "desc" },
        select: { versionNumber: true },
      }),
      this.prisma.user.findUnique({
        where: { id: actorId },
        select: {
          email: true,
          profile: {
            select: { displayName: true, firstName: true, lastName: true },
          },
        },
      }),
    ]);

    const actorName =
      actor?.profile?.displayName?.trim() ||
      [actor?.profile?.firstName, actor?.profile?.lastName]
        .filter(Boolean)
        .join(" ")
        .trim() ||
      actor?.email ||
      "Super Admin";

    return this.prisma.sitePageVersion.create({
      data: {
        pageId,
        versionNumber: (latest?.versionNumber ?? 0) + 1,
        summary,
        pageTitle: page?.pageTitle ?? "",
        metaDescription: page?.metaDescription ?? "",
        status: page?.status ?? SitePageStatus.DRAFT,
        indexable: page?.indexable ?? true,
        sections: (page?.sections ?? []) as Prisma.InputJsonValue,
        createdById: actorId,
        createdByName: actorName,
      },
    });
  }

  private normalizeSlug(slug: string): string {
    const trimmed = slug.trim();
    if (!trimmed || trimmed === "/") return "/";
    const withLeading = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
    return withLeading.replace(/\/+$/, "").toLowerCase();
  }

  private asSections(value: unknown): SitePageSection[] {
    return Array.isArray(value) ? (value as SitePageSection[]) : [];
  }

  private defaultTitleForSection(type: SiteSectionType): string {
    switch (type) {
      case SiteSectionType.NAVIGATION:
        return "Navigation Bar";
      case SiteSectionType.HERO:
        return "Hero Section";
      case SiteSectionType.STATS:
        return "Platform Statistics";
      case SiteSectionType.FEATURES:
        return "Key Features";
      case SiteSectionType.CONTENT_GRID:
        return "Latest Content";
      case SiteSectionType.CTA:
        return "Call to Action";
      case SiteSectionType.ANNOUNCEMENT:
        return "Announcement Banner";
      default:
        return "Custom Section";
    }
  }
}
