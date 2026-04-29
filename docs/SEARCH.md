# Global Search API Documentation

Base path: `/api/v1`

The Search module provides unified search across all content types in the platform.

---

## Table of Contents

- [Endpoints](#endpoints)
  - [Global Search](#global-search)

---

## Endpoints

### Global Search

**`GET /search`** — Public

Performs global search across all content types. Returns unified results with relevance scoring.

**Query Parameters:**

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `q` | string | — | **Required.** Search query string |
| `types` | string | — | Comma-separated content types: `articles,jobs,airdrops,ambassador,projects,research` |
| `page` | number | `1` | Page number |
| `limit` | number | `10` | Items per page (max 50) |

**Example Request:**
```
GET /api/v1/search?q=ethereum+defi&types=articles,jobs&page=1&limit=10
```

**Response `200`:**
```json
{
  "data": [
    {
      "type": "article",
      "id": "uuid",
      "title": "DeFi on Ethereum Explained",
      "summary": "A comprehensive guide to decentralized finance...",
      "score": 0.95
    },
    {
      "type": "job",
      "id": "uuid",
      "title": "Senior Solidity Developer",
      "company": "DeFi Labs",
      "score": 0.82
    }
  ],
  "total": 42
}
```

**Response Fields:**

| Field | Type | Description |
|-------|------|-------------|
| `data` | array | Array of search result objects |
| `data[].type` | string | Content type (`article`, `job`, etc.) |
| `data[].id` | string | Content UUID |
| `data[].title` | string | Content title |
| `data[].summary` | string | Brief description or excerpt |
| `data[].score` | number | Relevance score (0-1) |
| `total` | number | Total matching results across all pages |

**Error responses:**
- `400` — Missing required `q` parameter