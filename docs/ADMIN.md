# Admin Panel API Documentation

Base path: `/api/v1`

The Admin module provides administrative controls for managing users, content moderation, feature flags, and platform analytics.

---

## Table of Contents

- [Endpoints](#endpoints)
  - [Dashboard Analytics](#dashboard-analytics)
  - [List Users](#list-users)
  - [Update User Status](#update-user-status)
  - [Delete User](#delete-user)
  - [List Feature Flags](#list-feature-flags)
  - [Toggle Feature Flag](#toggle-feature-flag)
  - [Moderate Content](#moderate-content)
  - [Review Article](#review-article)
  - [List Verification Requests](#list-verification-requests)
  - [Review Verification Request](#review-verification-request)

---

## Endpoints

### Dashboard Analytics

**`GET /admin/dashboard`** — 🔒 Requires Bearer Token + ADMIN role

Returns aggregated platform analytics: total users by role, total posts by type, active airdrops count, recent signups, recent content, and recent audit log entries.

**Response `200`:**
```json
{
  "users": { "total": 1200, "individual": 900, "publisher": 150, "projectOwner": 100, "researcher": 40, "admin": 10 },
  "content": { "articles": 340, "jobs": 75, "airdrops": 43, "ambassadorPrograms": 28, "projects": 56, "research": 19 },
  "recentSignups": [...],
  "recentContent": [...],
  "recentAuditLog": [...]
}
```

**Error responses:**
- `401` — Unauthorized
- `403` — Insufficient role

---

### List Users

**`GET /admin/users`** — 🔒 Requires Bearer Token + ADMIN role

Paginated list of all users.

**Query Parameters:**

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `page` | number | `1` | Page number |
| `limit` | number | `20` | Items per page |
| `search` | string | — | Search by name/email |
| `role` | string | — | Filter by role |
| `status` | string | — | Filter by status |

**Response `200`:**
```json
{
  "data": [
    {
      "id": "uuid",
      "email": "user@example.com",
      "name": "John Doe",
      "role": "USER",
      "status": "ACTIVE",
      "createdAt": "2026-01-01T00:00:00.000Z"
    }
  ],
  "total": 1200,
  "page": 1,
  "limit": 20
}
```

**Error responses:**
- `401` — Unauthorized
- `403` — Insufficient role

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