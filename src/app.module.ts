import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { PrismaModule } from './prisma/prisma.module';
import { RedisModule } from './redis/redis.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { NewsModule } from './modules/news/news.module';
import { ArticlesModule } from './modules/articles/articles.module';
import { JobsModule } from './modules/jobs/jobs.module';
import { AirdropsModule } from './modules/airdrops/airdrops.module';
import { AmbassadorModule } from './modules/ambassador/ambassador.module';
import { EventsModule } from './modules/events/events.module';
import { ProjectsModule } from './modules/projects/projects.module';
import { ResearchModule } from './modules/research/research.module';
import { ContactModule } from './modules/contact/contact.module';
import { PagesModule } from './modules/pages/pages.module';
import { BannersModule } from './modules/banners/banners.module';
import { MessagingModule } from './modules/messaging/messaging.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { StorageModule } from './modules/storage/storage.module';
import { SearchModule } from './modules/search/search.module';
import { AdminModule } from './modules/admin/admin.module';
import { EmailModule } from './modules/email/email.module';
import { ExportsModule } from './modules/exports/exports.module';
import { I18nModule } from './modules/i18n/i18n.module';
import { GeoModule } from './modules/geo/geo.module';

@Module({
    imports: [
        // ── Config ──
        ConfigModule.forRoot({
            isGlobal: true,
            envFilePath: '.env',
        }),

        // ── Rate Limiting ──
        ThrottlerModule.forRoot([
            {
                name: 'default',
                ttl: 60000,
                limit: 300,
            },
        ]),

        // ── Infrastructure ──
        PrismaModule,
        RedisModule,

        // ── Feature Modules ──
        AuthModule,
        UsersModule,
        NewsModule,
        ArticlesModule,
        JobsModule,
        AirdropsModule,
        AmbassadorModule,
        EventsModule,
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
    ],
    providers: [
        {
            provide: APP_GUARD,
            useClass: ThrottlerGuard,
        },
    ],
})
export class AppModule { }
