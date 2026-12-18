import { Module, MiddlewareConsumer, NestModule } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { JwtModule } from "@nestjs/jwt";
import * as Joi from "joi";
import { RequestIdMiddleware } from "./common/middleware/request-id.middleware";
import { IdempotencyMiddleware } from "./common/idempotency/idempotency.middleware";
import { HealthController } from "./health.controller";
import { ThrottlerModule, ThrottlerGuard } from "@nestjs/throttler";
import { ScheduleModule } from "@nestjs/schedule";
import { APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { StorageKeyInterceptor } from "./common/interceptors/storage-key.interceptor";
import { PrismaModule } from "./prisma/prisma.module";
import { RedisModule } from "./redis/redis.module";
import { WorkspaceModule } from "./common/workspace/workspace.module";
import { GeoIpModule } from "./common/geoip/geoip.module";
import { WebAuthnModule } from "./common/webauthn/webauthn.module";
import { IpBlocklistModule } from "./common/security/ip-blocklist.module";
import { RedisService } from "./redis/redis.service";
import { RedisThrottlerStorage } from "./common/rate-limit/redis-throttler.storage";
import { CircuitBreakerModule } from "./common/circuit-breaker/circuit-breaker.module";
import { IdempotencyModule } from "./common/idempotency/idempotency.module";
import { ChaosModule } from "./common/chaos/chaos.module";
import { AuthModule } from "./modules/auth/auth.module";
import { UsersModule } from "./modules/users/users.module";
import { ArticlesModule } from "./modules/articles/articles.module";
import { JobsModule } from "./modules/jobs/jobs.module";
import { AirdropsModule } from "./modules/airdrops/airdrops.module";
import { AmbassadorModule } from "./modules/ambassador/ambassador.module";
import { ProjectsModule } from "./modules/projects/projects.module";
import { ResearchModule } from "./modules/research/research.module";
import { ContactModule } from "./modules/contact/contact.module";
import { PagesModule } from "./modules/pages/pages.module";
import { BannersModule } from "./modules/banners/banners.module";
import { MessagingModule } from "./modules/messaging/messaging.module";
import { NotificationsModule } from "./modules/notifications/notifications.module";
import { StorageModule } from "./modules/storage/storage.module";
import { SearchModule } from "./modules/search/search.module";
import { AdminModule } from "./modules/admin/admin.module";
import { EmailModule } from "./modules/email/email.module";
import { ExportsModule } from "./modules/exports/exports.module";
import { I18nModule } from "./modules/i18n/i18n.module";
import { GeoModule } from "./modules/geo/geo.module";
import { SubscribersModule } from "./modules/subscribers/subscribers.module";
import { DashboardModule } from "./modules/dashboard/dashboard.module";
import { SavedItemsModule } from "./modules/saved-items/saved-items.module";
import { IndividualSettingsModule } from "./modules/individual-settings/individual-settings.module";
import { StartupHubModule } from "./modules/startup-hub/startup-hub.module";
import { PublisherModule } from "./modules/publisher/publisher.module";
import { ProjectOwnerModule } from "./modules/project-owner/project-owner.module";
import { EventsModule } from "./modules/events/events.module";
import { CommentSettingsModule } from "./modules/comment-settings/comment-settings.module";
import { FormsModule } from "./modules/forms/forms.module";
import { MultiTokenSenderModule } from "./modules/multi-token-sender/multi-token-sender.module";

@Module({
  controllers: [HealthController],
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ".env",
      validationSchema: Joi.object({
        NODE_ENV: Joi.string()
          .valid("development", "staging", "production")
          .default("development"),
        PORT: Joi.number().default(3000),
        DATABASE_URL: Joi.string().required(),
        REDIS_URL: Joi.string().uri().optional(),
        REDIS_HOST: Joi.string().default("localhost"),
        REDIS_PORT: Joi.number().default(6379),
        REDIS_PASSWORD: Joi.string().allow("").default(""),
        JWT_ACCESS_SECRET: Joi.string().min(32).required(),
        JWT_ACCESS_EXPIRY: Joi.string().default("15m"),
        JWT_REFRESH_SECRET: Joi.string().min(32).required(),
        JWT_REFRESH_EXPIRY: Joi.string()
          .pattern(/^\d+[smhd]$/)
          .default("30d"),
        // Per-role sign-in lifetime, e.g. 5h or 3d (defaults: PROJECT_OWNER 5h, INDIVIDUAL 3d).
        ...Object.fromEntries(
          [
            "INDIVIDUAL",
            "PUBLISHER",
            "PROJECT_OWNER",
            "RESEARCHER",
            "ADMIN",
          ].map((r) => [
            `REFRESH_EXPIRY_${r}`,
            Joi.string()
              .pattern(/^\d+[smhd]$/)
              .allow("")
              .optional(),
          ]),
        ),
        FRONTEND_URL: Joi.string().uri().default("http://localhost:5173"),
        CORS_ORIGINS: Joi.string().default("http://localhost:5173"),
        ADMIN_REQUIRE_2FA: Joi.boolean().allow("").optional(),
        TRUST_PROXY: Joi.string().allow("").optional(),
        ENABLE_SWAGGER: Joi.boolean().allow("").optional(),
        COOKIE_SAMESITE: Joi.string()
          .valid("strict", "lax", "none", "")
          .insensitive()
          .optional(),
        COOKIE_DOMAIN: Joi.string().allow("").optional(),
      }),
    }),

    ThrottlerModule.forRootAsync({
      imports: [RedisModule],
      inject: [RedisService, ConfigService],
      useFactory: (redis: RedisService, config: ConfigService) => ({
        throttlers: [
          {
            name: "default",
            ttl: Number(config.get("THROTTLE_TTL")) || 60_000,
            limit: Number(config.get("THROTTLE_LIMIT")) || 300,
          },
        ],
        storage: new RedisThrottlerStorage(redis),
      }),
    }),

    CircuitBreakerModule,
    IdempotencyModule,
    ChaosModule,

    ScheduleModule.forRoot(),

    PrismaModule,
    RedisModule,
    WorkspaceModule,
    GeoIpModule,
    WebAuthnModule,
    IpBlocklistModule,
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>("JWT_ACCESS_SECRET"),
        signOptions: {
          expiresIn: config.get<string>("JWT_ACCESS_EXPIRY", "15m") as any,
        },
      }),
    }),

    AuthModule,
    UsersModule,
    ArticlesModule,
    JobsModule,
    AirdropsModule,
    AmbassadorModule,
    ProjectsModule,
    ResearchModule,
    ContactModule,
    PagesModule,
    BannersModule,
    MessagingModule,
    NotificationsModule,
    StorageModule,
    SearchModule,
    AdminModule,
    EmailModule,
    ExportsModule,
    I18nModule,
    GeoModule,
    SubscribersModule,
    DashboardModule,
    SavedItemsModule,
    IndividualSettingsModule,
    PublisherModule,
    ProjectOwnerModule,
    CommentSettingsModule,
    MultiTokenSenderModule,
    FormsModule,
    EventsModule,
    StartupHubModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    { provide: APP_INTERCEPTOR, useClass: StorageKeyInterceptor },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestIdMiddleware).forRoutes("*");
    consumer.apply(IdempotencyMiddleware).forRoutes("*");
  }
}
