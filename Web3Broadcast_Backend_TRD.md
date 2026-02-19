# WEB3BROADCAST

## Technical Requirements Document (TRD)

### Backend Development Specification

---

| Field                | Details                                               |
| -------------------- | ----------------------------------------------------- |
| **Document Version** | 1.0                                                   |
| **Status**           | Draft — For Review                                    |
| **Date**             | February 2026                                         |
| **Classification**   | Confidential                                          |
| **Prepared For**     | Web3Broadcast Development Team                        |
| **Scope**            | Backend Architecture, APIs, Database & Infrastructure |

---

## Table of Contents

1. [Executive Overview](#1-executive-overview)
2. [Project Scope & Objectives](#2-project-scope--objectives)
3. [System Architecture Overview](#3-system-architecture-overview)
4. [Technology Stack Recommendations](#4-technology-stack-recommendations)
5. [Database Design & Schema](#5-database-design--schema)
6. [Authentication & Authorization](#6-authentication--authorization)
7. [User Roles & Permissions Matrix](#7-user-roles--permissions-matrix)
8. [API Design Standards](#8-api-design-standards)
9. [Module-by-Module Backend Requirements](#9-module-by-module-backend-requirements)
   - 9.1 [News & Articles Module](#91-news--articles-module)
   - 9.2 [Jobs Module](#92-jobs-module)
   - 9.3 [Airdrop Module](#93-airdrop-module)
   - 9.4 [Ambassador Program Module](#94-ambassador-program-module)
   - 9.5 [Events Module](#95-events-module)
   - 9.6 [Project Directory Module](#96-project-directory-module)
   - 9.7 [Research Papers Module](#97-research-papers-module)
   - 9.8 [Contact Us Module](#98-contact-us-module)
   - 9.9 [Static Pages & CMS Module](#99-static-pages--cms-module)
   - 9.10 [Advertisements / Banner Module](#910-advertisements--banner-module)
10. [Notification & Internal Messaging System](#10-notification--internal-messaging-system)
11. [Internationalisation (i18n) & Geo-Detection](#11-internationalisation-i18n--geo-detection)
12. [File Storage & Media Management](#12-file-storage--media-management)
13. [Search & Filtering](#13-search--filtering)
14. [Export & Sharing Features](#14-export--sharing-features)
15. [Admin Control Panel — Backend Requirements](#15-admin-control-panel--backend-requirements)
16. [Security Requirements](#16-security-requirements)
17. [Performance & Scalability](#17-performance--scalability)
18. [DevOps, CI/CD & Infrastructure](#18-devops-cicd--infrastructure)
19. [Third-Party Integrations](#19-third-party-integrations)
20. [Required Skill Sets](#20-required-skill-sets)
21. [Assumptions, Risks & Constraints](#21-assumptions-risks--constraints)
22. [Glossary](#22-glossary)

---

## 1. Executive Overview

Web3Broadcast is an all-in-one platform designed to serve both Web3 project founders and ordinary blockchain/crypto users. The platform consolidates multiple Web3 services — news, job listings, airdrops, ambassador programs, events, and project directories — into a single, high-performance web application, eliminating the need for founders to pay for or visit multiple fragmented services.

This Technical Requirements Document (TRD) defines the complete backend development requirements for Web3Broadcast. It establishes the expected functionality, architecture patterns, data models, API contracts, security controls, and infrastructure standards that the backend engineering team must deliver. Frontend requirements, UI/UX specifications, and visual design guidelines are treated as out-of-scope for this document.

**Vision:** To be the all-in-one platform for Web3 project founders and ordinary users.

**Mission:** To build a platform where project founders can spend little or zero when carrying out their project activities, and where all Web3 users can access relevant services and information at a glance.

---

## 2. Project Scope & Objectives

### 2.1 In-Scope (Backend)

- RESTful API development for all platform modules
- User authentication, role management, and session handling
- Database architecture and data modelling for all entities
- File/media upload and storage management
- Internal messaging and notification services
- Role-based access control (RBAC) enforcement
- Admin dashboard backend controls
- Search, filtering, and pagination services
- Export services (PDF, Excel)
- Geo-detection and internationalisation (i18n) support
- Banner / advertisement management APIs
- Share-link and Open Graph meta generation
- Email verification and account lifecycle management

### 2.2 Out-of-Scope

- Frontend development (HTML, CSS, JavaScript frameworks)
- UI/UX design and prototype creation
- Blockchain smart contract development
- Third-party payment gateway integration (Phase 1)
- Mobile native applications (Phase 1)

---

## 3. System Architecture Overview

Web3Broadcast must be built on a scalable, maintainable, and modular server-side architecture. The recommended pattern is a **layered monolith** with clearly separated modules that can be extracted into microservices in later phases without significant refactoring.

### 3.1 Recommended Architectural Pattern

| Layer                                | Responsibility                                                                                                              |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| **Presentation Layer (API)**         | Exposes RESTful (and optionally GraphQL) endpoints; handles HTTP request/response lifecycle, validation, and serialisation. |
| **Business Logic Layer (Services)**  | Contains all domain logic: permission checks, content moderation toggles, notification triggers, scoring, etc.              |
| **Data Access Layer (Repositories)** | Abstracts all database interactions; prevents direct SQL in controllers.                                                    |
| **Infrastructure Layer**             | File storage, email delivery, queue workers, external API calls, cache.                                                     |

### 3.2 High-Level Component Diagram (Description)

- **Client** (Web Browser / Mobile) communicates exclusively via HTTPS with the API Gateway.
- **API Gateway** (Nginx / AWS ALB) performs SSL termination, rate limiting, and routing to application servers.
- **Application Servers** run the backend framework, processing business logic.
- **Primary Database** (PostgreSQL) stores all relational data.
- **Cache Layer** (Redis) handles session storage, rate limiting counters, and frequently accessed read data.
- **Object Storage** (AWS S3 / Cloudflare R2) stores images, documents, and media.
- **Queue Worker** (BullMQ / Celery) processes background jobs: emails, exports, notifications.
- **CDN** (Cloudflare) serves static assets and cached API responses at the edge.
- **Search Engine** (Elasticsearch / Typesense) powers cross-module search and filtering.

---

## 4. Technology Stack Recommendations

| Category          | Recommended Technology                             | Alternatives        |
| ----------------- | -------------------------------------------------- | ------------------- |
| Backend Framework | Node.js + NestJS (TypeScript)                      |
| API Style         | REST                                               |
| Primary Database  | PostgreSQL 15+                                     |
| ORM               | Prisma / TypeORM                                   |
| Cache / Sessions  | Redis 7+                                           |
| Full-Text Search  | Typesense (self-hosted) or Elasticsearch           |
| File Storage      | AWS S3 or Cloudflare R2                            |
| Email Service     | SendGrid / AWS SES                                 | Mailgun, Resend     |
| Queue / Jobs      | BullMQ (Redis-backed)                              | RabbitMQ, Celery    |
| Auth              | JWT (access + refresh tokens) + OAuth 2.0          |
| API Documentation | Swagger / OpenAPI 3.0                              | Postman Collections |
| Container         | Docker + Docker Compose                            | Podman              |
| Orchestration     | Kubernetes (production) / Docker Compose (staging) | AWS ECS             |
| CI/CD             | GitHub Actions                                     |
| Monitoring        | Datadog / Grafana + Prometheus                     | New Relic, Sentry   |
| CDN               | Cloudflare                                         | AWS CloudFront      |

---

## 5. Database Design & Schema

All data must be stored in a relational database (PostgreSQL). The following describes the core entity groups, key fields, and relationships. Full schema migrations must be maintained via a migration tool (Prisma Migrate / Flyway).

### 5.1 Core Entity Groups

| Entity Group         | Key Tables / Collections                                                                                                               |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Users & Auth         | `users`, `user_roles`, `user_profiles`, `sessions`, `email_verifications`, `password_resets`, `oauth_accounts`                         |
| Content — News       | `articles`, `article_categories`, `article_tags`, `article_views`, `article_likes`, `article_comments`, `article_shares`               |
| Content — Jobs       | `job_posts`, `job_applications`, `job_categories`                                                                                      |
| Content — Airdrops   | `airdrops`, `airdrop_participants`, `airdrop_tasks`                                                                                    |
| Content — Ambassador | `ambassador_programs`, `ambassador_applications`, `ambassador_form_fields`, `ambassador_form_responses`                                |
| Content — Events     | `events`, `event_attendees`, `event_media`                                                                                             |
| Content — Projects   | `projects`, `project_updates`, `project_team_members`, `project_contracts`, `project_exchanges`, `project_contacts`, `project_funding` |
| Content — Research   | `research_papers`, `researcher_profiles`                                                                                               |
| Messaging            | `conversations`, `messages`, `message_reads`                                                                                           |
| Notifications        | `notifications`, `notification_preferences`                                                                                            |
| Advertisements       | `banners`, `banner_placements`, `banner_impressions`                                                                                   |
| System               | `static_pages`, `contact_submissions`, `audit_logs`, `feature_flags`, `languages`                                                      |

### 5.2 Key Schema Constraints

- All primary keys: **UUID v4** (not sequential integers) for security and distributed compatibility.
- All tables must include: `created_at` (timestamptz), `updated_at` (timestamptz), `deleted_at` (timestamptz, nullable) for soft deletes.
- User email must be stored lowercase with a unique constraint.
- Project Owner email domain must be validated against the registered project website domain at the application layer.
- Rich text content (article body, event descriptions, etc.) stored as sanitised HTML or JSON (TipTap/ProseMirror format).
- All file references stored as relative object storage keys, not absolute URLs, to support CDN domain changes.
- Monetary amounts (funding, rewards) stored as `NUMERIC(20,8)` to support crypto precision.

### 5.3 Indexing Strategy

- Index all foreign keys.
- Composite indexes on `(user_id, created_at DESC)` for dashboard pagination queries.
- Full-text index on article title, content, job title, project name for native search fallback.
- Partial index on `deleted_at IS NULL` for all soft-delete tables.
- GIN index on tags arrays.

---

## 6. Authentication & Authorization

### 6.1 Authentication Flows

| Flow                           | Description                                                                                                                                                                 |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Email/Password Registration    | User submits registration form. System sends verification email with time-limited token. Account activated on email click. Password hashed with bcrypt (cost factor >= 12). |
| Email Verification             | Required before any write action is permitted. Verification token expires in 24 hours. Resend option available.                                                             |
| Login                          | Returns short-lived access token (JWT, 15 min expiry) and long-lived refresh token (httpOnly cookie, 30 days). Refresh token rotation on each use.                          |
| OAuth 2.0 (optional Phase 2)   | Google / Twitter login. Must link to existing account if email matches.                                                                                                     |
| Project Owner Email Validation | On registration, system extracts domain from project website field and verifies that the submitted email domain matches. Enforced server-side.                              |
| Researcher Invite-Only         | Admin generates a unique invite link/token. Researcher accesses private registration page via token. Token single-use, expires in 72 hours.                                 |
| Admin MFA                      | TOTP (Google Authenticator compatible) mandatory for all admin accounts.                                                                                                    |

### 6.2 Token Strategy

- **Access Token:** JWT signed with RS256 (asymmetric), payload contains `user_id`, `role`, `permissions hash`.
- **Refresh Token:** Opaque random string (256-bit), stored hashed in database with device fingerprint.
- **Token blacklist:** On logout, access token JTI added to Redis blacklist until expiry.
- All sensitive operations (email change, password change, account deletion) require re-authentication.

---

## 7. User Roles & Permissions Matrix

The system implements five distinct roles. Permissions are enforced at the API layer via middleware guards and service-layer checks. A `feature_flags` table allows the admin to dynamically toggle per-user posting permissions.

| Permission / Feature                 | Guest | Individual | Publisher | Project Owner | Researcher | Admin |
| ------------------------------------ | :---: | :--------: | :-------: | :-----------: | :--------: | :---: |
| Browse all public content            |  ✅   |     ✅     |    ✅     |      ✅       |     ✅     |  ✅   |
| Comment on articles                  |  ❌   |     ✅     |    ✅     |      ✅       |     ✅     |  ✅   |
| Like / share content                 |  ❌   |     ✅     |    ✅     |      ✅       |     ✅     |  ✅   |
| Post articles                        |  ❌   |  Toggle\*  |    ✅     |      ✅       |     ❌     |  ✅   |
| Post jobs                            |  ❌   |     ❌     |    ❌     |      ✅       |     ❌     |  ✅   |
| Post airdrops                        |  ❌   |     ❌     |    ❌     |      ✅       |     ❌     |  ✅   |
| Post ambassador programs             |  ❌   |     ❌     |    ❌     |      ✅       |     ❌     |  ✅   |
| Post events                          |  ❌   |     ❌     |    ❌     |      ✅       |     ❌     |  ✅   |
| Post project directory               |  ❌   |     ❌     |    ❌     |      ✅       |     ❌     |  ✅   |
| Apply for jobs                       |  ❌   |     ✅     |    ✅     |      ❌       |     ❌     |  ❌   |
| Apply for ambassador programs        |  ❌   |     ✅     |    ✅     |      ❌       |     ❌     |  ❌   |
| Participate in airdrops              |  ❌   |     ✅     |    ✅     |      ❌       |     ❌     |  ❌   |
| Upload research papers               |  ❌   |     ❌     |    ❌     |      ❌       |     ✅     |  ✅   |
| Manage own applicants (view/message) |  ❌   |     ❌     |    ❌     |      ✅       |     ❌     |  ✅   |
| Post news (Admin content type)       |  ❌   |     ❌     |    ❌     |      ❌       |     ❌     |  ✅   |
| Manage banners                       |  ❌   |     ❌     |    ❌     |      ❌       |     ❌     |  ✅   |
| Manage any user account              |  ❌   |     ❌     |    ❌     |      ❌       |     ❌     |  ✅   |
| Grant verified badges                |  ❌   |     ❌     |    ❌     |      ❌       |     ❌     |  ✅   |
| Toggle user posting permissions      |  ❌   |     ❌     |    ❌     |      ❌       |     ❌     |  ✅   |
| Edit static pages (CMS)              |  ❌   |     ❌     |    ❌     |      ❌       |     ❌     |  ✅   |

> **\*Toggle:** Admin can enable or restrict posting rights for individual users via a feature flag. Default is enabled for publishers; individually configurable for individuals.

---

## 8. API Design Standards

### 8.1 RESTful Conventions

- Base URL pattern: `/api/v1/{module}/{resource}`
- HTTP methods: `GET` (read), `POST` (create), `PUT`/`PATCH` (update), `DELETE` (soft delete).
- All responses in JSON. Success envelope: `{ success: true, data: {}, meta: {} }`.
- Error envelope: `{ success: false, error: { code: string, message: string, details: [] } }`.
- HTTP status codes used semantically: 200, 201, 204, 400, 401, 403, 404, 409, 422, 429, 500.
- Pagination: cursor-based for feeds; offset-based for admin tables. Response includes `{ page, limit, total, next_cursor }`.
- All list endpoints support: `?page=&limit=&sort=&order=&search=&filter[field]=value`.

### 8.2 Versioning

- API versioned via URL path prefix (`/api/v1/`). Breaking changes require new version increment.
- Deprecated endpoints return `Deprecation` header with sunset date.

### 8.3 Rate Limiting

| Endpoint Group                   | Rate Limit                       |
| -------------------------------- | -------------------------------- |
| Public read endpoints            | 300 requests / minute per IP     |
| Auth endpoints (login, register) | 10 requests / minute per IP      |
| Write endpoints (authenticated)  | 60 requests / minute per user    |
| File upload                      | 20 requests / hour per user      |
| Admin endpoints                  | No limit (internal network only) |

### 8.4 Input Validation

- All incoming request bodies validated using a schema validation library (Zod / Joi / class-validator).
- File uploads: MIME type whitelist, file size limits enforced server-side (not just client-side).
- Rich text / HTML content sanitised through a server-side HTML sanitiser (DOMPurify equivalent) before storage.
- URL fields validated for protocol (http/https only) and parsed for domain extraction where required.

---

## 9. Module-by-Module Backend Requirements

### 9.1 News & Articles Module

The News module supports two distinct content types that must be treated as separate entities:

- **Admin News** — posted exclusively by the Admin user.
- **Articles** — posted by Publishers, Project Owners, and Individuals with permission.

This separation prevents content type mixing and allows independent moderation and display logic.

#### 9.1.1 Required API Endpoints

| Method | Endpoint                               | Access                                         | Description                           |
| ------ | -------------------------------------- | ---------------------------------------------- | ------------------------------------- |
| POST   | `/api/v1/news`                         | Admin only                                     | Create a news post                    |
| POST   | `/api/v1/articles`                     | Publisher, Project Owner, Individual (toggled) | Create an article                     |
| GET    | `/api/v1/news`                         | Public                                         | List news (paginated, filterable)     |
| GET    | `/api/v1/articles`                     | Public                                         | List articles (paginated, filterable) |
| GET    | `/api/v1/news/:id`                     | Public                                         | Get single news item                  |
| GET    | `/api/v1/articles/:id`                 | Public                                         | Get single article                    |
| PATCH  | `/api/v1/news/:id`                     | Admin, Owner                                   | Update news item                      |
| PATCH  | `/api/v1/articles/:id`                 | Owner                                          | Update own article                    |
| DELETE | `/api/v1/news/:id`                     | Admin                                          | Soft delete news item                 |
| DELETE | `/api/v1/articles/:id`                 | Admin, Owner                                   | Soft delete article                   |
| POST   | `/api/v1/articles/:id/like`            | Authenticated                                  | Toggle like                           |
| POST   | `/api/v1/articles/:id/view`            | Public                                         | Increment view count (debounced)      |
| GET    | `/api/v1/articles/:id/comments`        | Public                                         | List comments                         |
| POST   | `/api/v1/articles/:id/comments`        | Authenticated                                  | Post comment                          |
| PATCH  | `/api/v1/articles/:id/comments-toggle` | Owner, Admin                                   | Toggle comment section on/off         |
| GET    | `/api/v1/news/featured`                | Public                                         | Get featured articles (admin-curated) |

#### 9.1.2 Business Logic Requirements

- View count must be debounced: same IP/user cannot increment the same article's view count more than once per hour.
- Slug auto-generated from title (URL-safe, unique, collision-handled with numeric suffix).
- Category support: predefined list with an "Others" option allowing free-text custom category stored separately.
- Admin toggle endpoint: `PATCH /api/v1/admin/users/:id/article-permission` — enables or disables article posting per user.
- Share URL generated after submission: `/{type}/{slug}`. Open Graph meta tags (`og:title`, `og:description`, `og:image`) populated from article fields for rich link previews.
- Featured articles: Admin flags articles via a boolean `is_featured` field. Featured feed sorted by `featured_at DESC`.
- Author profile data (name, avatar) auto-joined from `users`/`user_profiles` on fetch — never duplicated in the articles table.

---

### 9.2 Jobs Module

A mini job board for Web3 project founders to post vacancies. Job applications are tracked with an internal messaging thread per application.

| Method | Endpoint                        | Access                | Description                                               |
| ------ | ------------------------------- | --------------------- | --------------------------------------------------------- |
| POST   | `/api/v1/jobs`                  | Project Owner         | Post a new job                                            |
| GET    | `/api/v1/jobs`                  | Public                | List jobs (filterable: type, location, category, keyword) |
| GET    | `/api/v1/jobs/:id`              | Public                | Get job details                                           |
| PATCH  | `/api/v1/jobs/:id`              | Owner, Admin          | Edit job post                                             |
| DELETE | `/api/v1/jobs/:id`              | Owner, Admin          | Soft delete job                                           |
| POST   | `/api/v1/jobs/:id/apply`        | Individual, Publisher | Submit job application                                    |
| GET    | `/api/v1/jobs/:id/applications` | Owner, Admin          | List applicants for a job                                 |
| GET    | `/api/v1/jobs/:id/export`       | Owner, Admin          | Export applicants (PDF/Excel)                             |
| POST   | `/api/v1/jobs/:id/share`        | Owner                 | Generate shareable link with OG meta                      |

**Business Logic:**

- Project Owners cannot apply for their own job listings — enforced server-side.
- Each application creates a conversation thread between the Project Owner and the applicant.
- Export service: generates PDF (via Puppeteer / WeasyPrint) or Excel (via ExcelJS) from applicant list.
- Job status lifecycle: `draft → active → closed/expired`. Expiry auto-set if deadline field is provided.

---

### 9.3 Airdrop Module

Supports three sub-types: **Airdrop**, **Bounty**, and **Testnet**. Each has an ongoing/upcoming status determined by start and end dates.

| Method | Endpoint                            | Access                             | Description                               |
| ------ | ----------------------------------- | ---------------------------------- | ----------------------------------------- |
| POST   | `/api/v1/airdrops`                  | Project Owner                      | Create airdrop/bounty/testnet listing     |
| GET    | `/api/v1/airdrops`                  | Public                             | List (filter by type, status, blockchain) |
| GET    | `/api/v1/airdrops/:id`              | Public                             | Get airdrop details                       |
| PATCH  | `/api/v1/airdrops/:id`              | Owner, Admin                       | Edit listing                              |
| DELETE | `/api/v1/airdrops/:id`              | Owner, Admin                       | Soft delete                               |
| POST   | `/api/v1/airdrops/:id/participate`  | Authenticated Individual/Publisher | Register participation                    |
| GET    | `/api/v1/airdrops/:id/participants` | Owner, Admin                       | List participants                         |

**Business Logic:**

- Status (`ongoing` / `upcoming` / `ended`) computed dynamically from `start_date` and `end_date` — not stored as a mutable field — to prevent stale data.
- Project Owners cannot participate in airdrops.

---

### 9.4 Ambassador Program Module

The most complex module. Supports a dynamic form builder, applicant management, and internal messaging between Project Owner and applicants.

| Method | Endpoint                                              | Access                | Description                                             |
| ------ | ----------------------------------------------------- | --------------------- | ------------------------------------------------------- |
| POST   | `/api/v1/ambassador-programs`                         | Project Owner         | Create program                                          |
| GET    | `/api/v1/ambassador-programs`                         | Public                | List programs                                           |
| GET    | `/api/v1/ambassador-programs/:id`                     | Public                | Program detail + form schema                            |
| PATCH  | `/api/v1/ambassador-programs/:id`                     | Owner, Admin          | Edit program                                            |
| DELETE | `/api/v1/ambassador-programs/:id`                     | Owner, Admin          | Soft delete                                             |
| POST   | `/api/v1/ambassador-programs/:id/apply`               | Individual, Publisher | Submit application + form responses                     |
| GET    | `/api/v1/ambassador-programs/:id/applications`        | Owner, Admin          | List applicants (with filters)                          |
| PATCH  | `/api/v1/ambassador-programs/:id/applications/:appId` | Owner, Admin          | Update applicant status (shortlisted/rejected/selected) |
| GET    | `/api/v1/ambassador-programs/:id/applications/export` | Owner, Admin          | Export applicant list                                   |

#### Dynamic Form Builder Requirements

- Project Owners define custom form fields via a JSON schema stored in `ambassador_form_fields`. Supported field types: `text`, `textarea`, `select`, `multi-select`, `radio`, `checkbox`, `file upload`, `url`, `email`, `phone`.
- Form schema validated server-side before storage.
- Applicant responses stored as JSONB in `ambassador_form_responses`, with `field_id` references for integrity.
- Base fields always collected regardless of custom form: full name, email, country (sourced from user profile on submission).

---

### 9.5 Events Module

| Method | Endpoint                   | Access        | Description                                    |
| ------ | -------------------------- | ------------- | ---------------------------------------------- |
| POST   | `/api/v1/events`           | Project Owner | Create event                                   |
| GET    | `/api/v1/events`           | Public        | List events (filter: type, status, date range) |
| GET    | `/api/v1/events/:id`       | Public        | Event detail                                   |
| PATCH  | `/api/v1/events/:id`       | Owner, Admin  | Edit event                                     |
| DELETE | `/api/v1/events/:id`       | Owner, Admin  | Soft delete                                    |
| POST   | `/api/v1/events/:id/media` | Owner         | Upload post-event images; add video link       |
| GET    | `/api/v1/events/:id/media` | Public        | List event media                               |

**Business Logic:**

- Venue type: `online` or `offline`. Online events store platform (Zoom, Google Meet, MS Teams, Other) and meeting URL. Offline events store address, city, country, and contact details.
- OG meta generation for shareable links must include: event name, brief description, date/time, and banner image URL.
- Status computed from `event_date`: `upcoming` / `ongoing` / `ended`.
- Video field: URL only (YouTube, Twitter Spaces, etc.) — no direct video file upload.

---

### 9.6 Project Directory Module

| Method | Endpoint                       | Access        | Description                                           |
| ------ | ------------------------------ | ------------- | ----------------------------------------------------- |
| POST   | `/api/v1/projects`             | Project Owner | Create project listing                                |
| GET    | `/api/v1/projects`             | Public        | List projects (filter: category, blockchain, keyword) |
| GET    | `/api/v1/projects/:id`         | Public        | Project detail                                        |
| PATCH  | `/api/v1/projects/:id`         | Owner, Admin  | Edit project listing                                  |
| DELETE | `/api/v1/projects/:id`         | Owner, Admin  | Soft delete                                           |
| POST   | `/api/v1/projects/:id/updates` | Owner         | Post a project update                                 |
| GET    | `/api/v1/projects/:id/updates` | Public        | List project updates                                  |

**Business Logic:**

- A project owner may have multiple projects (one account can manage multiple listings).
- Contract addresses: stored as an array; each entry includes blockchain identifier and address string. Minimum 1, no maximum.
- Team members: stored as a one-to-many relationship in `project_team_members`. Profile links stored as JSONB array.
- Whitepaper: accept file upload (PDF) or external URL. If file, store in object storage.
- Project updates (latest developments): separate timeline entity, displayed chronologically on the project detail page.
- Edit + re-submit: full edit allowed post-publication. Version history not required in Phase 1 but table structure should allow for it.

---

### 9.7 Research Papers Module

- Researchers upload PDF papers and manage a rich personal profile page.
- Researcher profile fields: profile picture, full name, email, phone, Telegram, social links, education qualifications (array), awards (array), work experience (array), biography.
- Each profile field has an associated visibility toggle stored in a `researcher_profile_visibility` JSON object — controls which sections are shown publicly.
- Papers stored in object storage. Metadata (title, abstract, publication date, co-authors, keywords) stored in `research_papers` table.

| Method | Endpoint                                   | Access       | Description                                             |
| ------ | ------------------------------------------ | ------------ | ------------------------------------------------------- |
| POST   | `/api/v1/research/papers`                  | Researcher   | Upload research paper                                   |
| GET    | `/api/v1/research/papers`                  | Public       | List published papers                                   |
| GET    | `/api/v1/research/papers/:id`              | Public       | Paper detail + download link                            |
| PATCH  | `/api/v1/research/papers/:id`              | Owner, Admin | Edit paper metadata                                     |
| DELETE | `/api/v1/research/papers/:id`              | Owner, Admin | Soft delete paper                                       |
| GET    | `/api/v1/research/researchers/:id`         | Public       | Public researcher profile (respects visibility toggles) |
| PATCH  | `/api/v1/research/researchers/:id/profile` | Owner        | Update profile data and visibility settings             |

---

### 9.8 Contact Us Module

- `POST /api/v1/contact` — Accepts: `name`, `email`, `subject`, `message`. Rate limited to 5 submissions per IP per hour.
- Submission stored in `contact_submissions` table and triggers email notification to admin.
- CAPTCHA verification (Google reCAPTCHA v3 or hCaptcha) required server-side.

---

### 9.9 Static Pages & CMS Module

- Static pages: About Us, Privacy Policy, Terms & Conditions, Disclaimer, DMCA. Stored as sanitised HTML in `static_pages` table with a slug identifier.
- `GET /api/v1/pages/:slug` — Public. Returns page content.
- `PATCH /api/v1/admin/pages/:slug` — Admin only. Updates page content. Audit log entry created on each update.
- Page version history maintained in `static_page_versions` for rollback capability.

---

### 9.10 Advertisements / Banner Module

- Admin uploads banner images and assigns them to page placements (top/bottom of each named page).
- Each placement slot can be toggled on/off per page independently.
- Banner entities: `banner_id`, `title`, `image_url`, `link_url`, `placement` (page slug + position), `is_active`, `start_date`, `end_date`.
- `GET /api/v1/banners?page=news&position=top` — Public. Returns active banner for the requested slot.
- Impression tracking: `POST /api/v1/banners/:id/impression` — increments view counter (debounced per session).
- Click tracking: `POST /api/v1/banners/:id/click`.

---

## 10. Notification & Internal Messaging System

### 10.1 Internal Messaging

- Conversation threads are created automatically when a Project Owner sends a message to a job applicant or ambassador applicant.
- Participants per thread: exactly 2 (Project Owner and applicant). Group messaging not required in Phase 1.
- Messages stored in `messages` table: `conversation_id`, `sender_id`, `body` (text), `is_read`, `created_at`.
- API endpoints:
  - `GET /api/v1/messages` — list user's conversations.
  - `GET /api/v1/messages/:conversationId` — list messages in thread.
  - `POST /api/v1/messages/:conversationId` — send message.
- Real-time delivery via WebSocket (Socket.IO or native ws). Fallback to polling (every 30 sec) if WebSocket unavailable.
- Unread count returned in conversation list response and in a dedicated `GET /api/v1/messages/unread-count` endpoint for nav badge.

### 10.2 Notification System

- Notification types: `application_received`, `application_status_updated`, `new_message`, `comment_reply`, `content_approved`, `content_rejected`, `badge_awarded`, `system_announcement`.
- Notifications stored in `notifications` table. Delivery channels: in-app (database) + email (async queue).
- User notification preferences stored per-type per-channel in `notification_preferences`.
- API endpoints:
  - `GET /api/v1/notifications` — paginated list.
  - `PATCH /api/v1/notifications/:id/read` — mark read.
  - `PATCH /api/v1/notifications/read-all` — mark all read.
- Web Push notification support (Web Push API) optional in Phase 2.

---

## 11. Internationalisation (i18n) & Geo-Detection

- Backend serves translation keys via API for frontend rendering. Translations stored in `languages` table or as JSON files per locale.
- Supported locale resolution order: (1) User account preference, (2) `Accept-Language` request header, (3) GeoIP lookup, (4) Default (`en-US`).
- Geo-detection: Use MaxMind GeoLite2 (self-hosted) or ip-api.com to resolve country and language from client IP.
  - Endpoint: `GET /api/v1/geo/detect` — returns `{ country_code, country_name, suggested_locale }`.
- All translatable content (static pages, UI strings) stored with locale key. Dynamic user content not machine-translated in Phase 1.
- Locale list managed in the `languages` table. Admin can add/disable locales.
- RTL languages: response includes `is_rtl` boolean flag per locale to assist frontend rendering.

---

## 12. File Storage & Media Management

### 12.1 Upload Flow

1. Client requests a pre-signed upload URL: `POST /api/v1/storage/presign`.
2. Backend validates user permission and file type, generates a pre-signed S3/R2 URL with a 10-minute TTL.
3. Client uploads directly to object storage using the pre-signed URL (no file passes through the application server).
4. Client notifies backend of completion: `POST /api/v1/storage/confirm` with the object key. Backend validates the upload and associates it with the relevant entity.

### 12.2 File Type & Size Limits

| Content Type                | Allowed MIME Types                                       | Max Size                 |
| --------------------------- | -------------------------------------------------------- | ------------------------ |
| Article/News image          | `image/jpeg`, `image/png`, `image/webp`                  | 5 MB                     |
| Profile avatar              | `image/jpeg`, `image/png`, `image/webp`                  | 2 MB                     |
| Project logo                | `image/jpeg`, `image/png`, `image/svg+xml`, `image/webp` | 2 MB                     |
| Project banner              | `image/jpeg`, `image/png`, `image/webp`                  | 5 MB                     |
| Event banner                | `image/jpeg`, `image/png`, `image/webp`                  | 5 MB                     |
| Event post-event photos     | `image/jpeg`, `image/png`, `image/webp`                  | 10 MB each, 20 files max |
| Whitepaper / Research paper | `application/pdf`                                        | 50 MB                    |
| Project intro video         | No direct upload — URL link only                         | N/A                      |

### 12.3 Image Processing

- After upload confirmation, enqueue background job to generate responsive image variants: `thumbnail` (150×150), `medium` (600×Auto), `large` (1200×Auto).
- Use Sharp (Node.js) or Pillow (Python) for processing. Store variants as separate objects.
- Strip EXIF metadata from all uploaded images for privacy.
- Serve all media via CDN URL, not direct object storage URL.

---

## 13. Search & Filtering

- Global search endpoint: `GET /api/v1/search?q=keyword&modules=news,jobs,projects`. Returns aggregated results from all selected modules.
- Module-specific search via query parameter on each module list endpoint.
- Search indexed fields: article title, article body excerpt, job title, job company, project name, token ticker, airdrop name, event name, ambassador program title.
- Primary search engine: Typesense or Elasticsearch. PostgreSQL full-text search used as fallback/development environment.
- Search index updated via background job on content create/update/delete — not inline with the write request.
- Filtering: all list endpoints support server-side filtering by relevant categorical fields (category, blockchain, status, date range, reward type, etc.).
- Sorting: all list endpoints support sort by `created_at`, `updated_at`, `view_count`, `likes_count` with ASC/DESC order.
- Pagination: default page size 12 for public feeds (card grids), 25 for admin tables. Max page size 100.

---

## 14. Export & Sharing Features

### 14.1 Export

- Supported formats: **PDF** and **Excel (XLSX)**.
- Export triggered via `GET /api/v1/{module}/{id}/export?format=pdf|xlsx`.
- Exports generated asynchronously via job queue for large datasets (>500 rows). Response: `202 Accepted` with a `job_id`. Client polls `GET /api/v1/exports/:jobId/status` until complete, then downloads via a temporary signed URL.
- For small datasets (<500 rows), export generated synchronously and streamed directly.
- PDF generation: Puppeteer (headless Chromium) or WeasyPrint. Excel: ExcelJS or similar.

### 14.2 Share Links & Open Graph

- Every content item (article, job, airdrop, ambassador program, event, project) has a canonical slug-based URL.
- Share link endpoint: `GET /api/v1/{module}/{id}/share` — returns `{ share_url, og_title, og_description, og_image }`.
- Open Graph meta tags served via a dedicated server-side rendered endpoint or SSR-compatible API response for link preview crawlers (Twitter/X Card, Facebook, Telegram).
- OG image auto-generated from content fields if no banner is uploaded (text overlay on template background).

---

## 15. Admin Control Panel — Backend Requirements

| Admin Feature             | Backend Requirement                                                                                                                                                   |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| User Management           | CRUD on all user accounts. Endpoints: list, view, freeze (`status=frozen`), unfreeze, delete (soft). Filter by role, status, registration date.                       |
| Verified Badge            | `PATCH /api/v1/admin/users/:id/verify` — sets `is_verified=true` and badge type (`project_owner` / `publisher` / `individual`).                                       |
| Content Moderation        | Endpoints to view, hide (soft delete), restore any content across all modules. Reason stored in `moderation_log`.                                                     |
| Posting Permission Toggle | `PATCH /api/v1/admin/users/:id/permissions` — toggles `can_post_articles`, `can_post_news` per user.                                                                  |
| Banner Management         | Full CRUD on banners and page placement assignments. Toggle active/inactive per placement slot.                                                                       |
| Static Page CMS           | `PATCH` on static page content. Edit history maintained.                                                                                                              |
| Internal Messaging        | Admin can initiate conversations with any user type.                                                                                                                  |
| Researcher Invite         | `POST /api/v1/admin/researchers/invite` — generates single-use invite token and sends to email.                                                                       |
| Analytics Dashboard       | GET endpoints returning: total users by role, total content counts by module, daily/weekly active users, top viewed content, banner impressions/clicks.               |
| Audit Log                 | All admin actions written to `audit_logs`: `actor_id`, `action`, `target_type`, `target_id`, `timestamp`, `ip_address`. Read-only via `GET /api/v1/admin/audit-logs`. |
| Feature Flags             | Global toggles (e.g., maintenance mode, registration open/closed). `GET`/`PATCH /api/v1/admin/feature-flags`.                                                         |

---

## 16. Security Requirements

| Security Control     | Requirement                                                                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Password Storage     | bcrypt with minimum cost factor 12. No MD5/SHA1.                                                                                                 |
| Transport Security   | HTTPS enforced everywhere. HSTS header with min-age 1 year. TLS 1.2 minimum, TLS 1.3 preferred.                                                  |
| SQL Injection        | All database queries use parameterised statements/ORM query builders. No raw string concatenation in queries.                                    |
| XSS Prevention       | All user-generated HTML sanitised server-side before storage. CSP headers on API responses.                                                      |
| CSRF Protection      | `SameSite=Strict` on session cookies. CSRF token required for state-changing form submissions.                                                   |
| CORS                 | Strict CORS allowlist (production domain only). Credentials allowed only for allowlisted origins.                                                |
| File Upload Security | MIME type validated from file content (magic bytes), not just extension. Uploaded files scanned for malware (ClamAV or AWS Macie).               |
| Secret Management    | All secrets stored in environment variables or secrets manager (AWS Secrets Manager / HashiCorp Vault). No secrets in codebase or Docker images. |
| Dependency Security  | Automated dependency vulnerability scanning (Dependabot / Snyk) in CI pipeline. No critical/high CVEs in production dependencies.                |
| Admin Access         | Admin routes accessible only from internal network or via VPN. TOTP MFA mandatory for admin accounts.                                            |
| Data Minimisation    | Only collect data fields specified in requirements. No tracking pixels or third-party analytics SDKs on backend.                                 |
| Penetration Testing  | Third-party penetration test required before public launch.                                                                                      |

---

## 17. Performance & Scalability

| Metric                                  | Target                                                    |
| --------------------------------------- | --------------------------------------------------------- |
| API p95 response time (read endpoints)  | < 200 ms                                                  |
| API p95 response time (write endpoints) | < 500 ms                                                  |
| API p99 response time (all)             | < 1,000 ms                                                |
| Concurrent users (initial launch)       | 5,000 concurrent connections                              |
| Database connection pooling             | Min 10, Max 100 connections per application instance      |
| Cache hit rate (public feeds)           | > 80%                                                     |
| File upload throughput                  | < 5 seconds for a 5 MB image including variant generation |
| Search query latency                    | < 100 ms for indexed search                               |
| Uptime SLA                              | 99.9% monthly                                             |

### 17.1 Caching Strategy

- Public content list endpoints (news, jobs, airdrops, events, projects): cache in Redis with TTL of **60 seconds**. Cache invalidated on any write to the module.
- Individual content detail pages: cache with TTL of **5 minutes**. Cache invalidated on update.
- User session and auth tokens: stored in Redis.
- Static page content: cache with TTL of **1 hour**. Invalidated on admin edit.
- Banner placements: cache with TTL of **5 minutes**.
- **Do NOT cache:** any authenticated user-specific data, dashboard data, or admin data.

---

## 18. DevOps, CI/CD & Infrastructure

### 18.1 Environment Tiers

| Tier        | Description                                                           |
| ----------- | --------------------------------------------------------------------- |
| Development | Local Docker Compose. Seeded with realistic dummy data.               |
| Staging     | Cloud-hosted mirror of production. Used for QA and client preview.    |
| Production  | Cloud-hosted. Blue-green deployment to enable zero-downtime releases. |

### 18.2 CI/CD Pipeline (GitHub Actions)

- **On pull request:** lint, unit tests, integration tests, dependency vulnerability scan, Docker image build.
- **On merge to main:** all above + automated staging deployment + end-to-end API tests.
- **On release tag:** production deployment with rollback on health check failure.
- Secrets injected via GitHub Actions secrets or cloud-native secrets manager — never hardcoded.

### 18.3 Infrastructure Requirements

- **Application:** minimum 2 application server instances behind load balancer for high availability.
- **Database:** PostgreSQL in primary-replica configuration. Automated daily backups with 30-day retention. Point-in-time recovery enabled.
- **Redis:** managed service (AWS ElastiCache / Upstash) with persistence enabled.
- **Object Storage:** versioning enabled. Public-read policy only for confirmed media files.
- **Logging:** structured JSON logs. Aggregated in Datadog / Grafana Loki. Retention: 90 days.
- **Alerting:** PagerDuty / OpsGenie alerts on: error rate >1%, p99 latency >2s, disk >80%, memory >85%.

---

## 19. Third-Party Integrations

| Service                        | Purpose                                                    | Integration Method             |
| ------------------------------ | ---------------------------------------------------------- | ------------------------------ |
| SendGrid / AWS SES             | Transactional email (verification, notifications, exports) | REST API via queue worker      |
| MaxMind GeoLite2 / ip-api.com  | IP-based country and locale detection                      | Local DB lookup or REST API    |
| Cloudflare                     | CDN, DDoS protection, SSL termination, WAF                 | DNS + API for cache purge      |
| AWS S3 / Cloudflare R2         | Object storage for all media and document files            | AWS SDK / S3-compatible API    |
| Google reCAPTCHA v3 / hCaptcha | Bot protection on contact and registration forms           | Server-side token verification |
| Typesense / Elasticsearch      | Full-text and faceted search                               | REST API / SDK                 |
| Puppeteer / WeasyPrint         | PDF generation for export feature                          | Internal library               |
| ExcelJS                        | Excel export generation                                    | Internal library               |
| ClamAV / AWS Macie             | Uploaded file malware scanning                             | Local daemon / AWS API         |
| Socket.IO / ws                 | Real-time WebSocket for internal messaging                 | Server-side library            |
| TOTP library (otpauth)         | Admin MFA via authenticator app                            | Server-side library            |

---

## 20. Required Skill Sets

### 20.1 Backend Engineering

| Skill                                           | Level Required | Used For                                                             |
| ----------------------------------------------- | -------------- | -------------------------------------------------------------------- |
| Node.js (TypeScript) or Python (Django/FastAPI) | Advanced       | Core application server, API layer, business logic                   |
| RESTful API design                              | Advanced       | All module endpoints, request/response contract design               |
| JWT & OAuth 2.0 authentication                  | Advanced       | Auth flows, refresh token rotation, MFA                              |
| Role-Based Access Control (RBAC)                | Advanced       | Permission enforcement across all modules                            |
| WebSocket / Socket.IO                           | Intermediate   | Real-time internal messaging delivery                                |
| Background job queues (BullMQ / Celery)         | Intermediate   | Email delivery, export generation, image processing, search indexing |
| Input validation & schema design (Zod / Joi)    | Advanced       | Request sanitisation, form schema validation                         |
| Open Graph / SEO meta tag generation            | Intermediate   | Share link enrichment for all content types                          |

### 20.2 Database Engineering

| Skill                                           | Level Required | Used For                                                 |
| ----------------------------------------------- | -------------- | -------------------------------------------------------- |
| PostgreSQL 15+                                  | Advanced       | All relational data storage, complex queries, indexing   |
| Database schema design & normalisation          | Advanced       | Entity design, relationships, constraint definition      |
| ORM proficiency (Prisma / TypeORM / SQLAlchemy) | Advanced       | Data access layer, migrations                            |
| Query optimisation & execution plan analysis    | Intermediate   | Performance tuning, index design                         |
| Database migration management                   | Advanced       | Schema version control, rollback capability              |
| Soft delete & audit trail patterns              | Intermediate   | Data lifecycle management across all modules             |
| JSONB data modelling (PostgreSQL)               | Intermediate   | Dynamic form fields, researcher visibility toggles, tags |
| Redis (caching, session storage, queues)        | Intermediate   | Caching strategy, JWT blacklist, BullMQ                  |

### 20.3 Cloud & Infrastructure

| Skill                                                 | Level Required        | Used For                                                  |
| ----------------------------------------------------- | --------------------- | --------------------------------------------------------- |
| AWS (EC2/ECS, S3/R2, RDS, ElastiCache, SES)           | Intermediate–Advanced | Production hosting, file storage, managed database, email |
| Docker & Docker Compose                               | Advanced              | Containerisation of all services, local dev environment   |
| Kubernetes (K8s) basics                               | Intermediate          | Production orchestration, scaling, rolling deployments    |
| Nginx / reverse proxy configuration                   | Intermediate          | SSL termination, rate limiting, routing                   |
| CI/CD pipeline design (GitHub Actions)                | Intermediate          | Automated testing, deployment pipelines                   |
| Environment & secrets management                      | Intermediate          | Secure configuration across environment tiers             |
| Monitoring & alerting (Grafana/Prometheus or Datadog) | Intermediate          | Observability, incident response                          |
| CDN configuration (Cloudflare)                        | Intermediate          | Asset delivery, DDoS protection, cache purge API          |

### 20.4 Security Engineering

| Skill                                                 | Level Required | Used For                                                    |
| ----------------------------------------------------- | -------------- | ----------------------------------------------------------- |
| OWASP Top 10 mitigation techniques                    | Advanced       | SQL injection, XSS, CSRF, insecure direct object references |
| Cryptographic best practices (bcrypt, RS256, TLS)     | Advanced       | Password hashing, JWT signing, transport security           |
| Input sanitisation & HTML purification                | Advanced       | Rich text content safety, file upload validation            |
| Dependency vulnerability scanning (Snyk / Dependabot) | Intermediate   | CI pipeline security gate                                   |
| TOTP / MFA implementation                             | Intermediate   | Admin account protection                                    |
| Rate limiting & abuse prevention patterns             | Intermediate   | Protection of all write and auth endpoints                  |
| File upload security (MIME magic bytes, malware scan) | Intermediate   | Secure handling of user-uploaded files                      |
| Secrets management (Vault / AWS Secrets Manager)      | Intermediate   | Secure credential storage and rotation                      |

### 20.5 Integration & Supporting Skills

| Skill                                                         | Level Required | Used For                                                  |
| ------------------------------------------------------------- | -------------- | --------------------------------------------------------- |
| Third-party REST API integration                              | Advanced       | SendGrid, GeoIP, reCAPTCHA, Typesense/Elasticsearch       |
| Full-text search engine operation (Typesense / Elasticsearch) | Intermediate   | Search index design, relevance tuning, real-time indexing |
| PDF generation (Puppeteer / WeasyPrint)                       | Intermediate   | Export feature for jobs, ambassador applicants            |
| Excel/CSV generation (ExcelJS)                                | Intermediate   | Data export for project owners and admin                  |
| Image processing (Sharp / Pillow)                             | Intermediate   | Responsive image variant generation, EXIF stripping       |
| Internationalisation backend patterns                         | Intermediate   | Locale resolution, translation key serving, RTL flags     |
| WebSocket / real-time architecture                            | Intermediate   | Internal messaging delivery, unread count updates         |
| API documentation (Swagger / OpenAPI 3.0)                     | Intermediate   | Developer documentation for all endpoints                 |
| Git & version control best practices                          | Advanced       | Code management, branching strategy, PR review            |
| Technical writing                                             | Intermediate   | Internal documentation, runbooks, ADRs                    |

### 20.6 Recommended Team Composition

| Role                              | Count | Primary Responsibilities                                                                                  |
| --------------------------------- | :---: | --------------------------------------------------------------------------------------------------------- |
| Lead Backend Engineer / Architect |   1   | Architecture decisions, code review, API contract design, security oversight, DevOps guidance.            |
| Senior Backend Engineer           |  1–2  | Module implementation (news, jobs, airdrops, ambassador, events, projects), auth system, RBAC, messaging. |
| Mid-Level Backend Engineer        |  1–2  | Research module, static pages CMS, export/share features, notification system, i18n.                      |
| Database Engineer / DBA           |   1   | Schema design, migration management, query optimisation, backup strategy, indexing.                       |
| DevOps / Infrastructure Engineer  |   1   | CI/CD pipeline, Docker/K8s setup, cloud provisioning, monitoring, CDN configuration.                      |
| QA / Backend Test Engineer        |   1   | Unit, integration, and API test suite. Performance and load testing. Security test scripts.               |

> **Note:** A team of 4–5 highly experienced engineers covering multiple roles above can deliver Phase 1 if scoped into clear sprints. The minimum viable team is **Lead Backend + 2 Senior Engineers + DevOps**.

---

## 21. Assumptions, Risks & Constraints

### 21.1 Assumptions

- Frontend team will consume all backend APIs via REST; no server-side rendering (SSR) is required from the backend in Phase 1.
- No blockchain transactions, wallet connectivity, or smart contract calls are in scope for the backend in Phase 1.
- No payment processing is required in Phase 1. All platform features are free.
- Admin will be a single super-admin account in Phase 1; multi-admin role hierarchies are Phase 2.
- The platform will support English as the default language at launch with the i18n infrastructure ready to add further locales.

### 21.2 Risks

| Risk                                                       | Likelihood | Impact | Mitigation                                                                                                                 |
| ---------------------------------------------------------- | :--------: | :----: | -------------------------------------------------------------------------------------------------------------------------- |
| Spam/bot-generated content (airdrops, ambassador programs) |    High    |  High  | reCAPTCHA on forms, email verification, admin moderation queue, rate limiting.                                             |
| AI-generated article detection for publishers              |   Medium   | Medium | Warning enforced via Terms of Service; admin tooling to flag and remove. Automated AI-detection API integration (Phase 2). |
| Project Owner email validation bypass                      |   Medium   |  High  | Server-side domain matching logic with additional manual review option for edge cases.                                     |
| High-traffic surges on airdrop listings                    |    High    |  High  | Aggressive caching on public list endpoints, CDN edge caching, auto-scaling.                                               |
| File upload abuse (large files, malicious content)         |   Medium   |  High  | Pre-signed URL with size limits enforced by S3 policy, MIME validation, malware scanning.                                  |
| Data loss due to missing soft delete                       |    Low     |  High  | Soft delete enforced at ORM layer. Hard delete only via admin with audit log entry.                                        |

### 21.3 Constraints

- All data must be stored within the chosen cloud region in compliance with applicable data protection regulations (GDPR-aware design).
- No third-party tracking pixels or ad-tech SDKs permitted on the backend.
- The backend must be stateless at the application layer — all state (sessions, cache) externalised to Redis — to support horizontal scaling.

---

## 22. Glossary

| Term            | Definition                                                                                                                    |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| API             | Application Programming Interface — the set of HTTP endpoints the backend exposes.                                            |
| RBAC            | Role-Based Access Control — a system for restricting actions based on a user's assigned role.                                 |
| JWT             | JSON Web Token — a compact, signed token used for stateless authentication.                                                   |
| ORM             | Object-Relational Mapper — a library abstracting database operations into code objects.                                       |
| CDN             | Content Delivery Network — a geographically distributed cache for serving assets fast.                                        |
| Soft Delete     | Marking a record as deleted (`deleted_at` timestamp) without physically removing it from the database.                        |
| Presigned URL   | A temporary, permission-limited URL allowing direct upload to object storage without proxying through the application server. |
| OG / Open Graph | A protocol for controlling how URLs are displayed when shared on social media.                                                |
| TOTP            | Time-based One-Time Password — used for multi-factor authentication.                                                          |
| i18n            | Internationalisation — making software adaptable to multiple languages and regions.                                           |
| TRD             | Technical Requirements Document — this document.                                                                              |
| Phase 1         | The initial launch scope as defined in this document.                                                                         |

---

_Web3Broadcast Backend TRD v1.0 — Confidential_
