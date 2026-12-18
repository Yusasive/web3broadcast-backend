# Web3Broadcast API Reference

This is a NestJS REST API for a Web3 platform.

Base path: `/api/v1`  
Swagger docs: `GET /api/docs` (non-production only)

## Quick Reference

| Module | Base Path | Description |
|--------|-----------|-------------|
| Auth | /auth | Registration, login, tokens, MFA |
| Users | /users | Profile management, user lookup |
| Articles | /articles | Articles, news, insights, events |
| Jobs | /jobs | Job listings and applications |
| Airdrops | /airdrops | Airdrops, bounties, testnets |
| Ambassador | /ambassador-programs | Ambassador programs |
| Projects | /projects | Web3 project directory |
| Research | /research | Researcher dashboard (KPIs, auth score, account completion), paper library with versioning, academic history (education, awards, linked institutions, grants), career roadmap, and public researcher profiles |
| Contact | /contact | Contact form |
| Pages | /pages | CMS static pages |
| Banners | /banners | Banner/ad management |
| Messages | /messages | Internal messaging, compose, drafts |
| Notifications | /notifications | User notifications |
| Storage | /storage | S3 file storage |
| Search | /search | Global search |
| Exports | /exports | Async export job polling |
| Geo | /geo | IP geolocation |
| Admin | /admin | Admin dashboard (Overview, Users, Badges, Account Actions & Recovery, Content & Reported Moderation, External Sources & Smart Sync, Synced Content, Team RBAC, Activity Audit, Login History, Messages, Analytics, Site Settings CMS, Banners, Social & Partners, Footer, Notification Center, Profile) |
| I18N | /i18n | Internationalization |
| Subscribers | /subscribers | Newsletter subscriptions |
| Dashboard | /dashboard | Individual dashboard overview and activity feed |
| Saved Items | /saved-items | Bookmark jobs, airdrops, research papers, startups, and contributors |
| Settings | /settings | Individual user settings (profile, security, wallets, notifications, etc.) |
| Publisher | /publisher | Publisher dashboard — KPIs, analytics, articles, followers, comments, participations, public profile, and publisher-specific settings |
| Project Owner | /project-owner | Project owner dashboard — KPIs (articles, airdrop participants, ambassador applicants, job applications), recent activity, active listings, last applicants, program progress, article management, and unified application management |
| Startup Hub | /startup-hub | Startup listings, contributor discovery, public detail views (slug/id), multi-step draft autosaves, team management, and in-line connection chat threads |
| Multi Token Sender | /multi-token-sender | Bulk token/NFT distribution — wallet session, create-distribution wizard, upload wallets, history, failed transactions & retries, analytics |
| Forms & Quizzes | /forms, /form-responses, /saved-questions, /quiz-leaderboard, /publish-winners, /form-analytics, /public/quizzes, /public/forms | Forms, quizzes, governance votes and bounties — builder, public participation, responses, leaderboard, winners & payouts, question bank, analytics |

## Authentication

Authentication uses Bearer JWT tokens in the Authorization header. Refresh tokens are stored in HttpOnly cookies.

## Rate Limiting

Default: 300 requests/minute per client (set `THROTTLE_LIMIT` / `THROTTLE_TTL` in the environment to change it). Sensitive routes are stricter: login/register 10/min, forgot-password 5/min, resend-verification 3/min, contact form 5/hour.

## Common Error Codes

| Status | Meaning |
|--------|---------|
| 400 | Validation error or bad request |
| 401 | Missing or invalid access token |
| 403 | Authenticated but insufficient role/permissions |
| 404 | Resource not found |
| 409 | Conflict (e.g. email already registered) |
| 429 | Rate limit exceeded |

## Quick Start

1. Register with POST /auth/register
2. Verify email with POST /auth/verify-email
3. Login with POST /auth/login — get accessToken + refreshToken cookie
4. Include `Authorization: Bearer <accessToken>` on protected endpoints
5. Use POST /auth/refresh to get a new access token when expired

## Documentation Files

- [AUTH_USERS.md](./AUTH_USERS.md) — Auth & user endpoints
- [ARTICLES.md](./ARTICLES.md) — Articles module
- [AIRDROPS.md](./AIRDROPS.md) — Airdrops module
- [AMBASSADOR.md](./AMBASSADOR.md) — Ambassador programs
- [JOBS.md](./JOBS.md) — Jobs module
- [PROJECTS.md](./PROJECTS.md) — Projects module
- [RESEARCH.md](./RESEARCH.md) — Research module
- [ADMIN.md](./ADMIN.md) — Admin dashboard (all refactored admin & public CMS/banner/social/footer endpoints)
- [BANNERS.md](./BANNERS.md) — Banners module
- [CONTACT.md](./CONTACT.md) — Contact form
- [EXPORTS.md](./EXPORTS.md) — Exports module
- [GEO.md](./GEO.md) — Geolocation
- [I18N.md](./I18N.md) — Internationalization
- [MESSAGING.md](./MESSAGING.md) — Messaging module
- [NOTIFICATIONS.md](./NOTIFICATIONS.md) — Notifications
- [PAGES.md](./PAGES.md) — CMS pages
- [SEARCH.md](./SEARCH.md) — Global search
- [STORAGE.md](./STORAGE.md) — File storage
- [SUBSCRIBERS.md](./SUBSCRIBERS.md) — Newsletter subscriptions
- [DASHBOARD.md](./DASHBOARD.md) — Individual dashboard overview and activity feed
- [SAVED_ITEMS.md](./SAVED_ITEMS.md) — Saved items (bookmarks)
- [SETTINGS.md](./SETTINGS.md) — Individual user settings
- [PUBLISHER.md](./PUBLISHER.md) — Publisher dashboard (KPIs, analytics, articles, followers, comments, participations, public profile, settings)
- [PROJECT_OWNER.md](./PROJECT_OWNER.md) — Project owner dashboard (KPIs, recent activity, active listings, applicants, program progress, articles, applications)
- [STARTUP_HUB.md](./STARTUP_HUB.md) — Startup Hub (listings, roles, team management, contributor profiles, interest/connections)
- [MULTI_TOKEN_SENDER.md](./MULTI_TOKEN_SENDER.md) — Multi Token Sender module
- [FORMS_QUIZZES.md](./FORMS_QUIZZES.md) — Forms & Quizzes module
