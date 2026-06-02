<p align="center">
  <img src="https://img.shields.io/badge/NestJS-E0234E?style=for-the-badge&logo=nestjs&logoColor=white" alt="NestJS" />
  <img src="https://img.shields.io/badge/PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white" alt="PostgreSQL" />
  <img src="https://img.shields.io/badge/Prisma-2D3748?style=for-the-badge&logo=prisma&logoColor=white" alt="Prisma" />
  <img src="https://img.shields.io/badge/Redis-DC382D?style=for-the-badge&logo=redis&logoColor=white" alt="Redis" />
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Docker-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker" />
  <img src="https://img.shields.io/badge/Socket.IO-010101?style=for-the-badge&logo=socketdotio&logoColor=white" alt="Socket.IO" />
  <img src="https://img.shields.io/badge/Swagger-85EA2D?style=for-the-badge&logo=swagger&logoColor=black" alt="Swagger" />
</p>

# Web3Broadcast — Backend API

> A comprehensive, production-grade RESTful API powering the **Web3Broadcast** platform — your one-stop hub for Web3 news, articles, job listings, airdrops, ambassador programs, events, project directories, and research papers.

---

## Table of Contents

- [Features](#-features)
- [Tech Stack](#-tech-stack)
- [Architecture](#-architecture)
- [Project Structure](#-project-structure)
- [Prerequisites](#-prerequisites)
- [Getting Started](#-getting-started)
- [Environment Variables](#-environment-variables)
- [Database](#-database)
- [API Documentation](#-api-documentation)
- [Authentication](#-authentication)
- [Modules](#-modules)
- [Testing](#-testing)
- [Deployment](#-deployment)
- [Contributing](#-contributing)
- [License](#-license)

---

## Features

| Category | Highlights |
|----------|-----------|
| **Authentication** | JWT access/refresh tokens, httpOnly cookies, token rotation, Redis blacklist, admin TOTP MFA |
| **Authorization** | Role-Based Access Control (RBAC) — Individual, Publisher, Project Owner, Researcher, Admin |
| **Content** | News (admin), Articles (user-generated with likes, views, threaded comments), Jobs, Airdrops, Ambassador Programs, Events, Projects, Research Papers |
| **Messaging** | Real-time WebSocket messaging via Socket.IO + REST fallback |
| **Notifications** | In-app notifications with per-type email preferences |
| **Storage** | Pre-signed upload/download URLs (AWS S3 / Cloudflare R2) |
| **Search** | Global cross-type search across 6 content types |
| **Admin** | Dashboard analytics, user management, content moderation, audit logging, feature flags |
| **Banners** | Ad placement management with de-duplicated impression/click tracking |
| **CMS** | Static pages with version history & rollback |
| **Security** | Helmet, CORS, rate limiting, input validation, soft deletes |
| **Developer DX** | Swagger/OpenAPI docs, Docker Compose, seed scripts |

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Runtime | **Node.js 20+** |
| Framework | **NestJS 11** |
| Language | **TypeScript 5** |
| Database | **PostgreSQL 15** |
| ORM | **Prisma 6** |
| Cache / Queue | **Redis** (via ioredis + BullMQ) |
| Auth | **JWT** (jsonwebtoken), **TOTP** (otpauth) |
| Real-time | **Socket.IO** (@nestjs/websockets) |
| Storage | **AWS SDK v3** (S3 / Cloudflare R2) |
| Email | **Mailjet** (node-mailjet) |
| Docs | **Swagger** (@nestjs/swagger) |
| Validation | **class-validator** + **class-transformer** |
| Security | **Helmet**, **@nestjs/throttler** |
| Containerisation | **Docker** + **Docker Compose** |

---

## Architecture

```
┌──────────────────────────────────────────────────────────────────┐
│                        Client (Frontend)                         │
└────────────────────────────┬─────────────────────────────────────┘
                             │  HTTPS / WSS
┌────────────────────────────▼─────────────────────────────────────┐
│                     NestJS Application                           │
│  ┌──────────────────────────────────────────────────────────┐    │
│  │  Global Layer: Guards, Filters, Interceptors, Pipes      │    │
│  └──────────────────────────┬───────────────────────────────┘    │
│  ┌──────────────────────────▼───────────────────────────────┐    │
│  │           17 Feature Modules (Controllers + Services)     │    │
│  └──────┬──────────┬──────────┬──────────┬──────────────────┘    │
│         │          │          │          │                        │
│    ┌────▼────┐ ┌───▼───┐ ┌───▼───┐ ┌───▼───┐                   │
│    │ Prisma  │ │ Redis │ │  S3   │ │Socket │                   │
│    │  ORM    │ │ Cache │ │  /R2  │ │  .IO  │                   │
│    └────┬────┘ └───┬───┘ └───┬───┘ └───┬───┘                   │
└─────────┼──────────┼─────────┼─────────┼────────────────────────┘
          │          │         │         │
     ┌────▼────┐ ┌───▼───┐ ┌──▼──┐   WebSocket
     │ Postgres│ │ Redis │ │ S3  │   Clients
     │   15    │ │   7   │ │ /R2 │
     └─────────┘ └───────┘ └─────┘
```

The application follows a **layered monolith** pattern:
- **Controllers** — Handle HTTP requests, validate input, delegate to services
- **Services** — Business logic, data transformations, caching
- **Prisma** — Data access layer (replaces traditional repositories)
- **Guards / Interceptors / Filters** — Cross-cutting concerns

---

## Project Structure

```
web3-broadcast/
├── prisma/
│   ├── schema.prisma          # 1200+ line schema (50+ tables)
│   ├── seed.ts                # Database seed script
│   ├── deploy.sh              # Production migration script with retries
│   └── migrations/            # Prisma migration history
├── scripts/
│   ├── start.sh               # Production startup script
│   └── test-mailjet.ts        # Email integration test utility
├── src/
│   ├── main.ts                # Application entry point
│   ├── app.module.ts          # Root module
│   ├── prisma/                # PrismaService & PrismaModule (global)
│   ├── redis/                 # RedisService & RedisModule (global)
│   ├── common/
│   │   ├── circuit-breaker/   # Circuit breaker for external services
│   │   ├── decorators/        # @Auth, @Public, @Roles, @CurrentUser
│   │   ├── dlq/               # Dead-letter queue for failed jobs
│   │   ├── dto/               # Response envelope, pagination
│   │   ├── filters/           # GlobalExceptionFilter
│   │   ├── guards/            # JwtAuthGuard, RolesGuard
│   │   ├── idempotency/       # Idempotency key middleware
│   │   ├── interceptors/      # TransformInterceptor
│   │   ├── queue/             # BullMQ queue config
│   │   └── rate-limit/        # Redis-backed throttler storage
│   └── modules/
│       ├── admin/             # Dashboard, user mgmt, moderation, audit, invites
│       ├── airdrops/          # Airdrop/bounty/testnet listings
│       ├── ambassador/        # Dynamic form builder programs
│       ├── articles/          # Articles, news & events (likes/views/comments)
│       ├── auth/              # Register, login, JWT, MFA, password reset
│       ├── banners/           # Ad banners with impression tracking
│       ├── contact/           # Contact form submissions
│       ├── dashboard/         # Individual user dashboard & KPIs
│       ├── email/             # Mailjet email queue processor + templates
│       ├── exports/           # CSV/Excel data exports via BullMQ
│       ├── geo/               # IP-based geo-detection
│       ├── i18n/              # Internationalisation (languages)
│       ├── individual-settings/ # Profile, security, wallet, privacy settings
│       ├── jobs/              # Job posts + applications with pipeline stages
│       ├── messaging/         # REST + WebSocket messaging with drafts
│       ├── notifications/     # In-app notifications + per-type email preferences
│       ├── pages/             # Static CMS pages with version history
│       ├── project-owner/     # Project owner dashboard & KPIs
│       ├── projects/          # Project directory + updates, team, contracts
│       ├── publisher/         # Publisher dashboard, analytics, followers, badges
│       ├── research/          # Papers with versioning + researcher profiles
│       ├── saved-items/       # Bookmarks for jobs, airdrops, research
│       ├── search/            # Global cross-type search
│       ├── storage/           # S3/R2 pre-signed upload/download URLs
│       ├── subscribers/       # Newsletter subscriber management
│       └── users/             # User profile management
├── Dockerfile                 # Multi-stage production Docker build
├── render.yaml                # Render Blueprint deployment config
├── docker-compose.yml         # Local dev: PostgreSQL + Redis
├── .env.example               # Environment variable template
├── package.json
├── tsconfig.json
└── nest-cli.json
```

---

## Prerequisites

- **Node.js** ≥ 18.x
- **npm** ≥ 9.x
- **Docker** & **Docker Compose** (for local databases)
- **Git**

---

## Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/Yusasive/web3broadcast-backend.git
cd web3-broadcast
```

### 2. Set up environment variables

```bash
cp .env.example .env
# Edit .env with your secret values
```

### 3. Start databases

```bash
docker compose up -d
```

This starts **PostgreSQL 15** on port `5432` and **Redis 7** on port `6379`.

### 4. Install dependencies

```bash
npm install
```

### 5. Generate Prisma Client

```bash
npx prisma generate
```

### 6. Run database migrations

```bash
npx prisma migrate dev --name init
```

### 7. Seed the database

```bash
npx prisma db seed
```

This creates test users, categories, static pages, feature flags, and languages.

### 8. Start the development server

```bash
npm run start:dev
```

The API will be available at `http://localhost:3000/api/v1`.

---

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `NODE_ENV` | Environment | `development` |
| `PORT` | Server port | `3000` |
| `APP_URL` | Public API URL | _(required in production)_ |
| `FRONTEND_URL` | Frontend URL (used in email links) | `http://localhost:5173` |
| `DATABASE_URL` | PostgreSQL connection string | _(required)_ |
| `REDIS_URL` | Redis connection string (preferred) | _(optional — falls back to host/port)_ |
| `REDIS_HOST` | Redis host (if not using `REDIS_URL`) | `localhost` |
| `REDIS_PORT` | Redis port | `6379` |
| `REDIS_PASSWORD` | Redis password | _(empty)_ |
| `JWT_ACCESS_SECRET` | JWT access token signing secret | _(required)_ |
| `JWT_REFRESH_SECRET` | JWT refresh token signing secret | _(required)_ |
| `JWT_ACCESS_EXPIRY` | Access token TTL | `15m` |
| `JWT_REFRESH_EXPIRY` | Refresh token TTL | `30d` |
| `MAILJET_API_KEY` | Mailjet API key | _(required for email)_ |
| `MAILJET_API_SECRET` | Mailjet API secret | _(required for email)_ |
| `MAILJET_FROM_EMAIL` | Verified sender email address | _(required for email)_ |
| `MAILJET_FROM_NAME` | Sender display name | `Web3Broadcast` |
| `MAILJET_DEV_REDIRECT_TO` | Redirect all emails here in dev | _(dev only — remove in production)_ |
| `S3_ENDPOINT` | S3-compatible endpoint (Cloudflare R2 etc.) | _(required for storage)_ |
| `S3_REGION` | Storage region | `auto` |
| `S3_BUCKET` | Bucket name | `web3broadcast-media` |
| `S3_ACCESS_KEY_ID` | Storage access key | _(required for storage)_ |
| `S3_SECRET_ACCESS_KEY` | Storage secret key | _(required for storage)_ |
| `CDN_BASE_URL` | CDN base URL for serving assets | _(optional)_ |
| `CORS_ORIGINS` | Comma-separated allowed CORS origins | `http://localhost:5173` |
| `THROTTLE_TTL` | Rate limit window (ms) | `60000` |
| `THROTTLE_LIMIT` | Max requests per window | `300` |

> See [.env.example](.env.example) for the full list of variables.

---

## Database

### Schema

The Prisma schema defines **40+ tables** organised into logical groups:

- **Users & Auth** — User accounts, profiles, sessions, email verifications, password resets, OAuth
- **Content** — News, articles, jobs, airdrops, ambassador programs, events, projects, research papers
- **Social** — Article likes, comments, views, shares
- **Messaging** — Conversations, participants, messages
- **Notifications** — Notifications, user preferences
- **Ads** — Banners, placements, impressions
- **System** — Static pages (versioned), contact submissions, audit logs, feature flags, languages

### Useful Commands

```bash
# View current schema
npx prisma studio

# Create a new migration
npx prisma migrate dev --name <migration-name>

# Reset database (destructive!)
npx prisma migrate reset

# Generate client after schema changes
npx prisma generate
```

---

## API Documentation

Swagger/OpenAPI documentation is auto-generated and available at:

```
http://localhost:3000/api/v1/docs
```

> Swagger is only enabled in `development` and `staging` environments.

All endpoints follow a consistent pattern:
- **Success**: `{ success: true, data: {...}, meta?: {...} }`
- **Error**: `{ success: false, error: { statusCode, message, details? } }`

---

## Authentication

### Flow

1. **Register** → `POST /api/v1/auth/register`
2. **Verify email** → `POST /api/v1/auth/verify-email`
3. **Login** → `POST /api/v1/auth/login` (returns access token + sets httpOnly refresh cookie)
4. **Access protected routes** → `Authorization: Bearer <accessToken>`
5. **Refresh** → `POST /api/v1/auth/refresh` (reads cookie, rotates tokens)
6. **Logout** → `POST /api/v1/auth/logout` (blacklists token, clears sessions)

### Roles

| Role | Capabilities |
|------|-------------|
| `INDIVIDUAL` | Browse, apply for jobs, participate in airdrops, post articles |
| `PUBLISHER` | All Individual + post news (if permitted) |
| `PROJECT_OWNER` | Post jobs, airdrops, ambassador programs, project listings |
| `RESEARCHER` | Upload research papers, manage researcher profile |
| `ADMIN` | Full access — user management, content moderation, feature flags |

### Test Credentials (after seeding)

| User | Email | Password |
|------|-------|----------|
| Admin | `admin@web3broadcast.com` | `Admin@1234` |
| Publisher | `publisher@web3broadcast.com` | `Publisher@1234` |
| Project Owner | `owner@myproject.com` | `ProjectOwner@1234` |

---

## Modules

### Content Modules

| Module | Endpoints | Key Features |
|--------|-----------|-------------|
| **Articles** | `/articles/*` | Articles, news, events & insights — likes, debounced views, threaded comments, scheduling |
| **Jobs** | `/jobs/*` | Job board, applications with pipeline stages and conversation threads |
| **Airdrops** | `/airdrops/*` | Airdrop/bounty/testnet listings, dynamic status, participation tracking |
| **Ambassador** | `/ambassador-programs/*` | Dynamic form builder, application workflow |
| **Projects** | `/projects/*` | Project directory, updates, team members, smart contracts |
| **Research** | `/research/*` | Papers with version history, researcher profiles with visibility controls |

### User Dashboard Modules

| Module | Endpoints | Key Features |
|--------|-----------|-------------|
| **Dashboard** | `/dashboard/*` | Individual user KPIs, activity feed, recommendations |
| **Saved Items** | `/saved-items/*` | Bookmark jobs, airdrops, and research papers |
| **Individual Settings** | `/settings/*` | Profile, security, wallet, preferences, privacy, appearance |
| **Publisher** | `/publisher/*` | Publisher KPIs, analytics, followers, badges, activity feed |
| **Project Owner** | `/project-owner/*` | Project owner KPIs, application management, content management |

### Platform Modules

| Module | Endpoints | Key Features |
|--------|-----------|-------------|
| **Auth** | `/auth/*` | Register, login, MFA (TOTP), token rotation, password reset, researcher invites |
| **Users** | `/users/me` | Profile read/update |
| **Messaging** | `/messaging/*` | REST + Socket.IO WebSocket gateway, message drafts |
| **Notifications** | `/notifications/*` | In-app notifications, per-type email preferences |
| **Subscribers** | `/subscribers/*` | Newsletter subscription management with category preferences |
| **Storage** | `/storage/*` | S3/R2 presigned upload/download URLs |
| **Search** | `/search?q=` | Global cross-type search across 6 content types |
| **Exports** | `/exports/*` | CSV/Excel data exports via background queue |
| **Pages** | `/pages/:slug` | Static CMS pages with full version history and rollback |
| **Banners** | `/banners/*` | Ad banner placements with de-duplicated impression/click tracking |
| **Contact** | `/contact` | Rate-limited contact form |
| **Geo** | `/geo/*` | IP-based geo-detection |
| **Admin** | `/admin/*` | Dashboard analytics, user management, researcher invites, archived users, content moderation, audit log, feature flags |

---

## Testing

```bash
# Unit tests
npm run test

# E2E tests
npm run test:e2e

# Test coverage
npm run test:cov
```

---

## Deployment

### Docker (Development)

```bash
docker compose up -d    # Start Postgres + Redis
npm run start:dev      
```

### Production Build

```bash
npm run build
node dist/main.js
```

### Render Deployment

A `render.yaml` Blueprint is included. It provisions a Web Service, managed PostgreSQL, and managed Redis in one step:

```bash
# In the Render dashboard: New → Blueprint → connect your repo
```

After provisioning, set these secrets in the Render dashboard (Environment tab):
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`
- `MAILJET_API_KEY`, `MAILJET_API_SECRET`, `MAILJET_FROM_EMAIL`
- `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`
- `APP_URL`, `FRONTEND_URL`, `CORS_ORIGINS`

### Environment Checklist

- [ ] Set `NODE_ENV=production`
- [ ] Use strong `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` (256-bit each)
- [ ] Configure `CORS_ORIGINS` for your frontend domain
- [ ] Set `DATABASE_URL` for your production PostgreSQL
- [ ] Configure S3/R2 credentials for file storage
- [ ] Set up Mailjet credentials for transactional emails
- [ ] Remove `MAILJET_DEV_REDIRECT_TO` (dev-only setting)

---

## Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/my-feature`
3. Commit your changes: `git commit -m 'Add my feature'`
4. Push to the branch: `git push origin feature/my-feature`
5. Open a Pull Request

---

## License

This project is **MIT Licensed**. See [LICENSE](LICENSE) for details.

---
