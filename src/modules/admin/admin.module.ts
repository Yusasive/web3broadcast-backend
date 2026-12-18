import { Module } from "@nestjs/common";
import { AdminController } from "./admin.controller";
import { AccountRecoveryPublicController } from "./account-recovery-public.controller";
import { ContentReportsController } from "./content-reports.controller";
import { SitePagesPublicController } from "./site-pages-public.controller";
import { BannersPublicController } from "./banners-public.controller";
import { SocialPartnersPublicController } from "./social-partners-public.controller";
import { FooterPublicController } from "./footer-public.controller";
import { AdminService } from "./admin.service";
import { AdminOverviewService } from "./admin-overview.service";
import { AdminUsersService } from "./admin-users.service";
import { AdminBadgesService } from "./admin-badges.service";
import { AdminAccountActionsService } from "./admin-account-actions.service";
import { AdminAccountRecoveryService } from "./admin-account-recovery.service";
import { AdminContentService } from "./admin-content.service";
import { AdminExternalSourcesService } from "./admin-external-sources.service";
import { AdminReportedContentService } from "./admin-reported-content.service";
import { AdminSyncedContentService } from "./admin-synced-content.service";
import { AdminManagementService } from "./admin-management.service";
import { AdminAuditService } from "./admin-audit.service";
import { AdminLoginHistoryService } from "./admin-login-history.service";
import { AdminMessagesService } from "./admin-messages.service";
import { AdminAnalyticsService } from "./admin-analytics.service";
import { AdminSiteSettingsService } from "./admin-site-settings.service";
import { AdminBannersService } from "./admin-banners.service";
import { AdminSocialPartnersService } from "./admin-social-partners.service";
import { AdminFooterService } from "./admin-footer.service";
import { AdminNotificationsService } from "./admin-notifications.service";
import { AdminProfileService } from "./admin-profile.service";
import { AdminPermissionGuard } from "../../common/guards";
import { EmailModule } from "../email/email.module";
import { MessagingModule } from "../messaging/messaging.module";
import { NotificationsModule } from "../notifications/notifications.module";

@Module({
  imports: [EmailModule, MessagingModule, NotificationsModule],
  controllers: [
    AdminController,
    AccountRecoveryPublicController,
    ContentReportsController,
    SitePagesPublicController,
    BannersPublicController,
    SocialPartnersPublicController,
    FooterPublicController,
  ],
  providers: [
    AdminService,
    AdminOverviewService,
    AdminUsersService,
    AdminBadgesService,
    AdminAccountActionsService,
    AdminAccountRecoveryService,
    AdminContentService,
    AdminExternalSourcesService,
    AdminReportedContentService,
    AdminSyncedContentService,
    AdminManagementService,
    AdminAuditService,
    AdminLoginHistoryService,
    AdminMessagesService,
    AdminAnalyticsService,
    AdminSiteSettingsService,
    AdminBannersService,
    AdminSocialPartnersService,
    AdminFooterService,
    AdminNotificationsService,
    AdminProfileService,
    AdminPermissionGuard,
  ],
  exports: [
    AdminService,
    AdminOverviewService,
    AdminUsersService,
    AdminBadgesService,
    AdminAccountActionsService,
    AdminAccountRecoveryService,
    AdminContentService,
    AdminExternalSourcesService,
    AdminReportedContentService,
    AdminSyncedContentService,
    AdminManagementService,
    AdminAuditService,
    AdminLoginHistoryService,
    AdminMessagesService,
    AdminAnalyticsService,
    AdminSiteSettingsService,
    AdminBannersService,
    AdminSocialPartnersService,
    AdminFooterService,
    AdminNotificationsService,
    AdminProfileService,
    AdminPermissionGuard,
  ],
})
export class AdminModule {}
