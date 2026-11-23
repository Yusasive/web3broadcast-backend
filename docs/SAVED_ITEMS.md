# Saved Items API

Base path: `/api/v1`  
Controller prefix: `/saved-items`  
Authentication: Bearer Token required on all endpoints

---

## Overview

Allows authenticated users to bookmark jobs, airdrops, research papers, startups, and contributors for later access. Each saved item record is unique per user per item — attempting to save the same item twice returns `409 Conflict`.

---

## Table of Contents

- [Save an Item](#save-an-item)
- [List Saved Items](#list-saved-items)
- [Check If Item Is Saved](#check-if-item-is-saved)
- [Remove Saved Item](#remove-saved-item)
- [Item Types Reference](#item-types-reference)

---

## Save an Item

**`POST /saved-items`** — 🔒 Bearer Token

Saves a job, airdrop, or research paper to the user's list.

**Request Body:**

```json
{
  "itemType": "AIRDROP",
  "itemId": "3fa85f64-5717-4562-b3fc-2c963f66afa6"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `itemType` | `SavedItemType` | Yes | One of: `JOB`, `AIRDROP`, `RESEARCH`, `STARTUP`, `CONTRIBUTOR` |
| `itemId` | string (UUID) | Yes | UUID of the item to save |

**Response `201`:**

```json
{
  "id": "si-uuid",
  "userId": "user-uuid",
  "itemType": "AIRDROP",
  "itemId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "createdAt": "2026-05-16T10:00:00.000Z"
}
```

**Error Responses:**

- `401` — Unauthorized
- `404` — Item not found (invalid `itemId` for the given `itemType`)
- `409` — Item already saved

---

## List Saved Items

**`GET /saved-items`** — 🔒 Bearer Token

Returns a paginated list of saved items. Each item is hydrated with the actual item data (title, company/type, slug, etc.).

**Query Parameters:**

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `itemType` | `SavedItemType` | — | Filter by `JOB`, `AIRDROP`, or `RESEARCH` |
| `page` | number | `1` | Page number |
| `limit` | number | `12` | Items per page |

**Response `200`:**

```json
{
  "data": [
    {
      "id": "si-uuid-1",
      "itemType": "AIRDROP",
      "savedAt": "2026-05-16T10:00:00.000Z",
      "item": {
        "id": "airdrop-uuid",
        "title": "LayerZero Season 2",
        "type": "AIRDROP",
        "slug": "layerzero-season-2",
        "blockchain": "Multi-chain",
        "endDate": "2026-08-01T00:00:00.000Z"
      }
    },
    {
      "id": "si-uuid-2",
      "itemType": "JOB",
      "savedAt": "2026-05-14T08:00:00.000Z",
      "item": {
        "id": "job-uuid",
        "title": "DeFi Developer",
        "company": "Nexus Labs",
        "slug": "defi-developer",
        "jobType": "FULL_TIME",
        "locationType": "REMOTE"
      }
    },
    {
      "id": "si-uuid-3",
      "itemType": "RESEARCH",
      "savedAt": "2026-05-13T14:00:00.000Z",
      "item": {
        "id": "paper-uuid",
        "title": "Zero-Knowledge Proofs in DeFi: A Comprehensive Survey",
        "abstract": "This paper examines the application of ZK-proofs...",
        "keywords": ["zero-knowledge", "defi", "privacy"]
      }
    }
  ],
  "meta": {
    "page": 1,
    "limit": 12,
    "total": 23,
    "totalPages": 2
  }
}
```

> **Note:** If the underlying item has been deleted (soft-deleted), `item` will be `null`. The frontend should handle this gracefully.

**Error Responses:**

- `401` — Unauthorized

---

## Check If Item Is Saved

**`GET /saved-items/check`** — 🔒 Bearer Token

Quickly checks whether a specific item is already in the user's saved list. Use this to drive the save/unsave toggle button state.

**Query Parameters:**

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `itemType` | `SavedItemType` | Yes | `JOB`, `AIRDROP`, or `RESEARCH` |
| `itemId` | string (UUID) | Yes | UUID of the item to check |

**Example Request:**

```
GET /api/v1/saved-items/check?itemType=AIRDROP&itemId=3fa85f64-5717-4562-b3fc-2c963f66afa6
```

**Response `200`:**

```json
{
  "isSaved": true,
  "savedItemId": "si-uuid"
}
```

Or if not saved:

```json
{
  "isSaved": false,
  "savedItemId": null
}
```

**Error Responses:**

- `401` — Unauthorized

---

## Remove Saved Item

**`DELETE /saved-items/:id`** — 🔒 Bearer Token

Removes an item from the user's saved list. The `:id` refers to the `SavedItem` record UUID (returned when saving), not the item's own ID. Use `/saved-items/check` to retrieve this ID from the item's ID.

**Path Parameters:**

| Param | Description |
|-------|-------------|
| `id` | UUID of the `SavedItem` record |

**Response `200`:**

```json
{ "message": "Item removed from saved" }
```

**Error Responses:**

- `401` — Unauthorized
- `404` — Saved item not found (or does not belong to the authenticated user)

---

## Item Types Reference

| `itemType` | Source Model | Hydrated Fields |
|------------|-------------|-----------------|
| `JOB` | `JobPost` | `id`, `title`, `company`, `slug`, `jobType`, `locationType` |
| `AIRDROP` | `Airdrop` | `id`, `title`, `type`, `slug`, `blockchain`, `endDate` |
| `RESEARCH` | `ResearchPaper` | `id`, `title`, `abstract`, `keywords` |
| `STARTUP` | `StartupListing` | `id`, `name`, `slug`, `category`, `stage`, `shortDescription` |
| `CONTRIBUTOR` | `ContributorProfile` | `id`, `displayName`, `jobTitle`, `coreCategory`, `experienceLevel` |
