# Admin Panel API Documentation

Base path: `/api/v1`

The Admin module provides administrative controls for managing users, content moderation, feature flags, and platform analytics.

---

## Table of Contents

- [Endpoints](#endpoints)
  - [Dashboard Overview](#dashboard-overview)
  - [Platform Health Diagnostics](#platform-health-diagnostics)
  - [Moderation Queue](#moderation-queue)
  - [Review Moderation Queue Item](#review-moderation-queue-item)
  - [Platform Activity Feed](#platform-activity-feed)
  - [Broadcast Platform Message](#broadcast-platform-message)
  - [List Users & KPI Summary](#list-users)
  - [Export Users CSV](#export-users-csv)
  - [Invite New User](#invite-new-user)
  - [Bulk User Actions](#bulk-user-actions)
  - [User Detail](#user-detail)
  - [Verify / Unverify User](#verify-user)
  - [Direct Message User](#direct-message-user)
  - [Update User Status](#update-user-status)
  - [Delete User](#delete-user)
  - [List Feature Flags](#list-feature-flags)
  - [Toggle Feature Flag](#toggle-feature-flag)
  - [Moderate Content](#moderate-content)
  - [Review Article](#review-article)
  - [Verified Badges](#verified-badges)
  - [Account Actions](#account-actions)
  - [Account Recovery](#account-recovery)
  - [Content Moderation](#content-moderation)
  - [External Sources](#external-sources)
  - [Reported Content](#reported-content)
  - [Synced Content](#synced-content)
  - [Admin Management (RBAC)](#admin-management)
  - [List Verification Requests](#list-verification-requests)
  - [Review Verification Request](#review-verification-request)

---

## Endpoints

### Dashboard Overview

**`GET /admin/dashboard`** — 🔒 Requires Bearer Token + ADMIN role

Returns the complete Admin Dashboard Overview payload: KPIs with period deltas, role counts, 14-day daily user registrations, user distribution by role, moderation queue preview, pending verification requests, recent platform activity, live platform health diagnostics, and recently registered users.

**Query Parameters:**

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `range` | string | `30d` | Time range filter: `today`, `7d`, `30d`, `all` |
| `trendDays` | number | `14` | Daily signup buckets (min `7`, max `90`) |

**Response `200`:**
```json
{
  "serverTime": "2026-04-23T13:55:00.000Z",
  "range": "30d",
  "kpis": {
    "totalRegisteredUsers": { "total": 48294, "changePct": 12.4, "newThisWeek": 1842, "newInRange": 6120 },
    "pendingApprovals": {
      "total": 23,
      "urgentCount": 3,
      "breakdown": { "articles": 10, "news": 5, "researchPapers": 4, "jobs": 2, "airdrops": 1, "ambassadorPrograms": 1, "projects": 0 }
    },
    "verificationRequests": { "pending": 9, "newInRange": 9 },
    "monthlyPlatformRevenue": { "amount": 0, "currency": "USD", "changePct": 0, "configured": false }
  },
  "roleCounts": { "projectOwners": 2841, "publishers": 1204, "researchers": 687, "individuals": 43000, "admins": 12 },
  "registrationTrend": [{ "date": "2026-04-10", "dayLabel": "F", "count": 42 }],
  "userDistribution": {
    "total": 48294,
    "segments": [{ "role": "INDIVIDUAL", "label": "Individuals", "count": 42498, "percentage": 88.0 }]
  },
  "moderationQueue": { "totalPending": 23, "urgentCount": 3, "items": [] },
  "verificationRequests": { "totalPending": 9, "items": [] },
  "recentActivity": [],
  "platformHealth": { "checkedAt": "...", "apiUptime": {}, "serverLoad": {}, "databaseHealth": {}, "cacheHealth": {}, "cdnPerformance": {}, "memoryUsage": {}, "searchIndex": {} },
  "recentlyRegisteredUsers": []
}
```

**Error responses:**
- `401` — Unauthorized
- `403` — Insufficient role

---

### Platform Health Diagnostics

**`GET /admin/health`** — 🔒 Requires Bearer Token + ADMIN role

Returns live, uncached system performance metrics: API uptime, CPU load average, memory usage, PostgreSQL latency, Redis cache latency, CDN/storage configuration status, and published search index document count.

---

### Moderation Queue

**`GET /admin/moderation-queue`** — 🔒 Requires Bearer Token + ADMIN role

Paginated list of all content awaiting admin approval across `article`, `research`, `job`, `airdrop`, `ambassador`, and `project`.

**Query Parameters:** `page`, `limit`, `search`, `entityType` (`article` | `research` | `job` | `airdrop` | `ambassador` | `project`).

---

### Review Moderation Queue Item

**`POST /admin/moderation-queue/:entityType/:id/review`** — 🔒 Requires Bearer Token + ADMIN role

Approves (`APPROVE`) or rejects (`REJECT`) any pending item in the moderation queue. Notifies the author, records an audit log entry, and invalidates the overview cache.

**Request Body:**
```json
{
  "decision": "APPROVE",
  "note": "Approved for publication."
}
```

---

### Platform Activity Feed

**`GET /admin/activity`** — 🔒 Requires Bearer Token + ADMIN role

Paginated unified feed of platform events (`BADGE`, `CONTENT`, `RESEARCH`, `SYSTEM`, `FLAG`, `AUDIT`). Supports optional `category` filter.

---

### Broadcast Platform Message

**`POST /admin/broadcast`** — 🔒 Requires Bearer Token + ADMIN role

Sends a platform-wide internal message to all active users (or selected roles). Appears in every recipient's inbox and triggers an in-app `PLATFORM_BROADCAST` notification. Recorded in the audit log.

**Request Body:**
```json
{
  "message": "Scheduled maintenance will occur tonight at 02:00 UTC.",
  "subject": "Platform Announcement",
  "roles": ["PUBLISHER", "PROJECT_OWNER"]
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `message` | string | Yes | Message body (1–4000 chars) |
| `subject` | string | No | Thread subject (defaults to `"Platform Announcement"`) |
| `roles` | Role[] | No | Omit to broadcast to all active users across all roles |

**Response `200`:**
```json
{
  "subject": "Platform Announcement",
  "roles": null,
  "recipientCount": 48294,
  "deliveredCount": 48294,
  "sentAt": "2026-04-23T13:55:00.000Z"
}
```

---

### List Users

**`GET /admin/users`** — 🔒 Requires Bearer Token + ADMIN role

Returns the 5 role KPI cards (`summary`) and a paginated list of users (`data`, `meta`).

**Query Parameters:**

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `page` | number | `1` | Page number |
| `limit` | number | `10` | Items per page |
| `search` | string | — | Search by name, email, or `@handle` |
| `role` | string | — | `PROJECT_OWNER`, `PUBLISHER`, `RESEARCHER`, `INDIVIDUAL`, `ADMIN` |
| `status` | string | — | `ACTIVE`, `PENDING`, `FROZEN`, `HIDDEN`, `FLAGGED` |
| `sort` | string | `newest` | `newest`, `oldest`, `name_asc`, `most_active` |

**Response `200`:**
```json
{
  "summary": {
    "totalUsers": { "count": 48294, "changePct": 12.4 },
    "projectOwners": { "count": 2841, "changePct": 8.1 },
    "publishers": { "count": 1204, "changePct": 5.3 },
    "researchers": { "count": 687, "changePct": 3.8 },
    "individuals": { "count": 43562, "changePct": 10.4 },
    "admins": { "count": 12, "changePct": 0 }
  },
  "data": [
    {
      "id": "uuid",
      "name": "Kwame Asante",
      "initials": "KA",
      "username": "kwameasante",
      "email": "kwame@asan.com",
      "role": "PUBLISHER",
      "status": "ACTIVE",
      "displayStatus": "ACTIVE",
      "isVerified": true,
      "isFlagged": false,
      "openReportsCount": 0,
      "activityScore": 78,
      "contentCount": 130,
      "country": "Ghana",
      "avatarKey": null,
      "avatarColor": "#38bdf8",
      "createdAt": "2026-03-15T00:00:00.000Z",
      "lastSeenAt": "2026-04-23T09:55:00.000Z"
    }
  ],
  "meta": { "page": 1, "limit": 10, "total": 48294, "totalPages": 4830 }
}
```

Standalone KPI endpoint: **`GET /admin/users/summary`**.

---

### Export Users CSV

**`GET /admin/users/export`** — 🔒 Requires Bearer Token + ADMIN role

Streams a `text/csv` download (`users-export.csv`) using the same `role`, `status`, `search`, and `sort` query parameters as `GET /admin/users` (up to 5,000 rows).

---

### Invite New User

**`POST /admin/users/invite`** — 🔒 Requires Bearer Token + ADMIN role

Sends an onboarding invitation email to a new user. Body: `{ "email": "user@example.com", "role": "PUBLISHER" }` (`role` optional; `RESEARCHER` uses the token-gated researcher invite flow).

---

### Bulk User Actions

**`POST /admin/users/bulk-action`** — 🔒 Requires Bearer Token + ADMIN role

Applies `FREEZE`, `HIDE`, `MESSAGE`, or `DELETE` to 1–200 selected user IDs.

**Request Body:**
```json
{
  "userIds": ["uuid-1", "uuid-2"],
  "action": "FREEZE"
}
```

For `action: "MESSAGE"`, include `message` (required) and optional `subject`.

---

### User Detail

**`GET /admin/users/:userId`** — 🔒 Requires Bearer Token + ADMIN role

Returns full user drawer data: email, country, joined/last-seen timestamps, activity score, content breakdown, profile fields, and `recentActivity`.

---

### Verify User

**`PATCH /admin/users/:userId/verify`** — 🔒 Requires Bearer Token + ADMIN role

Grants or revokes the verified badge (`{ "isVerified": true, "badgeType": "VERIFIED" }`). Auto-approves any pending verification request when granting.

---

### Direct Message User

**`POST /admin/users/:userId/message`** — 🔒 Requires Bearer Token + ADMIN role

Sends an internal system message into the user's inbox (`{ "message": "...", "subject": "..." }`).

---

### Update User Status

**`PATCH /admin/users/:userId/status`** — 🔒 Requires Bearer Token + ADMIN role

Update a user's account status. Records action in audit log.

**Request Body:**
```json
{
  "status": "ACTIVE"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `status` | string | Yes | New status: ACTIVE, FROZEN, or DEACTIVATED |

**Response `200`:**
```json
{
  "id": "uuid",
  "status": "ACTIVE",
  "updatedAt": "2026-01-01T00:00:00.000Z"
}
```

**Error responses:**
- `400` — Invalid status
- `401` — Unauthorized
- `403` — Insufficient role
- `404` — User not found

---

### Delete User

**`DELETE /admin/users/:userId`** — 🔒 Requires Bearer Token + ADMIN role

Soft delete a user account. Records action in audit log.

**Response `200`:**
```json
{
  "message": "User deleted successfully"
}
```

**Error responses:**
- `401` — Unauthorized
- `403` — Insufficient role
- `404` — User not found

---

### List Feature Flags

**`GET /admin/feature-flags`** — 🔒 Requires Bearer Token + ADMIN role

List all feature flags and their enabled/disabled state.

**Response `200`:**
```json
[
  { "key": "enable_airdrops", "value": true, "description": "Toggle the airdrops module" },
  { "key": "enable_ambassador", "value": true, "description": "Toggle ambassador programs" }
]
```

**Error responses:**
- `401` — Unauthorized
- `403` — Insufficient role

---

### Toggle Feature Flag

**`PATCH /admin/feature-flags/:key`** — 🔒 Requires Bearer Token + ADMIN role

Toggle a feature flag. Records action in audit log.

**Request Body:**
```json
{
  "value": true
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `value` | boolean | Yes | New enabled state |

**Response `200`:**
```json
{
  "key": "enable_airdrops",
  "value": true,
  "updatedAt": "2026-01-01T00:00:00.000Z"
}
```

**Error responses:**
- `400` — Invalid value
- `401` — Unauthorized
- `403` — Insufficient role
- `404` — Feature flag not found

---

### Moderate Content

**`POST /admin/moderate`** — 🔒 Requires Bearer Token + ADMIN role

Apply a moderation action on content. Records in audit log.

**Request Body:**
```json
{
  "entityType": "article",
  "entityId": "uuid",
  "action": "delete"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `entityType` | string | Yes | Content type: article, job, airdrop, ambassador, project, research |
| `entityId` | string | Yes | UUID of the entity |
| `action` | string | Yes | Action: delete, feature, unfeature |

**Response `200`:**
```json
{
  "message": "Content moderated successfully"
}
```

**Error responses:**
- `400` — Invalid entityType or action
- `401` — Unauthorized
- `403` — Insufficient role
- `404` — Entity not found

---

### Review Article

**`POST /admin/articles/:id/review`** — 🔒 Requires Bearer Token + ADMIN role

Approves (publishes) or requests changes (returns to draft) on an article submitted for review. Posts a message into the article's editorial-review conversation and, on approval, notifies the author.

**Path Parameters:**

| Param | Type | Description |
|-------|------|-------------|
| `id` | string | UUID of the article |

**Request Body:**
```json
{
  "decision": "APPROVE",
  "note": "Great work, publishing now."
}
```

| Field | Type | Required | Description |
|-------|------|----------|--------------|
| `decision` | string | Yes | `APPROVE` or `REQUEST_CHANGES` |
| `note` | string | No | Message to post to the editorial-review conversation. If omitted, a default message is used (e.g. `Your article "<title>" has been approved and published.` / `Your article "<title>" needs changes before it can be published.`) |

**Side effects:**
- `APPROVE` — sets the article's `status` to `PUBLISHED` and `publishedAt` to now; notifies the author (notification type `ARTICLE_PUBLISHED`).
- `REQUEST_CHANGES` — sets the article's `status` back to `DRAFT`.
- Both decisions post the note (or the default message) into the article's editorial-review conversation, which itself triggers `NEW_INTERNAL_MESSAGES`/`MESSAGE_REPLIES` notifications.

**Response `200`:**
```json
{
  "articleId": "uuid",
  "status": "PUBLISHED",
  "conversationId": "uuid"
}
```

**Error responses:**
- `401` — Unauthorized
- `403` — Insufficient role
- `404` — Article not found

---

### Verified Badges

Endpoints powering the **Verified Badges** admin screen (Pending Requests, Verified Accounts, and Revoked Badges tabs):

- **`GET /admin/badges/summary`** — 4 KPI cards (`pendingRequests`, `verifiedAccounts`, `revokedBadges`, `avgApprovalTime`).
- **`GET /admin/badges/requests`** — Paginated pending verification requests (`search`, `role`, `sort`: `newest` | `oldest` | `urgent`) with computed 5-item `checklist`, `priority` (`URGENT` | `PENDING` | `NEEDS_REVIEW`), `isReviewed`, and `platformStats`.
- **`PATCH /admin/badges/requests/:id/review-mark`** — Mark a single pending request as reviewed.
- **`POST /admin/badges/requests/mark-reviewed`** — Mark all pending requests as reviewed.
- **`POST /admin/badges/requests/approve-all`** — Bulk-approve all pending verification requests at once.
- **`GET /admin/badges/verified`** — Paginated verified accounts (`search`, `role`, `sort`: `newest` | `oldest` | `name_asc`) with `verifiedSince`, `activityScore`, and `badgeLabel`.
- **`GET /admin/badges/verified/export`** — CSV export (`verified-badges-export.csv`).
- **`POST /admin/badges/manual-grant`** — Manually grant a verified badge by email, `@username`, or UUID (`{ "identifier": "kwame@example.com", "badgeType": "Verified Publisher", "note": "..." }`).
- **`POST /admin/badges/:userId/revoke`** — Revoke a user's badge with a recorded reason (`{ "reason": "Policy Violation — spam posting" }`).
- **`GET /admin/badges/revoked`** — Paginated currently revoked badges with `reason` and `revokedAt`.
- **`GET /admin/badges/revoked/export`** — CSV export (`revoked-badges-export.csv`).
- **`POST /admin/badges/:userId/restore`** — Restore a previously revoked badge.

---

### Account Actions

Endpoints powering the **Account Actions** admin screen (Active Actions: Frozen, Hidden, Deleted, Flagged sub-tabs; right-hand detail panel; Activity Logs / History tab; and Bulk Account Actions):

- **`GET /admin/account-actions`** — Paginated accounts for `tab` (`FROZEN` | `HIDDEN` | `DELETED` | `FLAGGED`), with `role`, `sort` (`newest` | `oldest` | `name_asc`), `search`, and `summary` (the 4 KPI cards).
- **`GET /admin/account-actions/summary`** — Standalone 4 KPI cards (`frozen`, `hidden`, `deleted`, `flagged` with weekly/monthly deltas).
- **`GET /admin/account-actions/history`** — Paginated Account Action Log (`actionType`: `ALL` | `FREEZE` | `UNFREEZE` | `HIDE` | `UNHIDE` | `DELETE` | `RESTORE` | `FLAG`, `from`, `to`, `search`, `page`, `limit`), merging admin audit actions and system flags.
- **`GET /admin/account-actions/history/export`** — CSV export (`account-action-log.csv`) using the same filters.
- **`GET /admin/account-actions/:userId`** — Right-hand detail panel (`Account Details`, `Reason for Action`, and `actionHistory` timeline).
- **`POST /admin/account-actions/:userId/freeze`** — Freeze account (`{ "reason": "..." }`), revoke sessions, notify user.
- **`POST /admin/account-actions/:userId/unfreeze`** — Unfreeze account, notify user of reactivation.
- **`POST /admin/account-actions/:userId/hide`** — Hide account (`{ "reason": "..." }`), revoke sessions.
- **`POST /admin/account-actions/:userId/unhide`** — Unhide account, restore visibility.
- **`POST /admin/account-actions/:userId/delete`** — Soft-delete account (`{ "reason": "..." }`), revoke sessions.
- **`POST /admin/account-actions/:userId/restore`** — Restore a deleted account if its original email is still available.
- **`POST /admin/account-actions/:userId/dismiss-flags`** — Dismiss all open reports on a flagged account.
- **`POST /admin/account-actions/bulk`** — Bulk action (`FREEZE` | `UNFREEZE` | `HIDE` | `UNHIDE` | `DELETE` | `RESTORE`) on `userIds` or `applyToAllInTab: true` with `tab`.

---

### Account Recovery

Endpoints powering the **Account Recovery** 5-stage pipeline (`REQUEST_RECEIVED` -> `AWAITING_ANSWERS` -> `ANSWERS_SUBMITTED` -> `UNDER_REVIEW` -> `APPROVED` | `REJECTED`), questionnaire template, settings, bulk review, and public user submission:

- **`GET /admin/account-recovery`** — Paginated recovery requests with `tab` (`ALL` | `AWAITING_ANSWERS` | `READY_TO_REVIEW` | `UNDER_REVIEW` | `APPROVED` | `REJECTED`), `sort` (`newest` | `oldest` | `highest_score` | `lowest_score`), `search`, plus `summary` (4 KPIs + 6 tab counts) and `settings`.
- **`GET /admin/account-recovery/summary`** — Standalone KPIs and stage tab counts.
- **`GET /admin/account-recovery/export`** — CSV export (`account-recovery-export.csv`).
- **`GET /admin/account-recovery/settings`** & **`PATCH /admin/account-recovery/settings`** — Read/update `answerDeadlineDays` (default `7`) and `minScoreToApprove` (default `60`).
- **`GET /admin/account-recovery/template`** & **`PUT /admin/account-recovery/template`** — Read/save the Recovery Questionnaire Template (auto-seeds the 7 default questions).
- **`POST /admin/account-recovery/initiate`** — Manually start recovery for a deleted, frozen, or hidden user (`{ "identifier": "@jonasb", "sendQuestionnaire": true }`).
- **`POST /admin/account-recovery/bulk-review`** — Bulk `APPROVE` or `REJECT` submitted requests (`ANSWERS_SUBMITTED` / `UNDER_REVIEW`).
- **`GET /admin/account-recovery/:id`** — Full detail panel (5-step progress, account info, recovery score & risk level, questionnaire responses, activity timeline, internal admin notes).
- **`POST /admin/account-recovery/:id/send-questionnaire`** — Send questionnaire link via email and move to `AWAITING_ANSWERS`.
- **`POST /admin/account-recovery/:id/remind`** — Send questionnaire reminder email.
- **`PATCH /admin/account-recovery/:id/review`** — Update `overallScore`, `riskLevel`, per-answer `PASS`/`NEUTRAL`/`FAIL` assessments, and `adminNotes`.
- **`POST /admin/account-recovery/:id/approve`** — Approve & restore/unfreeze user account (`{ "conditionsOfReinstatement": "..." }`), send welcome-back notification + inbox message.
- **`POST /admin/account-recovery/:id/reject`** — Reject or close request (`{ "reason": "..." }`).
- **`GET /account-recovery/questionnaire/:token`** (`@Public`) & **`POST /account-recovery/questionnaire/:token`** (`@Public`) — User-facing questionnaire fetch and answer submission.

---

### Content Moderation

Endpoints powering the **Content (Articles)** moderation screen, report flags, author warnings, auto-moderation rules, and content policy:

- **`GET /admin/content/articles`** — Paginated articles with `tab` (`ALL` | `LIVE` | `REPORTED` | `HIDDEN` | `DELETED`), `category` (slug or UUID), `sort` (`newest` | `oldest` | `most_views` | `author_asc` | `most_reported`), `search`, plus `summary` (5 KPI cards, tab counts, categories).
- **`GET /admin/content/articles/summary`** — Standalone 5 KPI cards, tab counts, and categories.
- **`GET /admin/content/articles/export`** — CSV export (`articles-export.csv`).
- **`POST /admin/content/articles/bulk`** — Bulk `HIDE`, `UNHIDE`, or `DELETE` on selected `articleIds`.
- **`GET /admin/content/articles/:id`** — Right-hand detail panel (live preview, metadata, engagement stats, top open report flags, author warning count).
- **`GET /admin/content/articles/:id/reports`** — All user reports for an article (**All Reports** modal).
- **`POST /admin/content/articles/:id/reports/dismiss`** — Dismiss all open reports on an article.
- **`POST /admin/content/articles/:id/hide`** — Hide article from public view (`{ "reason": "...", "internalNote": "..." }`), resolve open reports, notify author.
- **`POST /admin/content/articles/:id/unhide`** — Restore a hidden article to public view.
- **`POST /admin/content/articles/:id/delete`** — Remove article (`{ "reason": "..." }`), resolve open reports, notify author.
- **`POST /admin/content/articles/:id/warn-author`** — Issue official warning (`{ "reason": "...", "message": "..." }`); automatically flags the author account upon reaching 3 warnings.
- **`GET /admin/content/auto-moderation-rules`** & **`PUT /admin/content/auto-moderation-rules`** — Read/save the 6 auto-moderation toggles.
- **`GET /admin/content/policy`** & **`PUT /admin/content/policy`** — Read/save platform content policy rules.
- **`POST /articles/:id/report`** (`@Auth()`) — User-facing endpoint to report an article (auto-hides at 10 unique open reports when `autoHideOnTenReports` is enabled).

---

### External Sources & Smart Syncing

Endpoints powering both the **External Sources** and **Smart Syncing** screens (connected RSS/API/Atom/JSON sources, content types, connection testing, sync-all, incoming articles queue, sync logs, and global feed settings):

- **`GET /admin/external-sources`** — Overview payload: 4 KPI cards (`summary`), filtered `sources` (`search`, `status`: `ALL` | `ACTIVE` | `PAUSED` | `ERROR`, `contentType`: `ALL` | `ARTICLES_NEWS` | `JOBS` | `EVENTS` | `AIRDROPS` | `AMBASSADOR_PROGRAMS` | `BOUNTIES`, `sort`: `date_added` | `name_asc` | `most_synced` | `last_sync`, with `pendingCount`, `nextSyncAt`, `nextSyncInMinutes`, `hasApiKey`, `importRatePct`), and global `settings`.
- **`POST /admin/external-sources`** — Connect a new RSS/API/Atom/JSON source (`name`, `feedUrl`, `integrationMethod`, `apiKey?`, `contentTypes`, `syncFrequencyMinutes`, `categories`, `description?`, `autoImport`, `syncImmediately?`).
- **`POST /admin/external-sources/test-connection`** — **Test URL Connection** modal (`{ "feedUrl": "...", "apiKey": "..." }`); returns `{ valid, detectedFormat, itemCount, preview, error? }`.
- **`POST /admin/external-sources/sync-all`** — Trigger an immediate sync across all active enabled sources.
- **`GET /admin/external-sources/summary`** — Standalone 4 KPI cards (`activeSources`, `articlesSynced`, `lastGlobalSyncAt`, `syncErrors`).
- **`GET /admin/external-sources/:id`** — Source stats (**Articles** modal: `totalCount`, `importedCount`, `skippedCount`, `errorCount`, `importRatePct`).
- **`PATCH /admin/external-sources/:id`** & **`DELETE /admin/external-sources/:id`** — Configure or remove an external source.
- **`POST /admin/external-sources/:id/pause`** & **`POST /admin/external-sources/:id/resume`** — Pause (with optional `reason`) or resume a feed.
- **`POST /admin/external-sources/:id/sync`** — Trigger immediate RSS/Atom/JSON fetch, parse, deduplication, and import.
- **`POST /admin/external-sources/:id/test-retry`** — **Fix Errors** modal (optionally update `feedUrl` and retry sync immediately).
- **`GET /admin/external-sources/articles`** & **`GET /admin/external-sources/articles/export`** — Paginated incoming feed articles (`sourceId`, `status`, `sort`, `search`) and CSV export.
- **`POST /admin/external-sources/articles/auto-import-all`** — Auto-import all pending feed articles into platform news articles.
- **`POST /admin/external-sources/articles/:id/import`** & **`POST /admin/external-sources/articles/:id/skip`** — Import or skip an individual feed article.
- **`GET /admin/external-sources/sync-logs`** & **`GET /admin/external-sources/sync-logs/export`** — Paginated sync activity logs (`sourceId`, `status`, `hours`) and CSV export.
- **`GET /admin/external-sources/settings`** & **`PATCH /admin/external-sources/settings`** — Read/update global feed settings (`defaultSyncFrequencyMinutes`, `autoImportMode`, `contentReviewRequired`, `duplicateDetection`, `languageFilterEnglishOnly`, `autoTagging`, `syncFailureAlerts`, `articleRetentionDays`).

---

### Reported Content

Endpoints powering the multi-entity **Reported Content** queue across `ARTICLE`, `JOB`, `EVENT`, `AIRDROP`, `AMBASSADOR`, `BOUNTY`, `RESEARCH`, and `PROJECT`:

- **`GET /admin/reported-content`** — Grouped reported content queue with `targetType`, `severity` (`CRITICAL` | `HIGH` | `MEDIUM` | `LOW`), `reason`, `search`, `sort` (`newest` | `oldest` | `most_reported` | `highest_severity`), plus `summary` (6 KPI cards, content-type tab counts, severity pill counts).
- **`GET /admin/reported-content/summary`** — Standalone 6 KPI cards (`pendingReview`, `criticalPriority`, `resolved30d`, `avgResolution`, `actionRate`, `uniqueReportersThisWeek`), tab counts, and severity counts.
- **`GET /admin/reported-content/:targetType/:targetId`** — Right-hand detail panel (content preview, author prior reports count, `reportReasonsBreakdown` with counts/percentages, and `reporters` list).
- **`POST /admin/reported-content/:targetType/:targetId/remove`** — **Remove Reported Content** modal (`reason`, optional `internalNotes`, `alsoFreezeAuthor`).
- **`POST /admin/reported-content/:targetType/:targetId/hide`** — **Hide Content Temporarily** modal (`duration`: `UNTIL_REVIEWED` | `24H` | `72H` | `7D`, `reason`).
- **`POST /admin/reported-content/:targetType/:targetId/dismiss`** — Dismiss all open reports on the item.
- **`POST /admin/reported-content/:targetType/:targetId/warn-author`** — **Warn Author** modal (`reason`, `message`); auto-freezes author when reaching `autoFreezeAfterWarnings`.
- **`GET /admin/reported-content/reviewers`** & **`POST /admin/reported-content/assign-reviewer`** — **Assign Reviewer** modal (`adminId`, `scope`: `ALL_PENDING` | `CRITICAL_ONLY` | `SELECTED`, `targets?`, `notes?`).
- **`GET /admin/reported-content/rules`** & **`PUT /admin/reported-content/rules`** — **Moderation Rules** modal (`autoEscalateToCriticalReports`, `autoHideCriticalReports`, `autoFreezeAfterWarnings`, `alertAdminScamReportsIn1h`, `priorityReviewWindowHours`).
- **`POST /reports`** (`@Auth()`) — User-facing endpoint to report any supported content entity.

---

### Synced Content

Endpoints powering the **Synced Content** review queue across `ARTICLES_NEWS`, `JOBS`, `EVENTS`, `AIRDROPS`, `AMBASSADOR_PROGRAMS`, and `BOUNTIES`:

- **`GET /admin/synced-content`** — Paginated synced content queue (`contentType`, `state`: `ALL` | `PENDING` | `PREVIEWED` | `APPROVED` | `IGNORED` | `ERROR`, `sourceId`, `search`, `sort`: `newest` | `oldest` | `source_asc`), plus `summary` (6 content-type KPI cards, state pill counts, and sources list).
- **`GET /admin/synced-content/summary`** — Standalone KPIs, state counts, and sources.
- **`GET /admin/synced-content/proceed-queue`** — **Proceed All Pending Items** modal: breakdown by content type and sequential pre-filled queue.
- **`POST /admin/synced-content/ignore-all`** — Bulk ignore selected IDs or all pending items in the current filter (`ids?`, `contentType?`, `sourceId?`, `reason?`).
- **`GET /admin/synced-content/:id`** — Right-hand detail panel (content preview, `fieldMapping`, `details`, `isDuplicate`, `validationErrors`).
- **`POST /admin/synced-content/:id/preview`** — **Full Preview** modal (marks `PENDING` -> `PREVIEWED` and returns full preview + field mapping).
- **`POST /admin/synced-content/:id/proceed`** — **Proceed — Open Create Form** modal (saves optional `additionalNotes` and returns `targetFormRoute` + type-specific `prefillFields`).
- **`PATCH /admin/synced-content/:id/fields`** — Inline-edit synced fields (`title`, `summary`, `tags`, `externalUrl`, `mappedFields`) in the Pending Review Queue create form.
- **`POST /admin/synced-content/:id/publish`** — **Confirm & Publish** modal (applies edited fields, creates the live platform entity for any of the 6 content types, and marks the synced item Approved).
- **`POST /admin/synced-content/publish-all`** — **Publish All Pending Items** modal (publishes all pending items or selected `ids` in one action).
- **`GET /admin/synced-content/settings`** & **`PUT /admin/synced-content/settings`** — **Review Queue Settings** modal (`autoSortByPriority`, `showDuplicateWarnings`, `requireAttribution`, `confirmBeforePublishing`, `showExternalRedirectNotice`).
- **`GET /admin/synced-content/published`** — Published Smart Sync Content analytics & list (5 KPI cards, 14-day `viewsOverTime` chart, `publishedByType` donut distribution, `tabCounts`, and paginated items with `views`, `extClicks`, `ctrPct`, `isStale`, `hasExternalRedirect`).
- **`GET /admin/synced-content/published/:id`** — Published item detail drawer with 14-day `viewsLast14Days` bar chart and external redirect status.
- **`GET /admin/synced-content/published/export`** — CSV export (`published-synced-content.csv`).
- **`POST /admin/synced-content/published/refresh-stats`** — Refresh published analytics cache.
- **`POST /admin/synced-content/published/unpublish-all`** — **Unpublish All Published Content** modal.
- **`POST /admin/synced-content/:id/approve`** — Approve/publish item (links `publishedEntityId`/`publishedSlug` or auto-creates a published news article).
- **`POST /admin/synced-content/:id/unpublish`** — Unpublish an approved item and return it to `PENDING`.
- **`POST /admin/synced-content/:id/ignore`** — **Ignore** modal (archives item with optional `reason`).
- **`GET /admin/synced-content/:id/duplicates`** — **Check Dups** scan across the sync queue and live platform entities.
- **`DELETE /admin/synced-content/:id`** — Permanently delete item from the sync queue.

---

### Admin Management

Endpoints powering the **Admin Management** RBAC roster, 7-section permissions matrix, role templates, invites, and suspend/unsuspend modals:

- **`GET /admin/team`** — 4 KPI cards (`totalAdmins`, `activeNow`, `pendingInvites`, `suspended`), `roleTabCounts`, full RBAC `catalog`, and paginated list of admin accounts + pending invites (`search`, `status`: `ALL` | `ACTIVE` | `PENDING` | `SUSPENDED`, `roleTab`: `ALL` | `SUPER_ADMIN` | `CONTENT` | `MODERATION` | `SUPPORT` | `ANALYTICS` | `SYNC`).
- **`GET /admin/team/catalog`** — 7 permission sections (22 permissions) and 7 role templates (`SUPER_ADMIN`, `CONTENT_MANAGER`, `MODERATOR`, `SUPPORT_ADMIN`, `ANALYTICS_VIEWER`, `SYNC_MANAGER`, `CUSTOM`).
- **`GET /admin/team/:adminId`** — Right-hand detail panel with section-by-section granted counts and individual permission toggles.
- **`PUT /admin/team/:adminId/permissions`** — Save granular permissions (`{ "permissions": [...] }`). Protects Super Admins from restriction.
- **`PATCH /admin/team/:adminId/role`** — **Change Role** modal (`{ "roleTemplate": "MODERATOR", "replacePermissions": false }`).
- **`POST /admin/team/:adminId/suspend`** — **Suspend Admin** modal (`{ "reason": "Policy Violation", "internalNote": "..." }`); terminates all sessions immediately and notifies via email.
- **`POST /admin/team/:adminId/unsuspend`** — **Unsuspend** modal; reinstates access with last saved permissions.
- **`POST /admin/team/invite`** & **`DELETE /admin/team/invites/:inviteId`** — Invite a new admin or revoke a pending invite.

---

### Activity Audit

Endpoints powering the **Activity Audit** live stream, 6 KPI cards, event detail panel, SHA-256 signed exports, real-time alert rules, flagging, escalation, and formal compliance reviews:

- **`GET /admin/audit-log`** — Paginated Activity Audit feed (`search`, `adminId`, `range`: `today` | `7d` | `30d` | `all`, `category`: `ALL` | `USERS` | `CONTENT` | `PERMISSIONS` | `SECURITY` | `MESSAGING` | `SYSTEM`, `severity`: `ALL` | `CRITICAL` | `HIGH` | `NORMAL` | `INFO`, `flaggedOnly`), plus `summary` (6 KPI cards), `categoryCounts`, and `admins` dropdown options.
- **`GET /admin/audit-log/summary`** — Standalone 6 KPI cards (`actionsToday`, `changePctVsYesterday`, `criticalEvents`, `activeAdmins`, `allAdminsHealthy`, `contentActions`, `permissionChangesLast24h`, `avgResponseTimeFormatted`).
- **`GET /admin/audit-log/export`** — **Export Audit Log** modal (`format`: `CSV` | `JSON`, `range`, optional filters). Includes a tamper-evident **SHA-256** hash in the `X-Audit-Integrity-SHA256` header and embedded in the file.
- **`GET /admin/audit-log/alert-rules`** & **`PATCH /admin/audit-log/alert-rules`** — **Audit Alert Rules** modal (all real-time system & admin alert toggles with severity badges).
- **`GET /admin/audit-log/retention`** & **`PATCH /admin/audit-log/retention`** — **Log Retention Settings** modal (`retentionDays`: `30` | `60` | `90` | `365`, `eventsStored`, `storageFormatted`).
- **`GET /admin/audit-log/formal-reviews`** & **`POST /admin/audit-log/formal-review`** — **Flag Queue for Formal Review** modal (`scope`, `concernDescription`, `reviewerId`, `slaPriority`: `URGENT_4H` | `HIGH_24H` | `NORMAL_48H`); generates a compliance reference (`REV-XXXX`) and notifies the assigned reviewer.
- **`GET /admin/audit-log/admin/:actorId`** — **Admin Trail** view filtered to a specific admin's chronological actions.
- **`GET /admin/audit-log/:id`** — Right-hand Event Detail panel (`eventDetails`, `actionDescription`, `timeline`, `flagInfo`, `escalationInfo`, `isCriticalWarning`).
- **`GET /admin/audit-log/:id/export`** — Single-event signed JSON export (`evt-xxxx.json` with `X-Audit-Integrity-SHA256` header).
- **`POST /admin/audit-log/:id/flag`** — **Flag Event** modal (`reason`, `severity`: `LOW` | `MEDIUM` | `HIGH` | `CRITICAL`, `notes?`, `notify`: `NONE` | `ALL_SUPER_ADMINS` | admin UUID).
- **`POST /admin/audit-log/:id/escalate`** — **Escalate to Critical** modal (`justification`, `notifySuperAdmins`, `createIncidentTicket`, `freezeAffectedAdmin`, `initiateIpInvestigation`, `alertPlatformOwner`); permanently elevates severity to `CRITICAL` with a 1-hour SLA, optionally freezes the affected admin & revokes their sessions, and creates an incident ticket (`INC-XXXX`).

---

### Login History

Endpoints powering the **Login History** screen (5 KPI cards, per-admin filter pills, live session tracking, 5-point Security Risk Analysis, emergency revoke-all, IP blocklist, and 2FA reset):

- **`GET /admin/login-history`** — Paginated admin login sessions (`search`, `adminId`, `range`: `today` | `7d` | `30d` | `all`, `status`: `ALL` | `ACTIVE` | `ENDED` | `FAILED` | `SUSPICIOUS` | `FORCE_ENDED`, `sortBy`: `newest` | `oldest` | `highest_risk` | `longest_duration`), plus `summary` (5 KPI cards), `statusCounts`, and `adminPills`.
- **`GET /admin/login-history/summary`** — Standalone 5 KPI cards (`activeSessions`, `suspiciousAttempts`, `countriesCount`, `countryCodes`, `logins30d`, `loginsChangePctVsPriorMonth`, `avgSessionDurationFormatted`, `avgSessionDeltaMinutes`).
- **`GET /admin/login-history/export`** — Filtered CSV export with `X-Audit-Integrity-SHA256` integrity hash.
- **`POST /admin/login-history/revoke-all`** — **Revoke All Active Sessions** modal (`reason`, `confirmationText: "REVOKE ALL"`); deletes all active admin sessions and blacklists their tokens in Redis.
- **`GET /admin/login-history/blocked-ips`**, **`POST /admin/login-history/blocked-ips`**, & **`DELETE /admin/login-history/blocked-ips/:blockId`** — Manage platform IP blocklist (`EXACT_IP` | `SUBNET_24`, duration `24H` | `7D` | `30D` | `PERMANENT`).
- **`GET /admin/login-history/:id`** — Right-hand Session Detail panel (`sessionDetails`, 5-point `securityRiskAnalysis`, `sessionActivityTimeline`, `isIpBlocked`).
- **`GET /admin/login-history/:id/export`** — Single-session signed JSON export (`ses-xxxx.json` with `X-Audit-Integrity-SHA256`).
- **`POST /admin/login-history/:id/terminate`** — **Terminate Session** modal (`reason`, `internalNote?`); immediately deletes the session, blacklists its token, and notifies the admin.
- **`POST /admin/login-history/:id/flag`** — **Flag Session** modal (`reason`, `note?`).
- **`POST /admin/login-history/:id/block-ip`** — **Block IP Address** modal scoped to the session's IP.
- **`POST /admin/login-history/:id/reset-2fa`** & **`POST /admin/login-history/admins/:adminId/reset-2fa`** — **Reset 2FA** modal (`reason`, `requireGovIdReverification`); deactivates TOTP, revokes all sessions, and emails a new 2FA setup link.

---

### Admin Messages

Endpoints powering the **Messages** center (Inbox / Sent / Broadcast / Drafts / Archived folders, Role filter, live thread view + right-hand User Context panel, Compose Message, Platform Broadcasts, and Message Templates):

- **`GET /admin/messages`** — Paginated threads or sent messages (`folder`: `INBOX` | `SENT` | `ARCHIVED`, `role`: `ALL` | `PROJECT_OWNER` | `PUBLISHER` | `RESEARCHER` | `INDIVIDUAL`, `search`), plus sidebar `folders` badge counts.
- **`GET /admin/messages/folders`** — Live folder badge counts (`inboxUnread`, `inboxTotal`, `sent`, `broadcast`, `drafts`, `archived`).
- **`GET /admin/messages/threads/:conversationId`** — Full conversation messages (auto-marked read) + right-hand User Context (`platformStats`: articles, activity %, sessions, joined; `accountInfo`: email, handle, country, status, badge).
- **`POST /admin/messages/threads/:conversationId/reply`** — Send a reply in a thread.
- **`PATCH /admin/messages/threads/:conversationId/mute`**, **`PATCH /admin/messages/threads/:conversationId/archive`**, **`DELETE /admin/messages/threads/:conversationId`**, & **`POST /admin/messages/threads/:conversationId/warn`** — Thread Mute, Archive, Delete, and Send Warning actions.
- **`GET /admin/messages/recipients/search?q=...`** — Recipient autocomplete by name, `@handle`, or email.
- **`POST /admin/messages/compose`** — **Compose Message** to one or more `recipientIds` (`subject`, `priority`, `body`, `attachments?`, `draftId?`).
- **`GET /admin/messages/drafts`**, **`POST /admin/messages/drafts`**, **`PATCH /admin/messages/drafts/:id`**, & **`DELETE /admin/messages/drafts/:id`** — Manage direct and broadcast drafts.
- **`GET /admin/messages/broadcasts`** & **`POST /admin/messages/broadcasts`** — **Platform Broadcast** KPIs (`totalUsers`, `sentThisMonth`, `avgOpenRatePct`, `avgCtrPct`), `audienceCounts`, recent broadcast history, and send/schedule broadcast (`targetRoles`, `subject`, `body`, `deliveryChannel`).
- **`GET /admin/messages/templates`**, **`POST /admin/messages/templates`**, **`PATCH /admin/messages/templates/:id`**, & **`DELETE /admin/messages/templates/:id`** — **Message Templates** (auto-seeds the 8 default templates; supports `{name}`, `{role}`, `{date}` placeholders).

---

### User & Content Analytics

Endpoints powering the **User Analytics** and **Content Analytics** dashboards, KPI drilldown modals, and CSV exports (`range`: `7d` | `30d` | `90d` | `1y` | `all`, `from`/`to`, `segment`: `ALL` | `INDIVIDUAL` | `PROJECT_OWNER` | `PUBLISHER` | `RESEARCHER`, `region`):

- **`GET /admin/analytics/users`** — 4 KPI cards (`totalUsers`, `newSignups`, `activeUsersDau`, `monthlyChurnRate` with sparklines & drilldowns), `userGrowthOverTime` series, `usersByRole` donut, `signupConversionFunnel`, 30-day `retentionCohorts`, and `topUsers` by engagement (`sortBy`: `score` | `content` | `sessions` | `views`).
- **`GET /admin/analytics/users/export`** — CSV export (`user-analytics-export.csv`).
- **`GET /admin/analytics/content`** — 5 KPI cards (`totalContent`, `totalViews`, `avgReadTime`, `pendingReview`, `approvalRate` with sparklines & drilldowns), `contentVolumeByType` stacked bar series, `contentByType` donut, and `topPerformingContent` (`contentType`: `ALL` | `ARTICLES` | `JOBS` | `EVENTS` | `AIRDROPS` | `BOUNTIES`).
- **`GET /admin/analytics/content/export`** — CSV export (`content-analytics-export.csv`).
- **`GET /admin/analytics/engagement`** — 4 KPI cards (`avgSessionDuration`, `pagesPerSession`, `bounceRate`, `engagementRate`), 7×6 `activityHeatmap` (`heatmapMetric`: `sessions` | `content_views` | `signups`), 8 `featureAdoptionRates`, and `deviceAndPlatform` (`Desktop` vs `Mobile`).
- **`GET /admin/analytics/geographic`** & **`GET /admin/analytics/geographic/export`** — 4 KPI cards (`countriesReached`, `topCountry`, `westAfricaShare`, `fastestGrowingRegion`), `topCountries`, `regionalDistribution`, `topCities`, and CSV export.
- **`GET /admin/analytics/drilldown/:metric`** & **`GET /admin/analytics/drilldown/:metric/export`** — KPI drilldown modals & CSV export for `total_users`, `new_signups`, `active_users`, `churn_rate`, `total_content`, `total_views`, `pending_review`, `approval_rate`, `session_duration`, `bounce_rate`, and `engagement_rate`.

---

### Site Settings (Visual Page Builder)

Endpoints powering the **Site Settings** page builder (14 auto-seeded pages across Core, Content, and Auth & Legal groups, section canvas, right-hand Properties inspector, Page Settings modal, Version History with restore, and public page delivery):

- **`GET /admin/site-settings/pages`** — All pages grouped into `CORE_PAGES`, `CONTENT_PAGES`, and `AUTH_LEGAL` (optional `search`).
- **`POST /admin/site-settings/pages`** — **Create New Page** modal (`name`, `slug`, `group?`), created as `DRAFT`.
- **`GET /admin/site-settings/pages/:pageId`** — Full page definition and ordered `sections`.
- **`PATCH /admin/site-settings/pages/:pageId/settings`** — **Page Settings** modal (`pageTitle`, `metaDescription`, `slug`, `status`: `PUBLISHED` | `DRAFT`, `indexable`).
- **`PUT /admin/site-settings/pages/:pageId/sections`** — **Save Changes** (save full ordered `sections` array + optional `summary`).
- **`POST /admin/site-settings/pages/:pageId/sections`**, **`PATCH .../sections/:sectionId`**, & **`DELETE .../sections/:sectionId`** — Add, edit (Properties inspector: `visible`, `status`, `anchorId`, `topPadding`, `bottomPadding`, `showOnMobile`, `config`), or remove individual sections.
- **`POST /admin/site-settings/pages/:pageId/publish`** — **Publish Page** and snapshot a version.
- **`GET /admin/site-settings/pages/:pageId/versions`** & **`POST /admin/site-settings/pages/:pageId/versions/:versionId/restore`** — **Version History** modal & restore (auto-saves current state before restoring).
- **`DELETE /admin/site-settings/pages/:pageId`** — Delete custom page (root `/` Home page is protected).
- **`GET /site-pages?slug=/`** (`@Public`) — Fetch a published page and its live visible sections for the public frontend.

---

### Banners

Endpoints powering the **Banners** management dashboard (5 KPI cards, status tabs, Create/Edit modals, Pause/Resume/Publish/Duplicate/Delete, 14-day stats detail & CSV export, global display settings, and public banner delivery + tracking):

- **`GET /admin/banners`** & **`GET /admin/banners/summary`** — 5 KPI cards (`activeBanners`, `scheduled`, `impressions`, `totalClicks`, `avgCtrPct`), `statusCounts` (`ALL`, `LIVE`, `SCHEDULED`, `DRAFT`, `PAUSED`, `ENDED`), `settings`, and filtered/sorted banners (`search`, `status`, `type`, `placement`, `sortBy`: `newest` | `most_clicks` | `highest_ctr` | `priority`).
- **`GET /admin/banners/settings`** & **`PATCH /admin/banners/settings`** — Global banner settings (`maxSimultaneousBanners`, `allowUsersToDismiss`, `autoDismissAfterScroll`, `animateOnEntry`, `rememberDismissalsPerSession`, `showOnMobile`).
- **`POST /admin/banners`** — **Create New Banner** modal (`publishImmediately: false` for Draft, `true` for Live/Scheduled).
- **`GET /admin/banners/:id`** & **`GET /admin/banners/:id/export-stats`** — Banner stats modal (14-day `dailyImpressions`, `impressions`, `clicks`, `ctrPct`, `dismissals`, `changeHistory`) and CSV export.
- **`PATCH /admin/banners/:id`**, **`POST .../publish`**, **`POST .../pause`**, **`POST .../resume`**, **`POST .../duplicate`**, & **`DELETE /admin/banners/:id`** — Edit, publish, pause (with optional `reason`), resume, duplicate as draft, and permanently delete.
- **`GET /banners/active`** (`@Public`) & **`POST /banners/:id/track`** (`@Public`) — Deliver active live banners (filtered by `placement` & `role`, capped by `maxSimultaneousBanners`) and track `IMPRESSION`, `CLICK`, or `DISMISS` events.

---

### Social Icons & Ecosystem Partners

Endpoints powering the **Social Media Icons**, **Partner & Ecosystem Logos**, and **Live Preview Display Configuration**:

- **`GET /admin/social-partners`** — Combined payload (`socialLinks`, `partners` with `impressions`/`clicks`/`ctrPct`, and `settings`).
- **`GET /admin/social-partners/settings`** & **`PATCH /admin/social-partners/settings`** — 8 display toggles (`showSocialIconsInHeader`, `showSocialIconsInFooter`, `showFollowerCounts`, `partnerLogoStripOnHomepage`, `featuredPartnerSection`, `openLinksInNewTab`, `showPartnerClickCounts`, `animatePartnerStrip`) + `iconDisplayStyle` (`ROUNDED_SQUARES` | `CIRCLES` | `PLAIN_ICONS` | `ICON_PLUS_LABEL`).
- **`POST /admin/social-partners/socials`**, **`PATCH .../socials/:id`**, **`POST .../socials/:id/move`** (`UP` | `DOWN`), & **`DELETE .../socials/:id`** — Manage social platforms (auto-seeds the 6 default platforms).
- **`POST /admin/social-partners/partners`**, **`PATCH .../partners/:id`**, **`PATCH .../partners/:id/feature`**, & **`DELETE .../partners/:id`** — Manage ecosystem partners, tiers (`PLATINUM`, `GOLD`, `SILVER`, `BRONZE`), and featured status.
- **`GET /site-socials`** (`@Public`) & **`POST /site-socials/partners/:id/track`** (`@Public`) — Public delivery of visible social links, active partners, display settings, and `IMPRESSION`/`CLICK` tracking.

---

### Footer

Endpoints powering the **Footer** 7-section configurator and Live Preview (Branding & Description, Navigation Columns, Social Media Icons, Newsletter Sign-up, Appearance & Styling, Bottom Bar & Legal Links, SEO & Structured Data):

- **`GET /admin/footer`** — Returns all 7 Footer configuration sections plus synced `socialLinks` and `activeFooterSocialCount`.
- **`PATCH /admin/footer`** — Partial or full update of `branding`, `navigation`, `newsletter`, `appearance`, `bottomBar`, and `seo` sections.
- **`POST /admin/footer/reset`** — Reset Footer configuration to platform defaults.
- **`GET /site-footer`** (`@Public`) — Public delivery of the live Footer configuration (with auto-updated copyright year when enabled) and visible footer social icons.

---

### Admin Notification Center

Endpoints powering the **Notification Center** feed, right-hand detail panel, Security Team escalation, bulk actions, and 6-section **Notification Preferences**:

- **`GET /admin/notifications`** — Paginated notifications grouped by day (`tab`: `ALL` | `UNREAD` | `CRITICAL` | `SECURITY` | `USERS` | `CONTENT` | `SYSTEM` | `ARCHIVED`, `severity`, `search`, `sortBy`: `newest` | `oldest` | `critical_first`), plus live `tabCounts`.
- **`GET /admin/notifications/:id`** — Right-hand detail panel (`context`, `notifCode`, `categoryLabel`, `severity`, `relatedEvents`, `shareUrl`, `isCriticalWarning`).
- **`PATCH /admin/notifications/:id/read`**, **`PATCH .../archive`**, **`POST .../escalate`**, & **`DELETE /admin/notifications/:id`** — Mark read/unread, archive/unarchive, escalate to Security Team, and delete.
- **`POST /admin/notifications/mark-all-read`**, **`POST /admin/notifications/archive-all`**, & **`POST /admin/notifications/bulk-delete`** — Bulk actions (accept optional `ids` array or apply to all).
- **`GET /admin/notifications/preferences`** & **`PATCH /admin/notifications/preferences`** — 6-section preferences (`criticalAlerts`, `userActivity`, `contentNotifications`, `systemPerformance`, `quietHours`, `deliveryPreferences`).

---

### Admin Profile

Endpoints powering the **Admin Profile** screen (header + 5 KPI cards, Profile Info, Security, Permissions & API Keys, Notifications, Activity Log, and Dashboard Preferences):

- **`GET /admin/profile`** — Complete current admin profile (`header`, `kpis`: `adminActions`, `contentReviewed`, `broadcastsSent`, `uptimeOverseenPct`, `daysActive`, `personalInfo`, `contactAndIdentity`, `socials`, `security`, `permissions`, `apiKeys`, `preferences`).
- **`PATCH /admin/profile/personal`**, **`PATCH /admin/profile/contact`**, & **`PATCH /admin/profile/socials`** — Edit Personal Information, Contact Details (with email re-verification), and Social Links.
- **`POST /admin/profile/change-password`**, **`POST /admin/profile/send-password-reset`**, **`POST /admin/profile/backup-codes`**, **`GET /admin/profile/backup-codes/download`**, **`DELETE /admin/profile/sessions/:sessionId`**, & **`POST /admin/profile/sessions/revoke-others`** — Password change/reset link, 2FA backup recovery codes, and active session management.
- **`POST /admin/profile/api-keys`**, **`DELETE /admin/profile/api-keys/:keyId`**, **`POST /admin/profile/api-keys/revoke-all`**, & **`POST /admin/profile/freeze`** — API key management and Danger Zone actions.
- **`PATCH /admin/profile/preferences`** — Appearance & Dashboard Preferences (`dashboardTheme`, `fontSize`, `compactSidebar`, `reduceMotion`, `landingPage`, `dateTimeFormat`, `numberFormat`, `showLivePlatformStats`, `autoSaveFormChanges`, `confirmDestructiveActions`).

---

### List Verification Requests

**`GET /admin/verification-requests`** — 🔒 Requires Bearer Token + ADMIN role

Returns verification requests, optionally filtered by status, including the requesting user's profile.

**Query Parameters:**

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `status` | string | — | Filter by status: `PENDING`, `APPROVED`, `REJECTED` |

**Response `200`:**
```json
[
  {
    "id": "uuid",
    "userId": "uuid",
    "status": "PENDING",
    "note": "Requesting verification as a project owner",
    "rejectReason": null,
    "reviewedById": null,
    "reviewedAt": null,
    "conversationId": null,
    "createdAt": "2026-01-01T00:00:00.000Z",
    "user": {
      "id": "uuid",
      "email": "user@example.com",
      "profile": { "...": "..." }
    }
  }
]
```

**Error responses:**
- `401` — Unauthorized
- `403` — Insufficient role

---

### Review Verification Request

**`PATCH /admin/verification-requests/:id`** — 🔒 Requires Bearer Token + ADMIN role

Approves or rejects a user's verification request. Posts a message into the request's account-support conversation and notifies the requester.

**Path Parameters:**

| Param | Type | Description |
|-------|------|-------------|
| `id` | string | UUID of the verification request |

**Request Body:**
```json
{
  "decision": "APPROVED",
  "rejectReason": "Additional documentation required"
}
```

| Field | Type | Required | Description |
|-------|------|----------|--------------|
| `decision` | string | Yes | `APPROVED` or `REJECTED` |
| `rejectReason` | string | No | Reason shown to the requester when `decision` is `REJECTED` |

**Side effects:**
- `APPROVED` — sets `User.isVerified` to `true` for the requesting user.
- Both decisions update the request's `status`, `reviewedById`, and `reviewedAt`; on `REJECTED`, `rejectReason` is stored (or `null` if none given).
- Both decisions post a default message (e.g. `Your account has been verified.` / `Your verification request was declined. Reason: ...`) into the request's account-support conversation and notify the requester (notification type `PROFILE_VERIFICATION_UPDATES`).

**Response `200`:**
```json
{
  "requestId": "uuid",
  "status": "APPROVED",
  "conversationId": "uuid"
}
```

**Error responses:**
- `401` — Unauthorized
- `403` — Insufficient role
- `404` — Verification request not found