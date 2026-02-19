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

# 🌐 Web3Broadcast — Backend API

> A comprehensive, production-grade RESTful API powering the **Web3Broadcast** platform — your one-stop hub for Web3 news, articles, job listings, airdrops, ambassador programs, events, project directories, and research papers.

---

## 📋 Table of Contents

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

## ✨ Features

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

## 🛠 Tech Stack

| Layer | Technology |
|-------|-----------|
| Runtime | **Node.js 18+** |
| Framework | **NestJS 10** |
| Language | **TypeScript 5** |
| Database | **PostgreSQL 15** |
| ORM | **Prisma 5** |
| Cache / Queue | **Redis 7** (via ioredis) |
| Auth | **JWT** (jsonwebtoken), **TOTP** (otpauth) |
| Real-time | **Socket.IO** (@nestjs/websockets) |
| Storage | **AWS SDK v3** (S3 / Cloudflare R2) |
| Docs | **Swagger** (@nestjs/swagger) |
| Validation | **class-validator** + **class-transformer** |
| Security | **Helmet**, **@nestjs/throttler** |
| Containerisation | **Docker** + **Docker Compose** |

---

## 🏗 Architecture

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

## 📁 Project Structure

```
web3-broadcast/
├── prisma/
│   ├── schema.prisma          # 700-line schema (40+ tables)
│   └── seed.ts                # Database seed script
├── src/
│   ├── main.ts                # Application entry point
│   ├── app.module.ts          # Root module (imports all 17 modules)
│   ├── prisma/                # PrismaService & PrismaModule (global)
│   ├── redis/                 # RedisService & RedisModule (global)
│   ├── common/
│   │   ├── decorators/        # @Public, @Roles, @CurrentUser
│   │   ├── dto/               # Response envelope, pagination
│   │   ├── filters/           # GlobalExceptionFilter
│   │   ├── guards/            # JwtAuthGuard, RolesGuard
│   │   └── interceptors/      # TransformInterceptor
│   └── modules/
│       ├── admin/             # Dashboard, user mgmt, moderation, audit
│       ├── airdrops/          # Airdrop/bounty/testnet listings
│       ├── ambassador/        # Dynamic form builder programs
│       ├── articles/          # User articles + likes/views/comments
│       ├── auth/              # Register, login, JWT, MFA, password reset
│       ├── banners/           # Ad banners with impression tracking
│       ├── contact/           # Contact form submissions
│       ├── events/            # Online + offline events with media
│       ├── jobs/              # Job posts + applications
│       ├── messaging/         # REST + WebSocket messaging
│       ├── news/              # Admin-only news posts
│       ├── notifications/     # In-app notifications + preferences
│       ├── pages/             # Static CMS pages with versioning
│       ├── projects/          # Project directory + updates
│       ├── research/          # Papers + researcher profiles
│       ├── search/            # Global cross-type search
│       └── storage/           # S3/R2 pre-signed URLs
├── docker-compose.yml         # PostgreSQL 15 + Redis 7
├── .env.example               # Environment variable template
├── package.json
├── tsconfig.json
└── nest-cli.json
```

---

## 📦 Prerequisites

- **Node.js** ≥ 18.x
- **npm** ≥ 9.x
- **Docker** & **Docker Compose** (for local databases)
- **Git**

---

## 🚀 Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/your-org/web3-broadcast.git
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

## 🔐 Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `NODE_ENV` | Environment | `development` |
| `PORT` | Server port | `3000` |
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://postgres:postgres@localhost:5432/web3broadcast` |
| `REDIS_HOST` | Redis host | `localhost` |
| `REDIS_PORT` | Redis port | `6379` |
| `REDIS_PASSWORD` | Redis password | _(empty)_ |
| `JWT_ACCESS_SECRET` | JWT signing secret | _(required)_ |
| `JWT_ACCESS_EXPIRY` | Access token TTL | `15m` |
| `JWT_REFRESH_EXPIRY` | Refresh token TTL | `30d` |
| `AWS_REGION` | AWS/R2 region | `us-east-1` |
| `AWS_S3_BUCKET` | S3/R2 bucket name | `web3broadcast` |
| `AWS_S3_ENDPOINT` | S3-compatible endpoint | _(optional)_ |
| `AWS_ACCESS_KEY_ID` | AWS access key | _(required for storage)_ |
| `AWS_SECRET_ACCESS_KEY` | AWS secret key | _(required for storage)_ |
| `CORS_ORIGINS` | Allowed CORS origins | `http://localhost:3000` |

