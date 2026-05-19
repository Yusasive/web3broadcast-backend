import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import {
  UpdatePublisherNotificationsDto,
  UpdatePublisherPrivacyDto,
  UpdatePublishingRefsDto,
} from "./dto/publisher.dto";

@Injectable()
export class PublisherSettingsService {
  constructor(private prisma: PrismaService) {}

  // ─── Publishing References ────────────────────────────────────────────────────

  async getPublishingRefs(userId: string) {
    const settings = await this._getOrCreate(userId);
    return {
      displayAsVerified: settings.displayAsVerified,
      allowCollaborators: settings.allowCollaborators,
      autoPublishArticles: settings.autoPublishArticles,
    };
  }

  async updatePublishingRefs(userId: string, dto: UpdatePublishingRefsDto) {
    const settings = await this._getOrCreate(userId);
    const updated = await this.prisma.userSettings.update({
      where: { id: settings.id },
      data: {
        ...(dto.displayAsVerified !== undefined && {
          displayAsVerified: dto.displayAsVerified,
        }),
        ...(dto.allowCollaborators !== undefined && {
          allowCollaborators: dto.allowCollaborators,
        }),
        ...(dto.autoPublishArticles !== undefined && {
          autoPublishArticles: dto.autoPublishArticles,
        }),
      },
    });
    return {
      displayAsVerified: updated.displayAsVerified,
      allowCollaborators: updated.allowCollaborators,
      autoPublishArticles: updated.autoPublishArticles,
    };
  }

  // ─── Publisher Privacy & Visibility ──────────────────────────────────────────

  async getPublisherPrivacy(userId: string) {
    const settings = await this._getOrCreate(userId);
    return {
      publicProfile: settings.publicProfile,
      displayWallet: settings.displayWallet,
      showActivityHistory: settings.showActivityHistory,
      showMetrics: settings.showMetrics,
    };
  }

  async updatePublisherPrivacy(userId: string, dto: UpdatePublisherPrivacyDto) {
    const settings = await this._getOrCreate(userId);
    const updated = await this.prisma.userSettings.update({
      where: { id: settings.id },
      data: {
        ...(dto.publicProfile !== undefined && {
          publicProfile: dto.publicProfile,
        }),
        ...(dto.displayWallet !== undefined && {
          displayWallet: dto.displayWallet,
        }),
        ...(dto.showActivityHistory !== undefined && {
          showActivityHistory: dto.showActivityHistory,
        }),
        ...(dto.showMetrics !== undefined && {
          showMetrics: dto.showMetrics,
        }),
      },
    });
    return {
      publicProfile: updated.publicProfile,
      displayWallet: updated.displayWallet,
      showActivityHistory: updated.showActivityHistory,
      showMetrics: updated.showMetrics,
    };
  }

  // ─── Publisher Notification Preferences ──────────────────────────────────────

  async getPublisherNotifications(userId: string) {
    const settings = await this._getOrCreate(userId);
    return {
      contentEngagementAlerts: settings.contentEngagementAlerts,
      platformAnnouncements: settings.platformAnnouncements,
      collaborationInvitations: settings.collaborationInvitations,
      approvedArticlesAlerts: settings.approvedArticlesAlerts,
    };
  }

  async updatePublisherNotifications(
    userId: string,
    dto: UpdatePublisherNotificationsDto,
  ) {
    const settings = await this._getOrCreate(userId);

    // Persist to UserSettings (publisher-specific toggles)
    const updated = await this.prisma.userSettings.update({
      where: { id: settings.id },
      data: {
        ...(dto.contentEngagementAlerts !== undefined && {
          contentEngagementAlerts: dto.contentEngagementAlerts,
        }),
        ...(dto.platformAnnouncements !== undefined && {
          platformAnnouncements: dto.platformAnnouncements,
        }),
        ...(dto.collaborationInvitations !== undefined && {
          collaborationInvitations: dto.collaborationInvitations,
        }),
        ...(dto.approvedArticlesAlerts !== undefined && {
          approvedArticlesAlerts: dto.approvedArticlesAlerts,
        }),
      },
    });

    // Mirror into NotificationPreference table so the general notification
    // system respects these publisher-specific toggles.
    const typeMap: Array<{
      key: keyof UpdatePublisherNotificationsDto;
      type: string;
    }> = [
      { key: "contentEngagementAlerts", type: "CONTENT_ENGAGEMENT" },
      { key: "platformAnnouncements", type: "PLATFORM_ANNOUNCEMENTS" },
      { key: "collaborationInvitations", type: "COLLABORATION_INVITATIONS" },
      { key: "approvedArticlesAlerts", type: "APPROVED_ARTICLES" },
    ];

    await Promise.all(
      typeMap
        .filter(({ key }) => dto[key] !== undefined)
        .map(({ key, type }) =>
          this.prisma.notificationPreference.upsert({
            where: { userId_type: { userId, type } },
            update: { inApp: dto[key] as boolean, email: dto[key] as boolean },
            create: {
              userId,
              type,
              inApp: dto[key] as boolean,
              email: dto[key] as boolean,
            },
          }),
        ),
    );

    return {
      contentEngagementAlerts: updated.contentEngagementAlerts,
      platformAnnouncements: updated.platformAnnouncements,
      collaborationInvitations: updated.collaborationInvitations,
      approvedArticlesAlerts: updated.approvedArticlesAlerts,
    };
  }

  // ─── Private helpers ─────────────────────────────────────────────────────────

  private async _getOrCreate(userId: string) {
    const existing = await this.prisma.userSettings.findUnique({
      where: { userId },
    });
    if (existing) return existing;

    return this.prisma.userSettings.create({ data: { userId } });
  }
}
