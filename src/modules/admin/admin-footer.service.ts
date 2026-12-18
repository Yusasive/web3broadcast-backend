import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { UpdateFooterConfigDto } from "./dto/admin-footer.dto";

const FOOTER_CONFIG_ID = "site_footer_config";

export interface FooterConfigState {
  branding: {
    logoText: string;
    logoIconUrl: string | null;
    tagline: string;
    logoClickUrl: string;
    showVerifiedTrustBadge: boolean;
    showNewsletterBlock: boolean;
  };
  navigation: {
    columnLayout: 2 | 3 | 4;
    columns: Array<{
      id: string;
      title: string;
      icon: string;
      links: Array<{ id: string; label: string; href: string }>;
    }>;
  };
  newsletter: {
    showNewsletterBlock: boolean;
    heading: string;
    subText: string;
    buttonLabel: string;
    inputPlaceholder: string;
    requireGdprConsent: boolean;
    doubleOptInConfirmation: boolean;
  };
  appearance: {
    backgroundColor: string;
    topGradientAccentBar: boolean;
    columnDividerLines: boolean;
    hoverUnderlineOnLinks: boolean;
    footerPadding: "DEFAULT" | "COMPACT" | "SPACIOUS";
    fontSizeScale: "DEFAULT" | "SMALL" | "LARGE";
  };
  bottomBar: {
    copyrightText: string;
    autoUpdateCopyrightYear: boolean;
    legalLinks: Array<{ id: string; label: string; href: string }>;
    platformStatusIndicator: boolean;
    statusBadgeText: string;
    cookiePreferencesLink: boolean;
  };
  seo: {
    organizationSchemaMarkup: boolean;
    breadcrumbSchema: boolean;
    nofollowLegalLinks: boolean;
    xmlSitemapAutoGeneration: boolean;
    footerAriaLabel: string;
  };
}

const DEFAULT_FOOTER_CONFIG: FooterConfigState = {
  branding: {
    logoText: "Web3Broadcast",
    logoIconUrl: null,
    tagline:
      "The Web3 discovery platform connecting professionals with opportunities, news, and community worldwide.",
    logoClickUrl: "https://web3broadcast.io",
    showVerifiedTrustBadge: false,
    showNewsletterBlock: true,
  },
  navigation: {
    columnLayout: 3,
    columns: [
      {
        id: "col-platform",
        title: "Platform",
        icon: "🚀",
        links: [
          { id: "lnk-news", label: "News", href: "/news" },
          { id: "lnk-jobs", label: "Jobs", href: "/jobs" },
          { id: "lnk-airdrops", label: "Airdrops", href: "/airdrops" },
          { id: "lnk-ambassadors", label: "Ambassadors", href: "/ambassadors" },
          { id: "lnk-events", label: "Events", href: "/events" },
          { id: "lnk-projects", label: "Projects", href: "/projects" },
          { id: "lnk-research", label: "Research", href: "/research" },
        ],
      },
      {
        id: "col-company",
        title: "Company",
        icon: "🏢",
        links: [
          { id: "lnk-about", label: "About us", href: "/about" },
          { id: "lnk-contact", label: "Contact us", href: "/contact" },
        ],
      },
      {
        id: "col-legal",
        title: "Legal",
        icon: "⚖️",
        links: [
          { id: "lnk-privacy", label: "Privacy Policy", href: "/privacy" },
          { id: "lnk-terms", label: "Terms of Service", href: "/terms" },
          { id: "lnk-disclaimer", label: "Disclaimer", href: "/disclaimer" },
          { id: "lnk-dmca", label: "DMCA", href: "/dmca" },
        ],
      },
    ],
  },
  newsletter: {
    showNewsletterBlock: true,
    heading: "Stay Updated",
    subText: "Subscribe to our newsletter for the latest web3 updates.",
    buttonLabel: "Subscribe",
    inputPlaceholder: "Enter your email...",
    requireGdprConsent: true,
    doubleOptInConfirmation: false,
  },
  appearance: {
    backgroundColor: "#0b1222",
    topGradientAccentBar: true,
    columnDividerLines: true,
    hoverUnderlineOnLinks: true,
    footerPadding: "DEFAULT",
    fontSizeScale: "DEFAULT",
  },
  bottomBar: {
    copyrightText: "© 2025 Web3Broadcast. All rights reserved.",
    autoUpdateCopyrightYear: true,
    legalLinks: [
      { id: "bl-privacy", label: "Privacy Policy", href: "/privacy" },
      { id: "bl-terms", label: "Terms of Service", href: "/terms" },
      { id: "bl-disclaimer", label: "Disclaimer", href: "/disclaimer" },
      { id: "bl-dmca", label: "DMCA", href: "/dmca" },
    ],
    platformStatusIndicator: true,
    statusBadgeText: "Built for the Web3 Community",
    cookiePreferencesLink: true,
  },
  seo: {
    organizationSchemaMarkup: true,
    breadcrumbSchema: true,
    nofollowLegalLinks: true,
    xmlSitemapAutoGeneration: true,
    footerAriaLabel: "Site footer — Web3Broadcast",
  },
};

@Injectable()
export class AdminFooterService {
  constructor(private readonly prisma: PrismaService) {}

