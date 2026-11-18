import { NestFactory } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { AppModule } from "./app.module";
import { setupSwagger } from "@common/swagger/swagger.setup";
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
    setupSwagger(app);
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
