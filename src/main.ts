import { NestFactory } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { AppModule } from "./app.module";
import { GlobalExceptionFilter } from "@common/filters/global-exception.filter";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const configService = app.get(ConfigService);

  // ── Security ──
  app.use(helmet());
  app.use(cookieParser());

  // ── CORS ──
  const corsOrigins = configService
    .get<string>("CORS_ORIGINS", "http://localhost:5173")
    .split(",")
    .map((o) => o.trim());

  if (
    configService.get<string>("NODE_ENV") === "production" &&
    corsOrigins.some((o) => o === "*")
  ) {
    throw new Error(
      "CORS wildcard origin ('*') is not allowed in production. Set CORS_ORIGINS to your actual frontend domain(s).",
    );
  }

  app.enableCors({
    origin: corsOrigins,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "Accept-Language",
      "X-Idempotency-Key",
    ],
    exposedHeaders: ["X-Idempotency-Replayed"],
  });

  // ── Global Prefix ──
  const apiPrefix = configService.get<string>("API_PREFIX", "api/v1");
  app.setGlobalPrefix(apiPrefix);

  // ── Exception Handling ──
  app.useGlobalFilters(new GlobalExceptionFilter());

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
  if (configService.get<string>("NODE_ENV") !== "production") {
    const swaggerConfig = new DocumentBuilder()
      .setTitle("Web3Broadcast API")
      .setDescription("Web3Broadcast Backend API — All-in-one Web3 platform")
      .setVersion("1.0")
      .addBearerAuth(
        { type: "http", scheme: "bearer", bearerFormat: "JWT" },
        "access-token",
      )
      .addCookieAuth("refreshToken", {
        type: "apiKey",
        in: "cookie",
        name: "refreshToken",
      })
      .addTag("Auth", "Authentication & authorization")
      .addTag("Users", "User management")
      .addTag("Articles", "Articles, news, insights & events")
      .addTag("Jobs", "Job listings")
      .addTag("Airdrops", "Airdrops, bounties & testnets")
      .addTag("Ambassador", "Ambassador programs")
      .addTag("Projects", "Project directory")
      .addTag(
        "Research",
        "Researcher dashboard — KPIs & auth score, paper library with versioning, " +
          "upload & manage papers, academic history (education, awards, linked institutions, grants), " +
          "professional history (career roadmap), and public researcher profiles",
      )
      .addTag("Contact", "Contact form")
      .addTag("Pages", "Static pages CMS")
      .addTag("Banners", "Advertisements & banners")
      .addTag(
        "Messages",
        "Internal messaging — direct conversations, contextual compose (job/airdrop/ambassador/project), " +
          "drafts, and system-generated threads (editorial review, account support, automated notices)",
      )
      .addTag(
        "Notifications",
        "In-app notifications and per-type delivery preferences (in-app/email), gated by a master switch, " +
          "quiet hours, and an optional daily digest",
      )
      .addTag("Storage", "File storage")
      .addTag("Search", "Global search")
      .addTag("Exports", "Data export")
      .addTag("Geo", "Geo-detection")
      .addTag("Admin", "Admin panel")
      .addTag(
        "Individual Dashboard",
        "Personal overview, KPIs, activity feed, recommendations, and activity export (XLSX/PDF)",
      )
      .addTag(
        "Saved Items",
        "Save and manage jobs, airdrops, and research papers",
      )
      .addTag(
        "Individual Settings",
        "Profile, security, wallet, preferences, privacy, integrations, appearance, danger zone",
      )
      .addTag(
        "Publisher",
        "Publisher dashboard — overview KPIs, analytics, articles, comments, followers, participations, public profile, and publisher-specific settings",
      )
      .addTag(
        "Project Owner",
        "Project owner dashboard — overview KPIs (articles, airdrop participants, ambassador applicants, job applications), " +
          "recent activity, active listings, last applicants, program progress, " +
          "article management, and unified application management (job pipeline + ambassador status)",
      )
      .addTag(
        "Startup Hub",
        "Startup listings and contributor discovery — browse/search startups and contributors, " +
          "manage your own listings and roles, express interest or reach out, accept/decline/withdraw " +
          "connections, and build a contributor profile",
      )
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup("api/docs", app, document, {
      swaggerOptions: {
        persistAuthorization: true,
      },
    });
  }

  // ── Startup Checks ──
  const requiredEnvVars = ["JWT_ACCESS_SECRET", "DATABASE_URL"];
  for (const key of requiredEnvVars) {
    if (!configService.get<string>(key)) {
      const safeKey = key.replace(/[\r\n]/g, "");
      throw new Error(`Missing required environment variable: ${safeKey}`);
    }
  }

  // ── Start ──
  app.enableShutdownHooks();
  const port = configService.get<number>("PORT", 3000);
  const safePort = Math.floor(Number(port));
  await app.listen(safePort);
  process.stdout.write("🚀 Web3Broadcast API is running\n");
  process.stdout.write("📖 Swagger docs at /api/docs\n");
}

bootstrap().catch((error) => {
  process.stderr.write(`Fatal startup error: ${error?.message ?? error}\n`);
  process.exit(1);
});