  async getFooterConfig() {
    const [config, socialLinks] = await Promise.all([
      this.prisma.contentModerationConfig.findUnique({
        where: { id: FOOTER_CONFIG_ID },
      }),
      this.prisma.platformSocialLink.findMany({
        orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
      }),
    ]);

    const stored = this.asRecord(config?.autoModerationRules);
    const state = this.mergeWithDefaults(stored);
    const activeFooterSocials = socialLinks.filter(
      (s) => s.visible && s.placements.includes("FOOTER"),
    );

    return {
      ...state,
      socialLinks,
      activeFooterSocialCount: activeFooterSocials.length,
      updatedAt: config?.updatedAt.toISOString() ?? null,
    };
  }

  async updateFooterConfig(dto: UpdateFooterConfigDto, actorId: string) {
    const current = await this.getFooterConfig();
    const next: FooterConfigState = {
      branding: {
        ...current.branding,
        ...(dto.branding ?? {}),
      } as FooterConfigState["branding"],
      navigation: {
        ...current.navigation,
        ...(dto.navigation ?? {}),
      } as FooterConfigState["navigation"],
      newsletter: {
        ...current.newsletter,
        ...(dto.newsletter ?? {}),
      } as FooterConfigState["newsletter"],
      appearance: {
        ...current.appearance,
        ...(dto.appearance ?? {}),
      } as FooterConfigState["appearance"],
      bottomBar: {
        ...current.bottomBar,
        ...(dto.bottomBar ?? {}),
      } as FooterConfigState["bottomBar"],
      seo: {
        ...current.seo,
        ...(dto.seo ?? {}),
      } as FooterConfigState["seo"],
    };

    const saved = await this.prisma.contentModerationConfig.upsert({
      where: { id: FOOTER_CONFIG_ID },
      create: {
        id: FOOTER_CONFIG_ID,
        autoModerationRules: next as unknown as Prisma.InputJsonObject,
        contentPolicy: {},
        updatedById: actorId,
      },
      update: {
        autoModerationRules: next as unknown as Prisma.InputJsonObject,
        updatedById: actorId,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "site_footer.updated",
        targetType: "SiteFooter",
        targetId: FOOTER_CONFIG_ID,
        details: { sectionsUpdated: Object.keys(dto) },
      },
    });

    const refreshed = await this.getFooterConfig();
    return {
      message: "Footer settings saved and published",
      ...refreshed,
      updatedAt: saved.updatedAt.toISOString(),
    };
  }

  async resetFooterConfig(actorId: string) {
    await this.prisma.contentModerationConfig.upsert({
      where: { id: FOOTER_CONFIG_ID },
      create: {
        id: FOOTER_CONFIG_ID,
        autoModerationRules:
          DEFAULT_FOOTER_CONFIG as unknown as Prisma.InputJsonObject,
        contentPolicy: {},
        updatedById: actorId,
      },
      update: {
        autoModerationRules:
          DEFAULT_FOOTER_CONFIG as unknown as Prisma.InputJsonObject,
        updatedById: actorId,
      },
    });

    const refreshed = await this.getFooterConfig();
    return { message: "Footer reset to defaults", ...refreshed };
  }

  async getPublicFooter() {
    const full = await this.getFooterConfig();
    const currentYear = String(new Date().getFullYear());
    const copyrightText = full.bottomBar.autoUpdateCopyrightYear
      ? full.bottomBar.copyrightText.replace(/\b20\d{2}\b/, currentYear)
      : full.bottomBar.copyrightText;

    return {
      branding: full.branding,
      navigation: full.navigation,
      newsletter: full.newsletter,
      appearance: full.appearance,
      bottomBar: {
        ...full.bottomBar,
        copyrightText,
      },
      seo: full.seo,
      socialLinks: full.socialLinks.filter(
        (s) => s.visible && s.placements.includes("FOOTER"),
      ),
    };
  }

  private mergeWithDefaults(
    stored: Record<string, unknown>,
  ): FooterConfigState {
    return {
      branding: {
        ...DEFAULT_FOOTER_CONFIG.branding,
        ...this.asRecord(stored.branding),
      } as FooterConfigState["branding"],
      navigation: {
        ...DEFAULT_FOOTER_CONFIG.navigation,
        ...this.asRecord(stored.navigation),
      } as FooterConfigState["navigation"],
      newsletter: {
        ...DEFAULT_FOOTER_CONFIG.newsletter,
        ...this.asRecord(stored.newsletter),
      } as FooterConfigState["newsletter"],
      appearance: {
        ...DEFAULT_FOOTER_CONFIG.appearance,
        ...this.asRecord(stored.appearance),
      } as FooterConfigState["appearance"],
      bottomBar: {
        ...DEFAULT_FOOTER_CONFIG.bottomBar,
        ...this.asRecord(stored.bottomBar),
      } as FooterConfigState["bottomBar"],
      seo: {
        ...DEFAULT_FOOTER_CONFIG.seo,
        ...this.asRecord(stored.seo),
      } as FooterConfigState["seo"],
    };
  }

  private asRecord(value: unknown): Record<string, unknown> {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
    return {};
  }
}
