import { NestFactory } from '@nestjs/core';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import * as cookieParser from 'cookie-parser';
import { AppModule } from './app.module';

async function bootstrap() {
    const app = await NestFactory.create(AppModule);
    const configService = app.get(ConfigService);

    // ── Security ──
    app.use(helmet());
    app.use(cookieParser());

    // ── CORS ──
    const corsOrigins = configService
        .get<string>('CORS_ORIGINS', 'http://localhost:5173')
        .split(',')
        .map((o) => o.trim());

    app.enableCors({
        origin: corsOrigins,
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization', 'Accept-Language'],
    });

    // ── Global Prefix ──
    const apiPrefix = configService.get<string>('API_PREFIX', 'api/v1');
    app.setGlobalPrefix(apiPrefix);

    // ── Validation ──
    app.useGlobalPipes(
        new ValidationPipe({
            whitelist: true,
            forbidNonWhitelisted: true,
            transform: true,
            transformOptions: { enableImplicitConversion: true },
        }),
    );

    // ── Swagger / OpenAPI ──
    if (configService.get<string>('NODE_ENV') !== 'production') {
        const swaggerConfig = new DocumentBuilder()
            .setTitle('Web3Broadcast API')
            .setDescription('Web3Broadcast Backend API — All-in-one Web3 platform')
            .setVersion('1.0')
            .addBearerAuth(
                { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
                'access-token',
            )
            .addCookieAuth('refreshToken', {
                type: 'apiKey',
                in: 'cookie',
                name: 'refreshToken',
            })
            .addTag('Auth', 'Authentication & authorization')
            .addTag('Users', 'User management')
            .addTag('News', 'Admin news posts')
            .addTag('Articles', 'User articles')
            .addTag('Jobs', 'Job listings')
            .addTag('Airdrops', 'Airdrops, bounties & testnets')
            .addTag('Ambassador', 'Ambassador programs')
            .addTag('Events', 'Events')
            .addTag('Projects', 'Project directory')
            .addTag('Research', 'Research papers')
            .addTag('Contact', 'Contact form')
            .addTag('Pages', 'Static pages CMS')
            .addTag('Banners', 'Advertisements & banners')
            .addTag('Messages', 'Internal messaging')
            .addTag('Notifications', 'Notifications')
            .addTag('Storage', 'File storage')
            .addTag('Search', 'Global search')
            .addTag('Exports', 'Data export')
            .addTag('Geo', 'Geo-detection')
            .addTag('Admin', 'Admin panel')
            .build();

        const document = SwaggerModule.createDocument(app, swaggerConfig);
        SwaggerModule.setup('api/docs', app, document, {
            swaggerOptions: {
                persistAuthorization: true,
            },
        });
    }

    // ── Start ──
    const port = configService.get<number>('PORT', 3000);
    await app.listen(port);
    console.log(`🚀 Web3Broadcast API running on http://localhost:${port}`);
    console.log(
        `📖 Swagger docs at http://localhost:${port}/api/docs`,
    );
}

bootstrap();
