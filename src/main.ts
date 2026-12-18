import { NestFactory } from "@nestjs/core";
import { NestExpressApplication } from "@nestjs/platform-express";
import { ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { AppModule } from "./app.module";
import { setupSwagger } from "@common/swagger/swagger.setup";
import { GlobalExceptionFilter } from "@common/filters/global-exception.filter";

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const configService = app.get(ConfigService);

  // Behind Render/nginx the socket address is the proxy's. Trusting exactly the configured hops makes req.ip
  // the real client (rate limits, lockouts, audit) without letting clients spoof X-Forwarded-For.
  app.set("trust proxy", parseTrustProxy(configService));

  app.use(helmet());
  app.use(cookieParser());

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
    exposedHeaders: [
      "X-Idempotency-Replayed",
      "X-Audit-Integrity-SHA256",
      "Content-Disposition",
    ],
  });

  const apiPrefix = configService.get<string>("API_PREFIX", "api/v1");
  app.setGlobalPrefix(apiPrefix);

  app.useGlobalFilters(new GlobalExceptionFilter());

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // API docs are opt-in outside local development, so staging and production never expose them by accident.
  const swaggerFlag = configService.get<string>("ENABLE_SWAGGER");
  const swaggerOn =
    swaggerFlag !== undefined && swaggerFlag !== ""
      ? String(swaggerFlag).toLowerCase() === "true"
      : configService.get<string>("NODE_ENV") === "development";
  if (swaggerOn) {
    setupSwagger(app);
  }

  const requiredEnvVars = ["JWT_ACCESS_SECRET", "DATABASE_URL"];
  for (const key of requiredEnvVars) {
    if (!configService.get<string>(key)) {
      const safeKey = key.replace(/[\r\n]/g, "");
      throw new Error(`Missing required environment variable: ${safeKey}`);
    }
  }

  app.enableShutdownHooks();
  const port = configService.get<number>("PORT", 3000);
  const safePort = Math.floor(Number(port));
  await app.listen(safePort);
  process.stdout.write("🚀 Web3Broadcast API is running\n");
  if (swaggerOn) process.stdout.write("📖 Swagger docs at /api/docs\n");
}

/** TRUST_PROXY: a hop count ("1"), "true"/"false", or a list of trusted addresses/subnets. Defaults to 1 in production. */
function parseTrustProxy(config: ConfigService): boolean | number | string {
  const raw = (config.get<string>("TRUST_PROXY") ?? "").toString().trim();
  if (!raw) return config.get<string>("NODE_ENV") === "production" ? 1 : false;
  if (raw === "true") return true;
  if (raw === "false") return false;
  if (/^\d+$/.test(raw)) return Number(raw);
  return raw;
}

bootstrap().catch((error) => {
  process.stderr.write(`Fatal startup error: ${error?.message ?? error}\n`);
  process.exit(1);
});
