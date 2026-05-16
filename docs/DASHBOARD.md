# Individual Dashboard API

Base path: `/api/v1`  
Controller prefix: `/dashboard`  
Authentication: Bearer Token required on all endpoints

---

## Overview

The Dashboard module is the entry point for the Individual user experience. It aggregates data from across the platform into a single response and powers the activity feed that drives all individual-facing features.

---

## Table of Contents

- [Get Dashboard Overview](#get-dashboard-overview)
- [Get Activity Feed](#get-activity-feed)
- [Activity Types Reference](#activity-types-reference)
- [KPI Definitions](#kpi-definitions)

---

## Get Dashboard Overview

**`GET /dashboard/overview`** — 🔒 Bearer Token

Returns a single consolidated payload containing all data needed to render the individual dashboard homepage.

**Response `200`:**

```json
{
  "kpis": {
    "applications": 7,
    "savedItems": 23,
    "unreadMessages": 3,
    "upcomingEvents": 2
  },
  "recentActivity": [
    {
      "id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
      "type": "JOB_APPLICATION",
      "title": "Applied for Senior Smart Contract Engineer",
      "subtitle": "Decentralized Labs",
      "status": "pending",
      "stage": "SCREENING",
      "refId": "job-uuid",
      "refSlug": "senior-smart-contract-engineer",
      "createdAt": "2026-05-10T09:00:00.000Z"
    },
    {
      "id": "uuid",
      "type": "AIRDROP_PARTICIPATION",
      "title": "Joined LayerZero Season 2",
      "subtitle": "AIRDROP",
      "status": "ACTIVE",
      "refId": "airdrop-uuid",
      "refSlug": "layerzero-season-2",
      "endDate": "2026-08-01T00:00:00.000Z",
      "createdAt": "2026-05-08T12:00:00.000Z"
    }
  ],
  "recommendations": [
    {
      "type": "JOB",
      "id": "job-uuid",
      "title": "Solidity Developer",
      "subtitle": "ChainVault",
      "slug": "solidity-developer",
      "createdAt": "2026-05-12T00:00:00.000Z"
    },
    {
      "type": "AIRDROP",
      "id": "airdrop-uuid",
      "title": "LayerZero Season 2",
      "subtitle": "AIRDROP",
      "slug": "layerzero-season-2",
      "createdAt": "2026-05-09T00:00:00.000Z"
    }
  ],
  "messages": [
    {
      "conversationId": "conv-uuid",
      "participants": [
        { "id": "user-uuid", "displayName": "Alice Johnson", "avatarKey": null }
      ],
      "lastMessage": {
        "body": "We'd love to schedule an interview.",
        "isRead": false,
        "createdAt": "2026-05-14T11:00:00.000Z"
      },
      "updatedAt": "2026-05-14T11:00:00.000Z"
    }
  ],
  "savedItems": [
    {
      "savedItemId": "si-uuid",
      "itemType": "JOB",
      "savedAt": "2026-05-12T07:00:00.000Z",
      "item": {
        "id": "job-uuid",
        "title": "DeFi Developer",
        "company": "Nexus Labs",
        "slug": "defi-developer"
      }
    }
  ]
}
```

### Response Shape

| Field | Type | Description |
|-------|------|-------------|
| `kpis.applications` | number | Total active job + ambassador applications (not withdrawn) |
| `kpis.savedItems` | number | Total items saved by the user |
| `kpis.unreadMessages` | number | Unread messages across all conversations |
| `kpis.upcomingEvents` | number | Active airdrop participations + active ambassador applications where endDate > now |
| `recentActivity` | array | Last 10 activity events (all types), newest first |
| `recommendations` | array | Up to 6 recommended jobs/airdrops based on past activity |
| `messages` | array | Last 5 conversations with last message preview |
| `savedItems` | array | Last 6 saved items with hydrated item data |

---

## Get Activity Feed

**`GET /dashboard/activities`** — 🔒 Bearer Token

Returns a paginated, filterable feed of all the user's activities on the platform.

**Query Parameters:**

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `filter` | string | `all` | Activity type filter. One of: `all`, `applications`, `participations`, `comments`, `saved` |
| `page` | number | `1` | Page number |
| `limit` | number | `20` | Items per page |

**Response `200`:**

```json
{
  "data": [
    {
      "id": "uuid",
      "type": "JOB_APPLICATION",
      "title": "Applied for DeFi Developer",
      "subtitle": "NexusLabs",
      "status": "pending",
      "stage": "APPLIED",
      "refId": "job-uuid",
      "refSlug": "defi-developer",
      "createdAt": "2026-05-10T09:00:00.000Z"
    },
    {
      "id": "uuid",
      "type": "AMBASSADOR_APPLICATION",
      "title": "Applied for Web3Broadcast Ambassador Program",
      "subtitle": "Ambassador Program",
      "status": "pending",
      "refId": "program-uuid",
      "refSlug": "web3broadcast-ambassador-2026",
      "createdAt": "2026-05-09T14:00:00.000Z"
    },
    {
      "id": "uuid",
      "type": "AIRDROP_PARTICIPATION",
      "title": "Joined LayerZero Season 2",
      "subtitle": "AIRDROP",
      "status": "ACTIVE",
      "refId": "airdrop-uuid",
      "refSlug": "layerzero-season-2",
      "endDate": "2026-08-01T00:00:00.000Z",
      "createdAt": "2026-05-08T12:00:00.000Z"
    },
    {
      "id": "uuid",
      "type": "ARTICLE_COMMENT",
      "title": "Commented on \"Top 10 DeFi Protocols 2026\"",
      "subtitle": "Really insightful breakdown of the ecosystem...",
      "refId": "article-uuid",
      "refSlug": "top-10-defi-protocols-2026",
      "createdAt": "2026-05-07T15:00:00.000Z"
    },
    {
      "id": "uuid",
      "type": "SAVED_ITEM",
      "title": "Saved a job",
      "subtitle": "JOB",
      "refId": "job-uuid",
      "createdAt": "2026-05-06T10:00:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 42,
    "totalPages": 3
  }
}
```

---

## Activity Types Reference

| `type` | Filter | Description |
|--------|--------|-------------|
| `JOB_APPLICATION` | `applications` | Applied for a job listing |
| `AMBASSADOR_APPLICATION` | `applications` | Applied for an ambassador program |
| `AIRDROP_PARTICIPATION` | `participations` | Joined an airdrop/bounty/testnet |
| `ARTICLE_COMMENT` | `comments` | Commented on an article |
| `SAVED_ITEM` | `saved` | Saved a job, airdrop, or research paper |

---

## KPI Definitions

| KPI | Source | Notes |
|-----|--------|-------|
| **Applications** | `JobApplication` + `AmbassadorApplication` | Excludes withdrawn applications |
| **Saved Items** | `SavedItem` | All types (JOB, AIRDROP, RESEARCH) |
| **Unread Messages** | `Message` | Messages in conversations where the user is a participant, sent by others, and not yet read |
| **Upcoming Events** | `AirdropParticipant` (endDate > now) + `AmbassadorApplication` (program.endDate > now) | Does not include withdrawn applications |

---

## Recommendation Algorithm

Recommendations are personalized based on:
- **Jobs**: Matched by job category IDs from past applications (last 10)
- **Airdrops**: Matched by blockchain types from past participations (last 10)

Up to 6 results are returned (mix of jobs and airdrops), sorted by newest first. Falls back to global latest published content when no history exists.

---

**Error Responses:**

- `401` — Unauthorized (missing or invalid Bearer token)
