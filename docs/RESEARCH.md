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

Retrieves a researcher's public profile. Respects visibility settings — fields the researcher has hidden are omitted from the response.

**Path Parameters:**

| Param | Type | Description |
|-------|------|-------------|
| `id` | string (UUID) | Researcher user UUID |

**Response `200`:** Researcher profile object. Visible fields may include:

| Field | Description |
|-------|-------------|
| `id` | Researcher profile UUID |
| `fullName` | Full name set at registration |
| `affiliation` | Academic or research institution (set at registration) |
| `orcid` | ORCID identifier, if provided at registration |
| `profilePictureKey` | S3 key for profile picture |
| `biography` | Professional biography |
| `phone` | Phone number (visibility-controlled) |
| `telegram` | Telegram handle (visibility-controlled) |
| `socialLinks` | Social media links (visibility-controlled) |
| `education` | Educational background JSON (visibility-controlled) |
| `awards` | Awards and recognition (visibility-controlled) |
| `workExperience` | Work experience (visibility-controlled) |
| `papers` | List of published research papers |

**Error responses:**
- `404` — Researcher not found

---

### Update Researcher Profile

**`PATCH /research/researchers/:id/profile`** — 🔒 Requires Bearer Token (own profile only)

Updates researcher profile data and field visibility settings. `affiliation` and `orcid` are set at registration and cannot be changed via this endpoint.

**Path Parameters:**

| Param | Type | Description |
|-------|------|-------------|
| `id` | string (UUID) | Researcher user UUID |

**Request Body** (all fields optional):
```json
{
  "fullName": "Dr. Jane Smith",
  "biography": "Researcher specializing in blockchain economics...",
  "phone": "+1234567890",
  "telegram": "@janesmith",
  "socialLinks": { "twitter": "https://twitter.com/janesmith" },
  "education": "[{\"degree\": \"PhD\", \"institution\": \"MIT\", \"year\": 2020}]",
  "awards": "Best Paper Award, IEEE 2024",
  "workExperience": "Research Scientist at Protocol Labs (2021–present)",
  "visibility": {
    "biography": true,
    "phone": false,
    "telegram": true,
    "socialLinks": true,
    "education": true,
    "awards": true,
    "workExperience": true
  }
}
```

**Error responses:**
- `400` — Validation error
- `401` — Unauthorized
- `403` — Can only update own profile
- `404` — Researcher not found