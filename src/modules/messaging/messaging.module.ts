import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { MessagingController } from "./messaging.controller";
import { MessagingInboxController } from "./messaging-inbox.controller";
import { MessagingInboxService } from "./messaging-inbox.service";
import { PresenceService } from "./presence.service";
import { RealtimeService } from "./realtime.service";
import { MessagingSafetyService } from "./messaging-safety.service";
import { MessagingGroupsService } from "./messaging-groups.service";
import { MessagingCallsService } from "./messaging-calls.service";
import { MessagingAdminController } from "./messaging-admin.controller";
import { MessagingService } from "./messaging.service";
import { MessagingGateway } from "./messaging.gateway";
import { NotificationsModule } from "../notifications/notifications.module";
import { StorageModule } from "../storage/storage.module";

@Module({
  imports: [
    NotificationsModule,
    StorageModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>("JWT_ACCESS_SECRET"),
        signOptions: {
          expiresIn: config.get<string>("JWT_ACCESS_EXPIRY", "15m") as any,
        },
      }),
    }),
  ],
  // The inbox controller comes first so its fixed paths beat GET /messages/:conversationId.
  controllers: [
    MessagingInboxController,
    MessagingController,
    MessagingAdminController,
  ],
  providers: [
    MessagingService,
    MessagingGateway,
    MessagingInboxService,
    PresenceService,
    RealtimeService,
    MessagingSafetyService,
    MessagingGroupsService,
    MessagingCallsService,
  ],
  exports: [MessagingService, PresenceService, MessagingSafetyService],
})
export class MessagingModule {}
