# Banners/Advertisements API Documentation

Base path: `/api/v1`

The Banners module manages advertisements and promotional content displayed across the platform, with support for targeted placement, scheduling, and analytics tracking.

---

## Table of Contents

- [Endpoints](#endpoints)
  - [Get Active Banner](#get-active-banner)
  - [Create Banner](#create-banner)
  - [List All Banners](#list-all-banners)
  - [Update Banner](#update-banner)
  - [Delete Banner](#delete-banner)
  - [Track Impression](#track-impression)
  - [Track Click](#track-click)

---

## Endpoints

### Get Active Banner

**`GET /banners`** — Public

Get active banner for a page/position slot. Query params: `page` (page slug, e.g. "home"), `position` (e.g. "top", "sidebar"). Returns null if no active banner matches.

**Query Parameters:**

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `page` | string | Yes | Page slug (e.g. "home", "articles") |
| `position` | string | Yes | Position slot (e.g. "top", "sidebar", "footer") |

**Response `200`:**
```json
{
  "id": "uuid",
  "content": "Check out our new feature!",
  "imageKey": "banners/feature-banner.jpg",
  "linkUrl": "https://example.com/feature",
  "altText": "New Feature Banner",
  "impressions": 1234,
  "clicks": 56
}
```
or `null` if no active banner.

**Error responses:**
- `400` — Missing page or position

---

### Create Banner

**`POST /banners`** — 🔒 Requires Bearer Token + ADMIN role

Create a banner. Body includes content, targeting options (page, position), date range (startDate, endDate), imageKey, linkUrl, altText.

**Request Body:**
```json
{
  "content": "Promotional text",
  "page": "home",
  "position": "top",
  "startDate": "2026-01-01T00:00:00.000Z",
  "endDate": "2026-12-31T23:59:59.000Z",
  "imageKey": "banners/promo.jpg",
  "linkUrl": "https://example.com/promo",
  "altText": "Promotion Banner"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `content` | string | No | Text content for the banner |
| `page` | string | Yes | Target page slug |
| `position` | string | Yes | Target position slot |
| `startDate` | datetime | Yes | Start date for banner display |
| `endDate` | datetime | Yes | End date for banner display |
| `imageKey` | string | No | S3 storage key for banner image |
| `linkUrl` | string | No | URL to link to on click |
| `altText` | string | No | Alt text for accessibility |

**Response `201`:**
```json
{
  "id": "uuid",
  "content": "Promotional text",
  "page": "home",
  "position": "top",
  "startDate": "2026-01-01T00:00:00.000Z",
  "endDate": "2026-12-31T23:59:59.000Z",
  "imageKey": "banners/promo.jpg",
  "linkUrl": "https://example.com/promo",
  "altText": "Promotion Banner",
  "impressions": 0,
  "clicks": 0,
  "createdAt": "2026-01-01T00:00:00.000Z"
}
```

**Error responses:**
- `400` — Validation error
- `401` — Unauthorized
- `403` — Insufficient role

---

### List All Banners

**`GET /banners/all`** — 🔒 Requires Bearer Token + ADMIN role

List all banners (active and inactive).

**Query Parameters:**

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `page` | number | `1` | Page number |
| `limit` | number | `20` | Items per page |

**Response `200`:**
```json
{
  "data": [
    {
      "id": "uuid",
      "content": "Banner content",
      "page": "home",
      "position": "top",
      "startDate": "2026-01-01T00:00:00.000Z",
      "endDate": "2026-12-31T23:59:59.000Z",
      "imageKey": "banners/banner.jpg",
      "linkUrl": "https://example.com",
      "altText": "Banner Alt",
      "impressions": 123,
      "clicks": 45,
      "isActive": true
    }
  ],
  "meta": { "page": 1, "limit": 20, "total": 50, "totalPages": 3 }
}
```

**Error responses:**
- `401` — Unauthorized
- `403` — Insufficient role

---

### Update Banner

**`PATCH /banners/:id`** — 🔒 Requires Bearer Token + ADMIN role

Update banner.

**Request Body** (all fields optional):
```json
{
  "content": "Updated content",
  "endDate": "2026-06-30T23:59:59.000Z"
}
```

**Response `200`:** Updated banner object.

**Error responses:**
- `400` — Validation error
- `401` — Unauthorized
- `403` — Insufficient role
- `404` — Banner not found

---

### Delete Banner

**`DELETE /banners/:id`** — 🔒 Requires Bearer Token + ADMIN role

Delete banner permanently.

**Response `200`:**
```json
{ "message": "Banner deleted successfully" }
```

**Error responses:**
- `401` — Unauthorized
- `403` — Insufficient role
- `404` — Banner not found

---

### Track Impression

**`POST /banners/:id/impression`** — Public

Track a view impression. Body: `{ sessionId?: string }`. Debounced per IP. Returns updated impression count.

**Request Body:**
```json
{
  "sessionId": "session-123"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `sessionId` | string | No | Optional session identifier |

**Response `200`:**
```json
{ "impressions": 1235 }
```

**Error responses:**
- `404` — Banner not found

---

### Track Click

**`POST /banners/:id/click`** — Public

Track a click event. No body needed. Returns updated click count.

**Response `200`:**
```json
{ "clicks": 57 }
```

**Error responses:**
- `404` — Banner not found