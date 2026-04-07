# Projects Directory API Documentation

Base path: `/api/v1`

The Projects module is a directory of Web3 protocols, dApps, and infrastructure projects. Project Owners can create and manage their project profiles, post updates, and appear in the public directory.

---

## Table of Contents

- [Endpoints](#endpoints)
  - [Create Project](#create-project)
  - [List Projects](#list-projects)
  - [Get Project](#get-project)
  - [Update Project](#update-project)
  - [Delete Project](#delete-project)
  - [Post Project Update](#post-project-update)
  - [List Project Updates](#list-project-updates)

---

## Endpoints

### Create Project

**`POST /projects`** — 🔒 Requires Bearer Token (PROJECT_OWNER or ADMIN)

Creates a new project profile in the directory.

**Request Body:**
```json
{
  "name": "Web3Broadcast Protocol",
  "tagline": "The ultimate Web3 communication layer.",
  "description": "Web3Broadcast is a decentralized communication protocol that enables real-time data broadcasting across blockchain networks...",
  "logoKey": "projects/logo-w3b.png",
  "coverImageKey": "projects/cover-w3b.jpg",
  "launchDate": "2024-03-20",
  "totalRaised": "$5M",
  "investors": "Example VC, Global Crypto Fund",
  "contactAddress": "0xAbCdEf1234567890...",
  "website": "https://web3broadcast.com",
  "twitter": "https://x.com/web3broadcast",
  "github": "https://github.com/web3broadcast",
  "discord": "https://discord.gg/web3broadcast",
  "telegram": "https://t.me/web3broadcast",
  "announcementLink": "https://medium.com/@web3broadcast/launch",
  "blockchain": ["Ethereum", "Polygon"],
  "category": "Infrastructure",
  "tags": ["defi", "protocol", "layer2"],
  "status": "PUBLISHED"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `name` | string | Yes | Project name. Max 200 characters |
| `tagline` | string | No | Short catchphrase for cards |
| `description` | string | Yes | Full project description (rich text) |
| `logoKey` | string | No | S3 key for the project logo |
| `coverImageKey` | string | No | S3 key for the project cover image |
| `launchDate` | string/date | No | Official launch date |
| `totalRaised` | string | No | Funding amount (display string, e.g. `"$5M"`) |
| `investors` | string | No | Investor names (comma-separated or descriptive) |
| `contactAddress` | string | No | Primary wallet or smart contract address |
| `website` | string | No | Project website URL |
| `twitter` | string | No | Twitter/X profile URL |
| `github` | string | No | GitHub organization URL |
| `discord` | string | No | Discord invite URL |
| `telegram` | string | No | Telegram channel/group URL |
| `announcementLink` | string | No | Link to the genesis announcement |
| `blockchain` | string[] | No | Target blockchain networks |
| `category` | string | No | Project category (e.g. `Infrastructure`, `DeFi`, `NFT`) |
| `tags` | string[] | No | Array of tags |
| `status` | `PostStatus` | No | `DRAFT`, `PUBLISHED`, or `SCHEDULED`. Defaults to `DRAFT` |

**Response `201`:** The created project object.

**Error responses:**
- `400` — Validation error
- `401` — Unauthorized
- `403` — PROJECT_OWNER or ADMIN role required

---

### List Projects

**`GET /projects`** — Public

Returns a paginated list of projects in the directory.

**Query Parameters:**

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `page` | number | `1` | Page number |
| `limit` | number | `12` | Items per page |
| `category` | string | — | Filter by category |
| `blockchain` | string | — | Filter by blockchain network |
| `search` | string | — | Full-text search in name and description |
| `isVerified` | boolean | — | Filter to verified projects only |
| `isFeatured` | boolean | — | Filter to featured projects only |
| `sort` | string | `createdAt` | Sort field |
| `order` | string | `desc` | Sort direction |

**Response `200`:**
```json
{
  "data": [
    {
      "id": "uuid",
      "name": "Web3Broadcast Protocol",
      "tagline": "The ultimate Web3 communication layer.",
      "logoKey": "projects/logo-w3b.png",
      "category": "Infrastructure",
      "blockchain": ["Ethereum", "Polygon"],
      "isVerified": true,
      "isFeatured": false,
      "createdAt": "2026-01-01T00:00:00.000Z"
    }
  ],
  "meta": { "page": 1, "limit": 12, "total": 200, "totalPages": 17 }
}
```

---

### Get Project

**`GET /projects/:id`** — Public

Returns the full profile of a single project, including social links, team info, and the most recent update.

**Response `200`:** Full project object.

**Error responses:**
- `404` — Project not found

---

### Update Project

**`PATCH /projects/:id`** — 🔒 Requires Bearer Token (Owner or ADMIN)

Partially updates a project profile. Only the project owner or an Admin can edit.

**Admin-only fields** (accepted only when role is `ADMIN`):
```json
{
  "isVerified": true,
  "isFeatured": true
}
```

**Error responses:**
- `400` — Validation error
- `401` — Unauthorized
- `403` — Not the project owner
- `404` — Project not found

---

### Delete Project

**`DELETE /projects/:id`** — 🔒 Requires Bearer Token (Owner or ADMIN)

Soft-deletes a project. The listing will no longer appear in public results.

**Response `200`:**
```json
{ "message": "Project deleted successfully" }
```

**Error responses:**
- `401` — Unauthorized
- `403` — Insufficient permissions
- `404` — Project not found

---

### Post Project Update

**`POST /projects/:id/updates`** — 🔒 Requires Bearer Token (Owner or ADMIN)

Adds a new update or announcement to the project's public timeline.

**Request Body:**
```json
{
  "title": "v2.0 Mainnet Launch",
  "body": "We are thrilled to announce the launch of Web3Broadcast v2.0 on Ethereum mainnet...",
  "type": "ANNOUNCEMENT",
  "imageKey": "projects/updates/v2-launch.jpg"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `title` | string | Yes | Update title |
| `body` | string | Yes | Update body (rich text) |
| `type` | string | No | Update type (e.g. `ANNOUNCEMENT`, `MILESTONE`, `PARTNERSHIP`) |
| `imageKey` | string | No | S3 key for an accompanying image |

**Response `201`:** The created update object.

**Error responses:**
- `400` — Validation error
- `401` — Unauthorized
- `403` — Not the project owner
- `404` — Project not found

---

### List Project Updates

**`GET /projects/:id/updates`** — Public

Returns a paginated, chronological list of updates for a project.

**Query Parameters:**

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `page` | number | `1` | Page number |
| `limit` | number | `10` | Items per page |

**Response `200`:**
```json
{
  "data": [
    {
      "id": "uuid",
      "title": "v2.0 Mainnet Launch",
      "body": "We are thrilled to announce...",
      "type": "ANNOUNCEMENT",
      "createdAt": "2026-03-20T12:00:00.000Z"
    }
  ],
  "meta": { "page": 1, "limit": 10, "total": 8, "totalPages": 1 }
}
```

**Error responses:**
- `404` — Project not found
