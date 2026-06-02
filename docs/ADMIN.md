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
  - [Invite Researcher](#invite-researcher)
  - [List Archived Users](#list-archived-users)
  - [Get Archived User Activity](#get-archived-user-activity)
  - [List Feature Flags](#list-feature-flags)
  - [Toggle Feature Flag](#toggle-feature-flag)
  - [Moderate Content](#moderate-content)
  - [View Audit Log](#view-audit-log)
  - [View Contact Submissions](#view-contact-submissions)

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

Soft-deletes a user account. The email is **anonymized** to `deleted_{userId}@deleted.invalid` and the original email is stored in `originalEmail` to enforce the 72-hour re-registration cooldown. Records action in audit log.

**Response `200`:**
```json
{
  "message": "User account has been soft-deleted"
}
```

**Error responses:**
- `401` — Unauthorized
- `403` — Insufficient role
- `404` — User not found

---

### Invite Researcher

**`POST /admin/researchers/invite`** — 🔒 Requires Bearer Token + ADMIN role

Sends a researcher registration invitation to the specified email address. Generates a one-time token valid for **7 days**. Any previous unused invites for the same email are automatically invalidated. Records action in audit log.

**Request Body:**
```json
{
  "email": "researcher@university.edu"
}
```

**Response `200`:**
```json
{
  "message": "Researcher invitation sent to researcher@university.edu"
}
```

**Error responses:**
- `400` — An active account already exists with this email
- `401` — Unauthorized
- `403` — Insufficient role

---

### List Archived Users

**`GET /admin/archived-users`** — 🔒 Requires Bearer Token + ADMIN role

Returns a paginated list of archived user accounts. Accounts are archived when a previously deleted user re-registers with the same email after the 72-hour cooldown. Sensitive fields (`passwordHash`, `totpSecret`) are stripped.

**Query Parameters:**

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `page` | number | `1` | Page number |
| `limit` | number | `25` | Items per page |
| `search` | string | — | Search by original email |

**Response `200`:**
```json
{
  "data": [
    {
      "id": "uuid",
      "email": "deleted_uuid@deleted.invalid",
      "originalEmail": "user@example.com",
      "role": "INDIVIDUAL",
      "status": "ARCHIVED",
      "deletedAt": "2026-01-01T00:00:00.000Z",
      "profile": { "firstName": "John", "lastName": "Doe" }
    }
  ],
  "meta": { "page": 1, "limit": 25, "total": 3, "totalPages": 1 }
}
```

**Error responses:**
- `401` — Unauthorized
- `403` — Insufficient role

---

### Get Archived User Activity

**`GET /admin/archived-users/:userId/activity`** — 🔒 Requires Bearer Token + ADMIN role

Returns the complete activity history of a specific archived user — all content they created and all actions they performed on the platform. Sensitive fields are stripped.

**Response `200`:** Full user object including:
- `profile` — Profile details
- `articles` — Articles authored (up to 50)
- `jobPosts` — Job posts created (up to 50)
- `jobApplications` — Job applications submitted (up to 50)
- `airdrops` — Airdrops created (up to 50)
- `airdropParticipations` — Airdrops participated in (up to 50)
- `ambassadorPrograms` — Ambassador programs created (up to 50)
- `ambassadorApplications` — Ambassador applications submitted (up to 50)
- `projects` — Projects created (up to 50)
- `walletConnections` — Connected wallets
- `publisherActivities` — Publisher activity feed (up to 100)
- `auditLogs` — Audit trail for this user (up to 100)

**Error responses:**
- `401` — Unauthorized
- `403` — Insufficient role
- `404` — Archived user not found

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

### View Audit Log

**`GET /admin/audit-log`** — 🔒 Requires Bearer Token + ADMIN role

Returns a paginated, chronologically ordered list of all admin and system actions recorded on the platform.

**Query Parameters:**

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `page` | number | `1` | Page number |
| `limit` | number | `25` | Items per page |

**Response `200`:**
```json
{
  "data": [
    {
      "id": "uuid",
      "actorId": "uuid",
      "action": "user.delete",
      "targetType": "user",
      "targetId": "uuid",
      "details": {},
      "ipAddress": "1.2.3.4",
      "createdAt": "2026-01-01T00:00:00.000Z",
      "actor": { "id": "uuid", "email": "admin@web3broadcast.com" }
    }
  ],
  "meta": { "page": 1, "limit": 25, "total": 412, "totalPages": 17 }
}
```

**Error responses:**
- `401` — Unauthorized
- `403` — Insufficient role

---

### View Contact Submissions

**`GET /admin/contact-submissions`** — 🔒 Requires Bearer Token + ADMIN role

Returns a paginated list of all contact form submissions.

**Query Parameters:**

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `page` | number | `1` | Page number |
| `limit` | number | `25` | Items per page |

**Response `200`:**
```json
{
  "data": [
    {
      "id": "uuid",
      "name": "John Doe",
      "email": "john@example.com",
      "subject": "Partnership inquiry",
      "message": "Hi, I'd like to discuss...",
      "ipAddress": "1.2.3.4",
      "createdAt": "2026-01-01T00:00:00.000Z"
    }
  ],
  "meta": { "page": 1, "limit": 25, "total": 58, "totalPages": 3 }
}
```

**Error responses:**
- `401` — Unauthorized
- `403` — Insufficient role