# Project Owner Dashboard API

Base path: `/api/v1`  
Controller prefix: `/project-owner`  
Authentication: Bearer Token required on all endpoints  
Required role: `PROJECT_OWNER` or `ADMIN`

---

## Overview

The Project Owner module powers every tab of the project owner dashboard. It is organized into:

1. [Dashboard Overview](#1-dashboard-overview)
2. [Articles Management](#2-articles-management)
3. [Applications Management](#3-applications-management)

> **Shared tabs** — the following are served by existing modules and require only a valid Bearer token (no role restriction):
> - Notification bell → `GET /api/v1/notifications/unread-count` and `GET /api/v1/notifications` — see [NOTIFICATIONS.md](./NOTIFICATIONS.md)
> - Messages → `GET /api/v1/messages` — see [MESSAGING.md](./MESSAGING.md)
> - Article CRUD (create / update / delete / publish) → `POST /api/v1/articles`, `PATCH /api/v1/articles/:id`, `DELETE /api/v1/articles/:id` — see [ARTICLES.md](./ARTICLES.md)

---

## Notification Events

The following notification types are dispatched automatically to project owners. They appear in the notification bell (`GET /notifications`) with `isRead: false` until the owner marks them read.

| `type` | Trigger | `data` payload |
|---|---|---|
| `NEW_JOB_APPLICATION` | Someone applies to one of your job listings | `{ jobId, applicationId }` |
| `NEW_AMBASSADOR_APPLICATION` | Someone applies to one of your ambassador programs | `{ programId, applicationId }` |
| `NEW_AIRDROP_PARTICIPANT` | Someone joins one of your airdrops / bounties / testnets | `{ airdropId, participantId }` |

---

## 1. Dashboard Overview

### GET /project-owner/dashboard/overview

🔒 Bearer Token | Role: PROJECT_OWNER, ADMIN

Returns a single aggregated payload with all five dashboard cards.

**Response `200`:**
```json
{
  "kpis": {
    "articles": {
      "thisMonth": 4,
      "lastMonth": 3,
      "published": 18
    },
    "airdropParticipants": 842,
    "ambassadorApplicants": 57,
    "jobApplications": 134
  },
  "recentActivity": [
    {
      "id": "uuid",
      "type": "JOB_APPLICATION",
      "programTitle": "Senior Solidity Engineer",
      "programSlug": "senior-solidity-engineer",
      "programId": "uuid",
      "applicant": {
        "id": "uuid",
        "name": "Ada Osei",
        "username": "ada_defi",
        "avatarKey": "avatars/ada.jpg"
      },
      "status": "pending",
      "stage": "APPLIED",
      "occurredAt": "2026-05-17T10:30:00.000Z"
    },
    {
      "id": "uuid",
      "type": "AMBASSADOR_APPLICATION",
      "programTitle": "Web3 Africa Ambassador",
      "programSlug": "web3-africa-ambassador",
      "programId": "uuid",
      "applicant": {
        "id": "uuid",
        "name": "Kwame Mensah",
        "username": "kwame_web3",
        "avatarKey": null
      },
      "status": "pending",
      "stage": null,
      "occurredAt": "2026-05-17T09:15:00.000Z"
    },
    {
      "id": "uuid",
      "type": "AIRDROP_PARTICIPATION",
      "programTitle": "Protocol Genesis Airdrop",
      "programSlug": "protocol-genesis-airdrop",
      "programId": "uuid",
      "applicant": {
        "id": "uuid",
        "name": "Fatima Bello",
        "username": "fatima_nft",
        "avatarKey": "avatars/fatima.jpg"
      },
      "status": "participated",
      "stage": null,
      "occurredAt": "2026-05-17T08:00:00.000Z"
    }
  ],
  "activeListings": [
    {
      "id": "uuid",
      "type": "JOB",
      "title": "Senior Solidity Engineer",
      "slug": "senior-solidity-engineer",
      "meta": {
        "company": "ChainProtocol",
        "jobType": "FULL_TIME",
        "locationType": "REMOTE"
      },
      "deadline": "2026-06-30T00:00:00.000Z",
      "publishedAt": "2026-05-01T00:00:00.000Z",
      "applicationsCount": 134,
      "participantsCount": null
    },
    {
      "id": "uuid",
      "type": "AIRDROP",
      "title": "Protocol Genesis Airdrop",
      "slug": "protocol-genesis-airdrop",
      "meta": {
        "startDate": "2026-04-15T00:00:00.000Z",
        "endDate": "2026-07-15T00:00:00.000Z",
        "maxParticipants": 10000
      },
      "deadline": "2026-07-15T00:00:00.000Z",
      "publishedAt": "2026-04-14T00:00:00.000Z",
      "applicationsCount": null,
      "participantsCount": 842
    },
    {
      "id": "uuid",
      "type": "AMBASSADOR",
      "title": "Web3 Africa Ambassador",
      "slug": "web3-africa-ambassador",
      "meta": {
        "startDate": "2026-05-01T00:00:00.000Z",
        "endDate": "2026-11-30T00:00:00.000Z",
        "maxParticipants": 50,
        "openSpots": 20
      },
      "deadline": "2026-05-31T00:00:00.000Z",
      "publishedAt": "2026-04-28T00:00:00.000Z",
      "applicationsCount": 57,
      "participantsCount": null
    }
  ],
  "lastApplicants": [
    {
      "id": "uuid",
      "type": "JOB",
      "programTitle": "Senior Solidity Engineer",
      "programId": "uuid",
      "applicant": {
        "id": "uuid",
        "name": "Ada Osei",
        "username": "ada_defi",
        "avatarKey": "avatars/ada.jpg"
      },
      "status": "pending",
      "stage": "APPLIED",
      "appliedAt": "2026-05-17T10:30:00.000Z"
    }
  ],
  "programProgress": [
    {
      "id": "uuid",
      "title": "Web3 Africa Ambassador",
      "slug": "web3-africa-ambassador",
      "maxParticipants": 50,
      "openSpots": 20,
      "endDate": "2026-11-30T00:00:00.000Z",
      "applicationsCount": 30,
      "progressPct": 60
    }
  ]
}
```

**KPI field guide:**

| Field | Description |
|---|---|
| `articles.thisMonth` | Articles authored by this user created in the current calendar month |
| `articles.lastMonth` | Articles authored by this user created in the previous calendar month |
| `articles.published` | All-time count of published articles |
| `airdropParticipants` | Total participants across all owned airdrops / bounties / testnets |
| `ambassadorApplicants` | Total non-withdrawn applications across all owned ambassador programs |
| `jobApplications` | Total non-withdrawn applications across all owned job listings |

**Recent Activity types:**

| `type` | Meaning |
|---|---|
| `JOB_APPLICATION` | New job application received on one of your listings |
| `AMBASSADOR_APPLICATION` | New ambassador application received on one of your programs |
| `AIRDROP_PARTICIPATION` | New participant joined one of your airdrops |

**Active Listings `type` values:** `JOB`, `AIRDROP`, `BOUNTY`, `TESTNET`, `AMBASSADOR`

**Program Progress:** `progressPct` is `null` when `maxParticipants` is not set.

---

## 2. Articles Management

### GET /project-owner/articles

🔒 Bearer Token | Role: PROJECT_OWNER, ADMIN

Paginated list of all articles authored by the project owner. Supports full-text search across title, summary, and tags, plus status filtering.

**Query params:**

| Param | Type | Values | Description |
|---|---|---|---|
| `search` | string | any | Filter by title, summary, or exact tag match |
| `status` | string | `DRAFT`, `PUBLISHED`, `SCHEDULED` | Filter by article status |
| `page` | integer | ≥1 | Page number (default: 1) |
| `limit` | integer | 1–50 | Results per page (default: 20) |

**Response `200`:**
```json
{
  "data": [
    {
      "id": "uuid",
      "type": "PROJECT_UPDATE",
      "title": "Q2 2026 Protocol Roadmap",
      "slug": "q2-2026-protocol-roadmap",
      "summary": "Our plans for the next quarter.",
      "status": "PUBLISHED",
      "isFeatured": false,
      "viewCount": 1240,
      "likesCount": 87,
      "publishedAt": "2026-05-10T09:00:00.000Z",
      "scheduledAt": null,
      "createdAt": "2026-05-09T14:00:00.000Z",
      "updatedAt": "2026-05-10T09:00:00.000Z",
      "category": { "name": "Project Update", "slug": "project-update" },
      "_count": { "comments": 24, "likes": 87, "views": 1240 }
    }
  ],
  "meta": { "page": 1, "limit": 20, "total": 18, "totalPages": 1 }
}
```

> For creating, updating, deleting, scheduling, and toggling comments on articles, use the shared `/articles` endpoints — see [ARTICLES.md](./ARTICLES.md).

---

## 3. Applications Management

### GET /project-owner/applications

🔒 Bearer Token | Role: PROJECT_OWNER, ADMIN

Unified paginated list of **all** job applications and ambassador program applications across every program owned by this project owner. Sorted by `appliedAt` descending (most recent first).

**Query params:**

| Param | Type | Values | Description |
|---|---|---|---|
| `search` | string | any | Matches applicant first name, last name, username, or program title |
| `type` | string | `JOB`, `AMBASSADOR` | Restrict to one application type |
| `statusGroup` | string | `active`, `completed`, `rejected` | Filter by outcome group (see table below) |
| `page` | integer | ≥1 | Page number (default: 1) |
| `limit` | integer | 1–50 | Results per page (default: 20) |

**Status group mapping:**

| `statusGroup` | Job applications | Ambassador applications |
|---|---|---|
| `active` | Status not `rejected`, not withdrawn, stage not `DECISION` | Status not `rejected`, not withdrawn |
| `completed` | Stage is `DECISION`, not withdrawn | Status is `accepted`, not withdrawn |
| `rejected` | Status is `rejected` OR `withdrawnAt` is set | Status is `rejected` OR `withdrawnAt` is set |

**Response `200`:**
```json
{
  "data": [
    {
      "id": "uuid",
      "type": "JOB",
      "program": {
        "id": "uuid",
        "title": "Senior Solidity Engineer",
        "slug": "senior-solidity-engineer",
        "company": "ChainProtocol",
        "jobType": "FULL_TIME"
      },
      "applicant": {
        "id": "uuid",
        "name": "Ada Osei",
        "username": "ada_defi",
        "avatarKey": "avatars/ada.jpg"
      },
      "status": "pending",
      "currentStage": "SCREENING",
      "interviewDate": null,
      "interviewLocation": null,
      "conversationId": "uuid",
      "withdrawnAt": null,
      "appliedAt": "2026-05-17T10:30:00.000Z"
    },
    {
      "id": "uuid",
      "type": "AMBASSADOR",
      "program": {
        "id": "uuid",
        "title": "Web3 Africa Ambassador",
        "slug": "web3-africa-ambassador",
        "company": null,
        "jobType": null
      },
      "applicant": {
        "id": "uuid",
        "name": "Kwame Mensah",
        "username": "kwame_web3",
        "avatarKey": null
      },
      "status": "review",
      "currentStage": null,
      "interviewDate": null,
      "interviewLocation": null,
      "conversationId": "uuid",
      "withdrawnAt": null,
      "appliedAt": "2026-05-17T09:15:00.000Z"
    }
  ],
  "meta": { "page": 1, "limit": 20, "total": 191, "totalPages": 10 }
}
```

**Job application field guide:**

| Field | Description |
|---|---|
| `status` | DB status string: `pending`, `accepted`, `rejected`, or `withdrawn` (computed from `withdrawnAt`) |
| `currentStage` | Pipeline stage: `APPLIED`, `SCREENING`, `INTERVIEW`, `OFFER`, `DECISION` |
| `interviewDate` | ISO datetime set when an interview is scheduled, otherwise `null` |
| `interviewLocation` | Physical address or video call URL, otherwise `null` |
| `conversationId` | UUID of the conversation thread created at application time — pass to `GET /messages/:conversationId` to load the thread |

---

### PATCH /project-owner/applications/jobs/:id/stage

🔒 Bearer Token | Role: PROJECT_OWNER, ADMIN

Advances a job application to the specified pipeline stage. Only the owner of the job may call this.

**Path params:** `:id` — `JobApplication` UUID

**Body:**
```json
{ "stage": "SCREENING" }
```

| `stage` value | Meaning |
|---|---|
| `APPLIED` | Initial state after submission |
| `SCREENING` | Under initial review |
| `INTERVIEW` | Interview process started |
| `OFFER` | Offer extended to applicant |
| `DECISION` | Final decision reached |

**Response `200`:** Updated `JobApplication` record.

**Errors:**

| Status | Reason |
|---|---|
| `404` | Application not found or not owned by you |

---

### PATCH /project-owner/applications/jobs/:id/interview

🔒 Bearer Token | Role: PROJECT_OWNER, ADMIN

Schedules an interview for a job application. Automatically sets `currentStage` to `INTERVIEW`. Only the owner of the job may call this.

**Path params:** `:id` — `JobApplication` UUID

**Body:**
```json
{
  "interviewDate": "2026-06-05T14:00:00.000Z",
  "interviewLocation": "https://meet.google.com/abc-defg-hij"
}
```

| Field | Required | Description |
|---|---|---|
| `interviewDate` | Yes | ISO 8601 datetime string |
| `interviewLocation` | No | Physical address or video call link |

**Response `200`:** Updated `JobApplication` record with `currentStage: "INTERVIEW"`, `interviewDate`, and `interviewLocation` populated.

**Errors:**

| Status | Reason |
|---|---|
| `404` | Application not found or not owned by you |

---

### PATCH /project-owner/applications/ambassador/:id/status

🔒 Bearer Token | Role: PROJECT_OWNER, ADMIN

Updates the status of an ambassador program application. Only the owner of the program may call this.

**Path params:** `:id` — `AmbassadorApplication` UUID

**Body:**
```json
{ "status": "accepted" }
```

| `status` value | Meaning |
|---|---|
| `review` | Move to under-review (from pending) |
| `accepted` | Approve the applicant |
| `rejected` | Decline the applicant |

**Response `200`:** Updated `AmbassadorApplication` record.

**Errors:**

| Status | Reason |
|---|---|
| `404` | Application not found or not owned by you |

---

## Conversation Threads

Every job application and ambassador application automatically creates a `Conversation` between the project owner and the applicant at the moment the application is submitted. The `conversationId` field in each application record can be passed directly to the Messages endpoints:

```
GET  /api/v1/messages/:conversationId        → load the full message thread
POST /api/v1/messages/:conversationId        → send a reply
```

See [MESSAGING.md](./MESSAGING.md) for full message API documentation.

---

## Error Responses

| Status | Meaning |
|---|---|
| `401` | Missing or invalid access token |
| `403` | Authenticated but does not have PROJECT_OWNER or ADMIN role |
| `404` | Resource not found, or resource does not belong to you |
