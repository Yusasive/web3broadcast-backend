import { Injectable, NotFoundException } from "@nestjs/common";
import { EcosystemPartner, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import {
  CreatePartnerDto,
  CreateSocialLinkDto,
  MoveDirection,
  PartnerTier,
  PartnerTrackEvent,
  SocialIconDisplayStyle,
  TogglePartnerFeatureDto,
  UpdatePartnerDto,
  UpdateSocialLinkDto,
  UpdateSocialPartnersSettingsDto,
} from "./dto/admin-social-partners.dto";

const SETTINGS_CONFIG_ID = "social_partners_settings";

export interface SocialPartnersSettings {
  showSocialIconsInHeader: boolean;
  showSocialIconsInFooter: boolean;
  showFollowerCounts: boolean;
  partnerLogoStripOnHomepage: boolean;
  featuredPartnerSection: boolean;
  openLinksInNewTab: boolean;
  showPartnerClickCounts: boolean;
  animatePartnerStrip: boolean;
  iconDisplayStyle: SocialIconDisplayStyle;
}

const DEFAULT_SETTINGS: SocialPartnersSettings = {
  showSocialIconsInHeader: false,
  showSocialIconsInFooter: true,
  showFollowerCounts: false,
  partnerLogoStripOnHomepage: true,
  featuredPartnerSection: true,
  openLinksInNewTab: true,
  showPartnerClickCounts: false,
  animatePartnerStrip: true,
  iconDisplayStyle: SocialIconDisplayStyle.ROUNDED_SQUARES,
};

const DEFAULT_SOCIAL_LINKS = [
  {
    platform: "X (Twitter)",
    handle: "@Web3Broadcast",
    profileUrl: "https://twitter.com/web3broadcast",
    followerCount: "48.2K",
    placements: ["FOOTER", "CONTACT_PAGE"],
    displayOrder: 1,
    visible: true,
  },
  {
    platform: "Telegram",
    handle: "t.me/web3broadcast",
    profileUrl: "https://t.me/web3broadcast",
    followerCount: "32.4K",
    placements: ["FOOTER", "CONTACT_PAGE"],
    displayOrder: 2,
    visible: true,
  },
  {
    platform: "Discord",
    handle: "discord.gg/web3b",
    profileUrl: "https://discord.gg/web3broadcast",
    followerCount: "21.8K",
    placements: ["FOOTER", "CONTACT_PAGE"],
    displayOrder: 3,
    visible: true,
  },
  {
    platform: "LinkedIn",
    handle: "web3broadcast",
    profileUrl: "https://linkedin.com/company/web3broadcast",
    followerCount: "12.1K",
    placements: ["FOOTER", "CONTACT_PAGE"],
    displayOrder: 4,
    visible: true,
  },
  {
    platform: "YouTube",
    handle: "@Web3BroadcastTV",
    profileUrl: "https://youtube.com/@web3broadcast",
    followerCount: "8.4K",
    placements: ["FOOTER", "CONTACT_PAGE"],
    displayOrder: 5,
    visible: true,
  },
  {
    platform: "Instagram",
    handle: "@web3broadcast",
    profileUrl: "https://instagram.com/web3broadcast",
    followerCount: "6.2K",
    placements: [],
    displayOrder: 6,
    visible: false,
  },
];

@Injectable()
export class AdminSocialPartnersService {
  constructor(private readonly prisma: PrismaService) {}

  async getOverview() {
    await this.ensureDefaultSocials();

    const [socialLinks, partners, settings] = await Promise.all([
      this.prisma.platformSocialLink.findMany({
        orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
      }),
      this.prisma.ecosystemPartner.findMany({
        orderBy: [
          { isFeatured: "desc" },
          { displayOrder: "asc" },
          { createdAt: "asc" },
        ],
      }),
      this.getSettings(),
    ]);

    return {
      socialCount: socialLinks.length,
      partnerCount: partners.length,
      socialLinks,
      partners: partners.map((p) => this.formatPartner(p)),
      settings,
    };
  }

  async createSocialLink(dto: CreateSocialLinkDto, actorId: string) {
    const count = await this.prisma.platformSocialLink.count();
    const created = await this.prisma.platformSocialLink.create({
      data: {
        platform: dto.platform.trim(),
        handle: dto.handle.trim(),
        profileUrl: dto.profileUrl.trim(),
        followerCount: dto.followerCount?.trim() ?? "",
        placements: dto.placements ?? ["FOOTER"],
        displayOrder: dto.displayOrder ?? count + 1,
        visible: dto.visible ?? true,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "social_partners.social_created",
        targetType: "PlatformSocialLink",
        targetId: created.id,
        details: { platform: created.platform, handle: created.handle },
      },
    });

    return {
      message: "Changes saved and published to the platform",
      data: created,
    };
  }

  async updateSocialLink(
    id: string,
    dto: UpdateSocialLinkDto,
    actorId: string,
  ) {
    const existing = await this.prisma.platformSocialLink.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException("Social platform not found");
    }

    const updated = await this.prisma.platformSocialLink.update({
      where: { id },
      data: {
        platform: dto.platform ?? existing.platform,
        handle: dto.handle ?? existing.handle,
        profileUrl: dto.profileUrl ?? existing.profileUrl,
        followerCount: dto.followerCount ?? existing.followerCount,
        placements: dto.placements ?? existing.placements,
        displayOrder: dto.displayOrder ?? existing.displayOrder,
        visible: dto.visible ?? existing.visible,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "social_partners.social_updated",
        targetType: "PlatformSocialLink",
        targetId: id,
        details: { platform: updated.platform, visible: updated.visible },
      },
    });

    return {
      message: "Changes saved and published to the platform",
      data: updated,
    };
  }

  async moveSocialLink(id: string, direction: MoveDirection) {
    const all = await this.prisma.platformSocialLink.findMany({
      orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
    });
    const idx = all.findIndex((s) => s.id === id);
    if (idx === -1) {
      throw new NotFoundException("Social platform not found");
    }

    const targetIdx =
      direction === MoveDirection.UP
        ? Math.max(0, idx - 1)
        : Math.min(all.length - 1, idx + 1);

    if (targetIdx !== idx) {
      const reordered = [...all];
      const [item] = reordered.splice(idx, 1);
      reordered.splice(targetIdx, 0, item);

      await Promise.all(
        reordered.map((s, orderIdx) =>
          this.prisma.platformSocialLink.update({
            where: { id: s.id },
            data: { displayOrder: orderIdx + 1 },
          }),
        ),
      );
    }

    const updated = await this.prisma.platformSocialLink.findMany({
      orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
    });

    return {
      message: `Moving ${all[idx].platform} ${direction.toLowerCase()}`,
      socialLinks: updated,
    };
  }

  async deleteSocialLink(id: string, actorId: string) {
    const existing = await this.prisma.platformSocialLink.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException("Social platform not found");
    }

    await this.prisma.platformSocialLink.delete({ where: { id } });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "social_partners.social_deleted",
        targetType: "PlatformSocialLink",
        targetId: id,
        details: { platform: existing.platform },
      },
    });

    return { message: `${existing.platform} removed`, id };
  }

  async createPartner(dto: CreatePartnerDto, actorId: string) {
    const count = await this.prisma.ecosystemPartner.count();
    const created = await this.prisma.ecosystemPartner.create({
      data: {
        name: dto.name.trim(),
        logoUrl: dto.logoUrl?.trim() ?? null,
        websiteUrl: dto.websiteUrl.trim(),
        category: dto.category?.trim() ?? "Protocol Partner",
        tier: dto.tier ?? PartnerTier.PLATINUM,
        description: dto.description?.trim() ?? "",
        sinceLabel: dto.sinceLabel?.trim() ?? "",
        isFeatured: dto.isFeatured ?? false,
        showInLogoStrip: dto.showInLogoStrip ?? true,
        isActive: dto.isActive ?? true,
        displayOrder: count + 1,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "social_partners.partner_created",
        targetType: "EcosystemPartner",
        targetId: created.id,
        details: { name: created.name, tier: created.tier },
      },
    });

    return {
      message: `Partner "${created.name}" added`,
      data: this.formatPartner(created),
    };
  }

  async updatePartner(id: string, dto: UpdatePartnerDto, actorId: string) {
    const existing = await this.prisma.ecosystemPartner.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException("Partner not found");
    }

    const updated = await this.prisma.ecosystemPartner.update({
      where: { id },
      data: {
        name: dto.name ?? existing.name,
        logoUrl: dto.logoUrl !== undefined ? dto.logoUrl : existing.logoUrl,
        websiteUrl: dto.websiteUrl ?? existing.websiteUrl,
        category: dto.category ?? existing.category,
        tier: dto.tier ?? existing.tier,
        description: dto.description ?? existing.description,
        sinceLabel: dto.sinceLabel ?? existing.sinceLabel,
        isFeatured: dto.isFeatured ?? existing.isFeatured,
        showInLogoStrip: dto.showInLogoStrip ?? existing.showInLogoStrip,
        isActive: dto.isActive ?? existing.isActive,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "social_partners.partner_updated",
        targetType: "EcosystemPartner",
        targetId: id,
        details: { name: updated.name, tier: updated.tier },
      },
    });

    return {
      message: "Changes saved and published to the platform",
      data: this.formatPartner(updated),
    };
  }

  async togglePartnerFeature(
    id: string,
    dto: TogglePartnerFeatureDto,
    actorId: string,
  ) {
    const existing = await this.prisma.ecosystemPartner.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException("Partner not found");
    }

    const updated = await this.prisma.ecosystemPartner.update({
      where: { id },
      data: { isFeatured: dto.isFeatured },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "social_partners.partner_featured_toggled",
        targetType: "EcosystemPartner",
        targetId: id,
        details: { name: updated.name, isFeatured: updated.isFeatured },
      },
    });

    return {
      message: updated.isFeatured
        ? `${updated.name} featured`
        : `${updated.name} unfeatured`,
      data: this.formatPartner(updated),
    };
  }

  async deletePartner(id: string, actorId: string) {
    const existing = await this.prisma.ecosystemPartner.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException("Partner not found");
    }

    await this.prisma.ecosystemPartner.delete({ where: { id } });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "social_partners.partner_deleted",
        targetType: "EcosystemPartner",
        targetId: id,
        details: { name: existing.name },
      },
    });

    return { message: `Partner "${existing.name}" removed`, id };
  }

  async getSettings(): Promise<SocialPartnersSettings> {
    const config = await this.prisma.contentModerationConfig.findUnique({
      where: { id: SETTINGS_CONFIG_ID },
    });
    const stored = this.asRecord(config?.autoModerationRules);
    return {
      showSocialIconsInHeader: this.boolOr(
        stored.showSocialIconsInHeader,
        DEFAULT_SETTINGS.showSocialIconsInHeader,
      ),
      showSocialIconsInFooter: this.boolOr(
        stored.showSocialIconsInFooter,
        DEFAULT_SETTINGS.showSocialIconsInFooter,
      ),
      showFollowerCounts: this.boolOr(
        stored.showFollowerCounts,
        DEFAULT_SETTINGS.showFollowerCounts,
      ),
      partnerLogoStripOnHomepage: this.boolOr(
        stored.partnerLogoStripOnHomepage,
        DEFAULT_SETTINGS.partnerLogoStripOnHomepage,
      ),
      featuredPartnerSection: this.boolOr(
        stored.featuredPartnerSection,
        DEFAULT_SETTINGS.featuredPartnerSection,
      ),
      openLinksInNewTab: this.boolOr(
        stored.openLinksInNewTab,
        DEFAULT_SETTINGS.openLinksInNewTab,
      ),
      showPartnerClickCounts: this.boolOr(
        stored.showPartnerClickCounts,
        DEFAULT_SETTINGS.showPartnerClickCounts,
      ),
      animatePartnerStrip: this.boolOr(
        stored.animatePartnerStrip,
        DEFAULT_SETTINGS.animatePartnerStrip,
      ),
      iconDisplayStyle:
        typeof stored.iconDisplayStyle === "string"
          ? (stored.iconDisplayStyle as SocialIconDisplayStyle)
          : DEFAULT_SETTINGS.iconDisplayStyle,
    };
  }

  async saveSettings(dto: UpdateSocialPartnersSettingsDto, actorId: string) {
    const current = await this.getSettings();
    const next: SocialPartnersSettings = {
      showSocialIconsInHeader:
        dto.showSocialIconsInHeader ?? current.showSocialIconsInHeader,
      showSocialIconsInFooter:
        dto.showSocialIconsInFooter ?? current.showSocialIconsInFooter,
      showFollowerCounts: dto.showFollowerCounts ?? current.showFollowerCounts,
      partnerLogoStripOnHomepage:
        dto.partnerLogoStripOnHomepage ?? current.partnerLogoStripOnHomepage,
      featuredPartnerSection:
        dto.featuredPartnerSection ?? current.featuredPartnerSection,
      openLinksInNewTab: dto.openLinksInNewTab ?? current.openLinksInNewTab,
      showPartnerClickCounts:
        dto.showPartnerClickCounts ?? current.showPartnerClickCounts,
      animatePartnerStrip:
        dto.animatePartnerStrip ?? current.animatePartnerStrip,
      iconDisplayStyle: dto.iconDisplayStyle ?? current.iconDisplayStyle,
    };

    await this.prisma.contentModerationConfig.upsert({
      where: { id: SETTINGS_CONFIG_ID },
      create: {
        id: SETTINGS_CONFIG_ID,
        autoModerationRules: next as unknown as Prisma.InputJsonObject,
        contentPolicy: {},
        updatedById: actorId,
      },
      update: {
        autoModerationRules: next as unknown as Prisma.InputJsonObject,
        updatedById: actorId,
      },
    });

    return {
      message: "Changes saved and published to the platform",
      settings: next,
    };
  }

  async getPublicSocialsAndPartners() {
    await this.ensureDefaultSocials();
    const [socialLinks, partners, settings] = await Promise.all([
      this.prisma.platformSocialLink.findMany({
        where: { visible: true },
        orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
      }),
      this.prisma.ecosystemPartner.findMany({
        where: { isActive: true },
        orderBy: [
          { isFeatured: "desc" },
          { displayOrder: "asc" },
          { createdAt: "asc" },
        ],
      }),
      this.getSettings(),
    ]);

    return {
      socialLinks,
      partners: partners.map((p) => this.formatPartner(p)),
      settings,
    };
  }

  async trackPartnerEvent(id: string, event: PartnerTrackEvent) {
    const existing = await this.prisma.ecosystemPartner.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException("Partner not found");
    }

    await this.prisma.ecosystemPartner.update({
      where: { id },
      data: {
        impressions:
          event === PartnerTrackEvent.IMPRESSION ? { increment: 1 } : undefined,
        clicks:
          event === PartnerTrackEvent.CLICK ? { increment: 1 } : undefined,
      },
    });

    return { ok: true };
  }

  private async ensureDefaultSocials() {
    const count = await this.prisma.platformSocialLink.count();
    if (count > 0) return;
    await this.prisma.platformSocialLink.createMany({
      data: DEFAULT_SOCIAL_LINKS,
    });
  }

  private formatPartner(p: EcosystemPartner) {
    const ctrPct =
      p.impressions > 0 ? Math.round((p.clicks / p.impressions) * 100) : 0;
    return {
      ...p,
      ctrPct,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    };
  }

  private asRecord(value: unknown): Record<string, unknown> {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
    return {};
  }

  private boolOr(value: unknown, fallback: boolean): boolean {
    return typeof value === "boolean" ? value : fallback;
  }
}
