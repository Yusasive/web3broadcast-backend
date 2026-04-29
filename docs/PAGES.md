# CMS Static Pages API Documentation

Base path: `/api/v1`

The Pages module provides a content management system for static pages like About, Privacy Policy, Terms of Service, and other site-wide content that doesn't change frequently.

---

## Table of Contents

- [Endpoints](#endpoints)
  - [Get Page](#get-page)
  - [Update Page](#update-page)
  - [Get Page Versions](#get-page-versions)

---

## Endpoints

### Get Page

**`GET /pages/:slug`** — Public

Retrieves a static page by its slug (e.g. `about`, `privacy-policy`, `terms`). Returns the latest published version content.

**Path Parameters:**

| Param | Type | Description |
|-------|------|-------------|
| `slug` | string | Page slug identifier |

**Response `200`:**
```json
{
  "id": "uuid",
  "slug": "about",
  "title": "About Us",
  "content": "<h1>About Web3Broadcast</h1><p>...</p>",
  "updatedAt": "2026-01-01T00:00:00.000Z",
  "updatedBy": { "profile": { "firstName": "Admin" } }
}
```

**Error responses:**
- `404` — Page not found

---

### Update Page

**`PATCH /pages/:slug`** — 🔒 Requires Bearer Token (ADMIN only)

Updates a static page content. Each update creates a version history entry for audit purposes.

**Path Parameters:**

| Param | Type | Description |
|-------|------|-------------|
| `slug` | string | Page slug identifier |

**Request Body:**
```json
{
  "content": "<h1>About Web3Broadcast</h1><p>Updated content...</p>"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `content` | string | Yes | HTML content for the page |

**Response `200`:** Updated page object (same as GET response).

**Error responses:**
- `400` — Validation error (empty content)
- `401` — Unauthorized
- `403` — Admin role required
- `404` — Page not found

---

### Get Page Versions

**`GET /pages/:slug/versions`** — 🔒 Requires Bearer Token (ADMIN only)

Retrieves the version history of a page, showing all saved versions with author and timestamp, ordered newest first.

**Path Parameters:**

| Param | Type | Description |
|-------|------|-------------|
| `slug` | string | Page slug identifier |

**Response `200`:**
```json
[
  {
    "id": "uuid",
    "content": "<h1>About Web3Broadcast</h1>...",
    "createdAt": "2026-02-01T00:00:00.000Z",
    "createdBy": { "profile": { "firstName": "Admin" } }
  }
]
```

**Error responses:**
- `401` — Unauthorized
- `403` — Admin role required
- `404` — Page not found