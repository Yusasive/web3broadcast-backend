import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import * as cookieParser from 'cookie-parser';
import { AppModule } from '../src/app.module';
import { GlobalExceptionFilter } from '../src/common/filters/global-exception.filter';

/**
 * E2E tests require a running PostgreSQL + Redis instance.
 * Set TEST_DATABASE_URL and TEST_REDIS_URL env vars, or use docker-compose.
 *
 * Run with: npm run test:e2e
 */
describe('Auth E2E', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1');
    app.useGlobalFilters(new GlobalExceptionFilter());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  // ── Health ────────────────────────────────────────────────────

  it('GET /api/v1/health returns 200', () => {
    return request(app.getHttpServer())
      .get('/api/v1/health')
      .expect(200);
  });

  // ── Protected route without JWT ───────────────────────────────

  it('GET /api/v1/users/me returns 401 without token', () => {
    return request(app.getHttpServer())
      .get('/api/v1/users/me')
      .expect(401);
  });

  // ── Register ──────────────────────────────────────────────────

  it('POST /api/v1/auth/register returns 400 on missing fields', () => {
    return request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({})
      .expect(400);
  });

  // ── Login with wrong credentials ──────────────────────────────

  it('POST /api/v1/auth/login returns 401 on bad credentials', () => {
    return request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'nobody@example.com', password: 'wrongpassword' })
      .expect(401);
  });

  // ── Public article list ───────────────────────────────────────

  it('GET /api/v1/articles returns 200 without auth', () => {
    return request(app.getHttpServer())
      .get('/api/v1/articles')
      .expect(200);
  });
});
