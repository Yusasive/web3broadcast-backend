# Research Papers API Documentation

Base path: `/api/v1`

The Research module manages academic and technical research papers, including metadata, file storage, and researcher profiles.

---

## Table of Contents

- [Endpoints](#endpoints)
  - [Create Paper](#create-paper)
  - [List Papers](#list-papers)
  - [Get Paper](#get-paper)
  - [Update Paper](#update-paper)
  - [Delete Paper](#delete-paper)
  - [Get Researcher Profile](#get-researcher-profile)
  - [Update Researcher Profile](#update-researcher-profile)

---

## Endpoints

### Create Paper

**`POST /research/papers`** — 🔒 Requires Bearer Token (RESEARCHER or ADMIN)

Creates a new research paper with metadata and file reference.

**Request Body:**
```json
{
  "title": "Decentralized Finance: A Comprehensive Analysis",
  "abstract": "This paper examines the current state of DeFi protocols...",
  "authors": ["uuid1", "uuid2"],
  "fileKey": "research/defi-analysis-2026.pdf",
  "tags": ["defi", "blockchain", "economics"],
  "topics": ["DeFi", "Cryptoeconomics"]
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `title` | string | Yes | Paper title |
| `abstract` | string | Yes | Paper abstract/summary |
| `authors` | string[] | Yes | Array of author user UUIDs |
| `fileKey` | string | Yes | S3 storage key for the paper file |
| `tags` | string[] | No | Array of tag strings |
| `topics` | string[] | No | Array of topic strings |

**Response `201`:** Created paper object with metadata.

**Error responses:**
- `400` — Validation error
- `401` — Unauthorized
- `403` — Insufficient role

---

### List Papers

**`GET /research/papers`** — Public

Returns a paginated list of published research papers.

**Query Parameters:**

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `page` | number | `1` | Page number |
| `limit` | number | `10` | Items per page |
| `search` | string | — | Full-text search in title and abstract |
| `authorId` | string | — | Filter by author UUID |
| `topic` | string | — | Filter by topic |

**Response `200`:**
```json
{
  "data": [ ... ],
  "meta": { "page": 1, "limit": 10, "total": 50, "totalPages": 5 }
}
```

---

### Get Paper

**`GET /research/papers/:id`** — Public

Retrieves full paper metadata including abstract, authors, and a signed download URL for the paper file.

**Path Parameters:**

| Param | Type | Description |
|-------|------|-------------|
| `id` | string (UUID) | Paper UUID |

**Response `200`:** Full paper object with signed download URL.

**Error responses:**
- `404` — Paper not found

---

### Update Paper

**`PATCH /research/papers/:id`** — 🔒 Requires Bearer Token (Author or ADMIN)

Updates paper metadata. Only the paper's authors or admins can edit it.

**Path Parameters:**

| Param | Type | Description |
|-------|------|-------------|
| `id` | string (UUID) | Paper UUID |

**Request Body** (all fields optional):
```json
{
  "title": "Updated Title",
  "abstract": "Updated abstract...",
  "tags": ["updated", "tags"],
  "topics": ["Updated Topic"]
}
```

**Error responses:**
- `400` — Validation error
- `401` — Unauthorized
- `403` — Not an author or admin
- `404` — Paper not found

---

### Delete Paper

**`DELETE /research/papers/:id`** — 🔒 Requires Bearer Token (Author or ADMIN)

Soft-deletes a research paper. The paper will no longer appear in public listings.

**Path Parameters:**

| Param | Type | Description |
|-------|------|-------------|
| `id` | string (UUID) | Paper UUID |

**Response `200`:**
```json
{ "message": "Paper deleted successfully" }
```

**Error responses:**
- `401` — Unauthorized
- `403` — Not an author or admin
- `404` — Paper not found

---

### Get Researcher Profile

**`GET /research/researchers/:id`** — Public

Retrieves a researcher's public profile. Respects visibility settings — hidden fields are omitted.

**Path Parameters:**

| Param | Type | Description |
|-------|------|-------------|
| `id` | string (UUID) | Researcher user UUID |

**Response `200`:** Researcher profile object with visible fields only.

**Error responses:**
- `404` — Researcher not found

---

### Update Researcher Profile

**`PATCH /research/researchers/:id/profile`** — 🔒 Requires Bearer Token (own profile only)

Updates researcher profile data and visibility settings.

**Path Parameters:**

| Param | Type | Description |
|-------|------|-------------|
| `id` | string (UUID) | Researcher user UUID |

**Request Body:**
```json
{
  "bio": "Researcher specializing in blockchain economics...",
  "institution": "MIT",
  "emailVisible": true,
  "institutionVisible": true,
  "bioVisible": true
}
```

**Error responses:**
- `400` — Validation error
- `401` — Unauthorized
- `403` — Can only update own profile
- `404` — Researcher not found