> See [.env.example](.env.example) for the full list of variables.

---

## 🗄 Database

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

## 📚 API Documentation

Swagger/OpenAPI documentation is auto-generated and available at:

```
http://localhost:3000/api/v1/docs
```

> Swagger is only enabled in `development` and `staging` environments.

All endpoints follow a consistent pattern:
- **Success**: `{ success: true, data: {...}, meta?: {...} }`
- **Error**: `{ success: false, error: { statusCode, message, details? } }`

---

## 🔑 Authentication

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

## 📦 Modules

### Core Content Modules

| Module | Endpoints | Key Features |
|--------|-----------|-------------|
| **News** | `GET/POST/PATCH/DELETE /news` | Admin-only publishing, featured news, categories |
| **Articles** | `GET/POST/PATCH/DELETE /articles` | User-generated, likes, debounced views, threaded comments |
| **Jobs** | `GET/POST/PATCH/DELETE /jobs` | Job board, applications with conversation threads |
| **Airdrops** | `GET/POST/PATCH/DELETE /airdrops` | Dynamic status (upcoming/ongoing/ended), participation |
| **Ambassador** | `GET/POST/PATCH/DELETE /ambassador-programs` | Dynamic form builder, application workflow |
| **Events** | `GET/POST/PATCH/DELETE /events` | Online/offline venues, post-event media |
| **Projects** | `GET/POST/PATCH/DELETE /projects` | Project directory, updates, team, contracts |
| **Research** | `GET/POST/PATCH/DELETE /research/papers` | Papers, researcher profiles with visibility toggles |

### Cross-Cutting Modules

| Module | Endpoints | Key Features |
|--------|-----------|-------------|
| **Auth** | `/auth/*` | Registration, login, MFA, token management |
| **Users** | `GET/PATCH /users/me` | Profile management |
| **Messaging** | `GET/POST /messages` | REST + Socket.IO WebSocket gateway |
| **Notifications** | `GET/PATCH /notifications` | In-app, read/unread, per-type preferences |
| **Storage** | `POST /storage/presigned-upload` | S3/R2 presigned URLs, file type validation |
| **Search** | `GET /search?q=` | Global search across 6 content types |
| **Pages** | `GET/PATCH /pages/:slug` | Static CMS with version history |
| **Contact** | `POST /contact` | Rate-limited contact form |
| **Banners** | `GET/POST /banners` | Banner placements, impression/click tracking |
| **Admin** | `/admin/*` | Dashboard, user mgmt, moderation, audit log, feature flags |

---

## 🧪 Testing

```bash
# Unit tests
npm run test

# E2E tests
npm run test:e2e

# Test coverage
npm run test:cov
```

---

## 🐳 Deployment

### Docker (Development)

```bash
docker compose up -d    # Start Postgres + Redis
npm run start:dev       # Start the app
```

### Production Build

```bash
npm run build
node dist/main.js
```

### Environment Checklist

- [ ] Set `NODE_ENV=production`
- [ ] Use strong `JWT_ACCESS_SECRET` (256-bit)
- [ ] Configure `CORS_ORIGINS` for your frontend domain
- [ ] Set `DATABASE_URL` for your production PostgreSQL
- [ ] Configure S3/R2 credentials for file storage
- [ ] Set up SendGrid/SES for transactional emails

---

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/my-feature`
3. Commit your changes: `git commit -m 'Add my feature'`
4. Push to the branch: `git push origin feature/my-feature`
5. Open a Pull Request

---

## 📄 License

This project is **MIT Licensed**. See [LICENSE](LICENSE) for details.

---

<p align="center">
  Built with ❤️ by the Web3Broadcast team
</p>
