# Startup Hub API

Base path: `/api/v1`
Controller prefix: `/startup-hub`
Authentication: Bearer Token required (unless marked 🌐 Public)

---

## Overview

The Startup Hub module lets Web3 founders list their startups and the roles they need to fill, and lets contributors build a profile and browse/connect with those startups. It is organized into:

1. [Models](#1-models)
2. [Discover — Listings](#2-discover--listings)
3. [Discover — Contributors](#3-discover--contributors)
4. [My Listings](#4-my-listings)
5. [Listing Mutations](#5-listing-mutations)
6. [Roles](#6-roles)
7. [Team](#7-team)
8. [Contributor Profile](#8-contributor-profile)
9. [Interest & Connections](#9-interest--connections)

> **Messaging:** Every `StartupInterest` carries a `conversationId` for thread messaging. Clients can interact with the thread directly via `GET /startup-hub/connections/:id` and `POST /startup-hub/connections/:id/messages` or use the generic messaging endpoint `POST /messages/:conversationId` — see [MESSAGING.md](./MESSAGING.md).

---

## 1. Models

### StartupListing

| Field | Type | Description |
|---|---|---|
| `id` | uuid | |
| `ownerId` | uuid | Owning user |
| `name` | string | Max 60 characters |
| `slug` | string | Unique, generated from `name` |
| `category` | string? | `DeFi \| AI \| DePIN \| NFT \| RWA \| Infrastructure \| GameFi \| Blockchain \| Other` |
| `shortDescription` | string? | One paragraph summary |
| `problemStatement` | string? | What problem is solved & for whom |
| `proposedSolution` | string? | How the project solves it |
| `stage` | `StartupStage`? | `IDEA \| WHITEPAPER \| MVP \| BETA \| LIVE` |
| `websiteUrl` / `githubUrl` / `gitbookUrl` / `figmaUrl` / `testnetUrl` | string? | Demo/reference links |
| `pitchVideoKey` | string? | S3 key of an uploaded pitch video |
| `pitchVideoUrl` | string? | Pasted pitch video link (YouTube/Loom) |
| `teamStatus` | `StartupTeamStatus`? | `SOLO_FOUNDER \| EXISTING_TEAM` |
| `teamSize` | int? | Team size when `teamStatus` is `EXISTING_TEAM` |
| `teamComplete` | boolean | Default `false`. Owner-toggled flag |
| `fundingStatus` | string? | `Bootstrapped \| Grant \| Angel \| VC` |
| `tokenStatus` | string? | `No token \| Planned \| Live` |
| `compensationModel` | string[] | `Equity \| Token allocation \| Revenue share \| Paid role \| Volunteer` (max 10) |
| `timeCommitment` | string? | `Full time \| Part time \| Flexible` |
| `socialLinks` | json | e.g. `{ twitter, telegram, linkedin }` |
| `status` | `PostStatus` | `DRAFT` / `PUBLISHED` / etc. Default `DRAFT` |
| `publishedAt` | datetime? | Set when status transitions to `PUBLISHED` |
| `createdAt` / `updatedAt` / `deletedAt` | datetime | Soft-deleted via `deletedAt` |

Every listing response also includes computed fields:

| Field | Description |
|---|---|
| `roles` | The listing's `StartupRole[]`, each with `interestedCount` (pending interests for that role) |
| `openRolesCount` | Sum of `openings` across roles |
| `openRoles` | Array of role titles |
| `interestedCount` | Total pending interests for this listing |
| `teamCount` | Number of team members including founder |
| `team` | Unified team list: founder first (`isOwner: true`), followed by accepted team members |
| `setupProgress` | `{ isComplete, missingFields, message }` — see below |

**`setupProgress`** is a checklist of what's still missing before a draft listing is considered complete. `missingFields` can include any of: `"Roles Needed"` (no roles added), `"Compensation Model"` (`compensationModel` empty), `"Demo Links"` (none of `websiteUrl`/`githubUrl`/`gitbookUrl`/`figmaUrl`/`testnetUrl`/`pitchVideoUrl`/`pitchVideoKey` set), `"Short Description"` (`shortDescription` empty). `isComplete` is `true` when `missingFields` is empty. `message` provides human-readable copy ready for toast/banner display.

### StartupRole

| Field | Type | Description |
|---|---|---|
| `id` | uuid | |
| `listingId` | uuid | |
| `title` | string | e.g. "Smart Contract Engineer" |
| `experienceLevel` | string? | e.g. "Mid-Level" |
| `employmentType` | string? | `Full time \| Part time \| Contract \| Internship` |
| `compensation` | string? | Free-text compensation for this specific role (distinct from the listing-level `compensationModel`) |
| `openings` | int | Default `1` |
| `createdAt` | datetime | |
| `interestedCount` | int | Computed — count of `PENDING` interests for this role (included on listing responses) |

### StartupTeamMember

| Field | Type | Description |
|---|---|---|
| `id` | uuid | |
| `listingId` | uuid | |
| `userId` | uuid | |
| `role` | string? | Free-text role label |
| `joinedAt` | datetime | |

Unique on `(listingId, userId)`.

### StartupInterest

Represents a pending/accepted/declined/withdrawn connection between a listing owner and a contributor — either the contributor expressing interest, or the owner reaching out.

| Field | Type | Description |
|---|---|---|
| `id` | uuid | |
| `listingId` | uuid | |
| `roleId` | uuid? | Optional role the interest is scoped to |
| `contributorId` | uuid | The contributor side of the connection |
| `initiatedBy` | `StartupInterestInitiator` | `CONTRIBUTOR \| OWNER` |
| `status` | `StartupInterestStatus` | `PENDING \| ACCEPTED \| DECLINED \| WITHDRAWN` (default `PENDING`) |
| `message` | string? | Max 2000 characters |
| `conversationId` | uuid? | Unique — the conversation thread for this connection |
| `respondedAt` | datetime? | Set on accept/decline/withdraw |
| `createdAt` / `updatedAt` | datetime | |

### ContributorProfile

| Field | Type | Description |
|---|---|---|
| `id` | uuid | |
| `userId` | uuid | Unique — one profile per user |
| `displayName` | string? | |
| `jobTitle` | string? | e.g. "Smart Contract Security Auditor" |
| `coreCategory` | string? | `Development \| Design \| Growth & Marketing \| Community \| Business Dev \| Tokenomics \| Security \| Content \| Growth Strategy` |
| `skills` | string[] | |
| `languages` | string[] | e.g. `["English", "Hindi"]` |
| `experienceLevel` | string? | `Beginner \| Intermediate \| Advanced` |
| `school` | string? | |
| `portfolioUrl` / `githubUrl` | string? | |
| `availability` | string? | `Open to Opportunities \| Currently Engaged \| Taking a Break \| Unavailable` |
| `availableHours` | int? | Hours/week |
| `compensationPreference` | string[] | `Equity \| Token allocation \| Revenue share \| Paid role \| Volunteer` |
| `socialLinks` | json | e.g. `{ twitter, linkedin }` |
| `views` | int | Auto-incremented on public profile view |
| `status` | `PostStatus` | Default `DRAFT` |
| `publishedAt` | datetime? | |
| `createdAt` / `updatedAt` | datetime | |
| `projects` | `ContributorProject[]` | |
| `achievements` | `ContributorAchievement[]` | |
| `certifications` | `ContributorCertification[]` | |
| `completionPercent` | int (computed) | See below |

**`completionPercent`** — percentage (0–100) of 10 weighted checks filled in: `displayName`, `coreCategory`, `skills` non-empty, `experienceLevel`, (`portfolioUrl` or `githubUrl`), `availability`, `availableHours` set, at least one project, at least one achievement, at least one certification.

### ContributorProject

| Field | Type | Description |
|---|---|---|
| `id` | uuid | |
| `profileId` | uuid | |
| `projectName` | string | e.g. "Solstice DAO" |
| `role` | string? | e.g. "Product Designer" |
| `link` | string? | |

### ContributorAchievement

| Field | Type | Description |
|---|---|---|
| `id` | uuid | |
| `profileId` | uuid | |
| `text` | string | |

### ContributorCertification

| Field | Type | Description |
|---|---|---|
| `id` | uuid | |
| `profileId` | uuid | |
| `title` | string | e.g. "Certified Blockchain Developer" |
| `institute` | string? | e.g. "Blockchain Council" |

---

## 2. Discover — Listings

### GET /startup-hub/listings

🌐 Public

Browse published startup listings. Supports search and multi-select filters.

**Query params:**

| Param | Type | Description |
|---|---|---|
| `page` | integer | Default `1` |
| `limit` | integer | 1–100, default `12` |
| `search` | string | Matches name / shortDescription / category / role title |
| `category` | string | Comma-separated for multi-select |
| `stage` | string | Comma-separated stages, e.g. `MVP,BETA` |
| `fundingStatus` | string | Comma-separated funding statuses |
| `country` | string | Filters by the owner's profile country |
| `sortBy` | string | `newest` (default) \| `alphabetical` \| `most_interest` (ranks by total interest count, descending) |

**Response `200`:**
```json
{
  "data": [
    {
      "id": "uuid",
      "ownerId": "uuid",
      "name": "Driftnet Protocol",
      "slug": "driftnet-protocol",
      "category": "DeFi",
      "shortDescription": "A cross-chain liquidity layer for perps.",
      "stage": "MVP",
      "fundingStatus": "Bootstrapped",
      "tokenStatus": "Planned",
      "compensationModel": ["Equity", "Token allocation"],
      "timeCommitment": "Full time",
      "socialLinks": { "twitter": "@driftnet" },
      "status": "PUBLISHED",
      "publishedAt": "2026-05-01T00:00:00.000Z",
      "createdAt": "2026-04-20T10:00:00.000Z",
      "owner": {
        "id": "uuid",
        "profile": {
          "firstName": "Alice",
          "lastName": "Johnson",
          "displayName": null,
          "username": "alice_defi",
          "avatarKey": "avatars/alice.jpg",
          "country": "Nigeria"
        }
      },
      "roles": [
        {
          "id": "uuid",
          "listingId": "uuid",
          "title": "Smart Contract Engineer",
          "experienceLevel": "Mid-Level",
          "employmentType": "Full time",
          "compensation": "Equity + Token allocation",
          "openings": 1,
          "createdAt": "2026-04-20T10:00:00.000Z",
          "interestedCount": 3
        }
      ],
      "teamMembers": [],
      "openRolesCount": 1,
      "openRoles": ["Smart Contract Engineer"],
      "teamCount": 0,
      "setupProgress": { "isComplete": true, "missingFields": [] }
    }
  ],
  "meta": { "page": 1, "limit": 12, "total": 18, "totalPages": 2 }
}
```

---

### GET /startup-hub/listings/:id

🌐 Public

Get a published startup listing's public detail. Supports lookup by either listing UUID or slug (e.g. `driftnet-protocol`). Returns the complete listing shape along with a `similarListings` array (up to 3 matching category).

**Path params:** `id` — StartupListing UUID or slug

**Response `200`:** Same shape as one item above, plus:
```json
{
  "id": "uuid",
  "name": "Driftnet Protocol",
  "slug": "driftnet-protocol",
  "...": "...",
  "similarListings": [
    {
      "id": "uuid-2",
      "name": "Ferrous Network",
      "slug": "ferrous-network",
      "category": "DePIN",
      "stage": "MVP",
      "shortDescription": "..."
    }
  ]
}
```

**Error Responses:**
- `404` — Listing not found (or not `PUBLISHED` / soft-deleted)

---

## 3. Discover — Contributors

### GET /startup-hub/contributors

🌐 Public

Browse published contributor profiles.

**Query params:**

| Param | Type | Description |
|---|---|---|
| `page` / `limit` | integer | Standard pagination |
| `search` | string | Matches displayName / jobTitle / a skill |
| `coreCategory` | string | Comma-separated for multi-select |
| `experienceLevel` | string | Comma-separated for multi-select |
| `minAvailableHours` | integer | Matches profiles at or above this hours/week |
| `country` | string | Filters by the user's profile country |
| `school` | string | |
| `sortBy` | string | `newest` (default) \| `alphabetical` |

**Response `200`:**
```json
{
  "data": [
    {
      "id": "uuid",
      "userId": "uuid",
      "displayName": "0xJane",
      "jobTitle": "Smart Contract Security Auditor",
      "coreCategory": "Security",
      "skills": ["Solidity", "Foundry", "Slither"],
      "languages": ["English"],
      "experienceLevel": "Advanced",
      "school": "MIT",
      "portfolioUrl": "https://jane.dev",
      "githubUrl": "https://github.com/janedoe",
      "availability": "Open to Opportunities",
      "availableHours": 20,
      "socialLinks": { "twitter": "@0xjane" },
      "status": "PUBLISHED",
      "publishedAt": "2026-03-01T00:00:00.000Z",
      "createdAt": "2026-02-20T00:00:00.000Z",
      "user": {
        "id": "uuid",
        "profile": {
          "location": "Accra, Ghana",
          "country": "Ghana",
          "username": "0xjane",
          "avatarKey": "avatars/jane.jpg"
        }
      }
    }
  ],
  "meta": { "page": 1, "limit": 12, "total": 40, "totalPages": 4 }
}
```

---

### GET /startup-hub/contributors/:id

🌐 Public

Get a published contributor profile's public detail. Automatically increments the profile's `views` count in the background.

Supports lookup by either `ContributorProfile.id`, `userId`, or the user's `username`.

**Path params:** `id` — ContributorProfile UUID, User UUID, or username

**Response `200`:**
```json
{
  "id": "profile-uuid",
  "userId": "user-uuid",
  "displayName": "0xLena",
  "name": "0xLena",
  "jobTitle": "Smart contract engineer focused on cross-chain protocols",
  "coreCategory": "Development",
  "skills": ["Solidity", "Rust", "Smart Contract Architecture", "Backend Engineering"],
  "experienceLevel": "Advanced",
  "availableHours": 20,
  "availability": "Open to Opportunities",
  "location": "Lagos, NG",
  "portfolioUrl": "https://0xlena.dev",
  "githubUrl": "https://github.com/0xlena",
  "views": 142,
  "onPlatformSince": "2026-03-01T00:00:00.000Z",
  "compensationPreference": ["Equity", "Token allocation"],
  "socialLinks": { "twitter": "https://x.com/0xlena", "linkedin": "https://linkedin.com/in/0xlena" },
  "currentCollaboration": {
    "listingId": "listing-uuid",
    "listingName": "Loombase",
    "listingSlug": "loombase",
    "role": "Backend Engineer",
    "joinedAt": "2026-10-20T10:00:00.000Z"
  },
  "projects": [
    { "id": "uuid", "projectName": "Solstice DAO", "role": "Smart Contract Engineer", "link": "https://..." }
  ],
  "achievements": [
    { "id": "uuid", "text": "Won 1st place at ETHGlobal Hackathon 2025" }
  ],
  "certifications": [
    { "id": "uuid", "title": "Certified Blockchain Developer", "institute": "Blockchain Council" }
  ],
  "similarContributors": [
    {
      "id": "profile-uuid-2",
      "name": "Marcus O.",
      "coreCategory": "Design",
      "experienceLevel": "Intermediate"
    }
  ]
}
```

**Error Responses:**
- `404` — Contributor profile not found (or not `PUBLISHED`)

---

## 4. My Listings

### GET /startup-hub/my-listings

🔒 Bearer Token

List startups you own or are a team member on.

**Query params:**

| Param | Type | Description |
|---|---|---|
| `page` / `limit` | integer | Standard pagination |
| `filter` | string | `all` (default) \| `owned` \| `member` |
| `sortBy` | string | `newest` (default) \| `alphabetical` \| `most_interest` |

**Response `200`:**
```json
{
  "data": [
    {
      "id": "uuid",
      "name": "Driftnet Protocol",
      "slug": "driftnet-protocol",
      "status": "DRAFT",
      "isOwner": true,
      "roles": [],
      "teamMembers": [],
      "openRolesCount": 0,
      "openRoles": [],
      "teamCount": 0,
      "setupProgress": {
        "isComplete": false,
        "missingFields": ["Roles Needed", "Compensation Model", "Demo Links"]
      }
    }
  ],
  "meta": { "page": 1, "limit": 12, "total": 2, "totalPages": 1 },
  "stats": {
    "ownedCount": 1,
    "memberCount": 1,
    "totalInterestReceived": 5
  }
}
```

> `stats` reflects your overall totals (not affected by `filter`/pagination). `totalInterestReceived` counts all `CONTRIBUTOR`-initiated interests across listings you own.

---

### GET /startup-hub/my-listings/:id

🔒 Bearer Token

Full detail of a listing you own or are a member of — works regardless of `DRAFT`/`PUBLISHED` status, unlike the public detail endpoint.

**Path params:** `id` — StartupListing UUID

**Response `200`:** Same shape as `my-listings`, plus `pendingInterests` (owner only — empty array for members):
```json
{
  "id": "uuid",
  "name": "Driftnet Protocol",
  "isOwner": true,
  "pendingInterests": [
    {
      "id": "uuid",
      "contributor": {
        "id": "uuid",
        "name": "0xJane",
        "avatarKey": "avatars/jane.jpg"
      },
      "role": { "id": "uuid", "title": "Smart Contract Engineer" },
      "message": "I'd love to help build out the audit pipeline.",
      "createdAt": "2026-05-10T12:00:00.000Z"
    }
  ]
}
```

**Error Responses:**
- `403` — Not the owner or a team member
- `404` — Listing not found

---

## 5. Listing Mutations

### POST /startup-hub/listings

🔒 Bearer Token — any authenticated user

Create a startup listing. Defaults to `DRAFT` status.

**Body:**
```json
{
  "name": "Driftnet Protocol",
  "category": "DeFi",
  "shortDescription": "A cross-chain liquidity layer for perps.",
  "problemStatement": "Liquidity is fragmented across L2s.",
  "proposedSolution": "A unified cross-chain liquidity router.",
  "stage": "MVP",
  "websiteUrl": "https://driftnet.xyz",
  "githubUrl": "https://github.com/driftnet/protocol",
  "teamStatus": "SOLO_FOUNDER",
  "fundingStatus": "Bootstrapped",
  "tokenStatus": "Planned",
  "compensationModel": ["Equity", "Token allocation"],
  "timeCommitment": "Full time",
  "socialLinks": { "twitter": "@driftnet" },
  "status": "PUBLISHED",
  "roles": [
    {
      "title": "Smart Contract Engineer",
      "experienceLevel": "Mid-Level",
      "employmentType": "Full time",
      "compensation": "Equity + Token allocation",
      "openings": 1
    }
  ]
}
```

`name` is required (max 60 chars); all other fields are optional. `roles`, when included, is created alongside the listing.

**Response `200`:** The created listing (same shape as listing detail).

---

### PATCH /startup-hub/listings/:id

🔒 Bearer Token — owner only

Update a startup listing. Accepts the same optional fields as create, including `roles` (when provided, replaces the existing roles array for atomic multi-step draft autosaves). Setting `status: PUBLISHED` checks `setupProgress.isComplete` and returns `400 Bad Request` if mandatory setup fields are missing; upon successful publish, sets `publishedAt`.

**Error Responses:**
- `400` — Setup incomplete when publishing
- `403` — Not the listing owner

---

### DELETE /startup-hub/listings/:id

🔒 Bearer Token — owner only

Soft-deletes the listing (sets `deletedAt`).

**Response `200`:**
```json
{ "message": "Startup listing deleted" }
```

**Error Responses:**
- `403` — Not the listing owner

---

### PATCH /startup-hub/listings/:id/team-complete

🔒 Bearer Token — owner only

Toggle whether the listing's team is marked complete.

**Body:**
```json
{ "teamComplete": true }
```

**Response `200`:**
```json
{ "teamComplete": true }
```

---

## 6. Roles

### POST /startup-hub/listings/:id/roles

🔒 Bearer Token — owner only

Add a role needed to a listing.

**Body:**
```json
{
  "title": "Smart Contract Engineer",
  "experienceLevel": "Mid-Level",
  "employmentType": "Full time",
  "compensation": "Equity + Token allocation",
  "openings": 1
}
```

`title` is required; `experienceLevel`, `employmentType`, `compensation`, `openings` (default `1`) are optional.

**Response `200`:** The created `StartupRole`.

---

### PATCH /startup-hub/listings/:id/roles/:roleId

🔒 Bearer Token — owner only

Update a role. All body fields optional (same shape as create, minus required `title`).

**Response `200`:** The updated `StartupRole`.

**Error Responses:**
- `404` — Role not found

---

### DELETE /startup-hub/listings/:id/roles/:roleId

🔒 Bearer Token — owner only

**Response `200`:**
```json
{ "message": "Role removed" }
```

**Error Responses:**
- `404` — Role not found

---

## 7. Team

### POST /startup-hub/listings/:id/team

🔒 Bearer Token — owner only

Add a team member directly by email.

> Self-serve join requests (express interest → accept/decline) are covered by [Interest & Connections](#9-interest--connections). This endpoint lets the owner add members directly, the same as the Project Owner dashboard's team flow.

**Body:**
```json
{ "email": "dev@example.com", "role": "Backend Engineer" }
```

| Field | Type | Required | Description |
|---|---|---|---|
| `email` | string | Yes | Email of the user to add |
| `role` | string | No | Free-text role label |

**Response `200`:** The created `StartupTeamMember`.

**Error Responses:**
- `400` — User is already a team member
- `404` — No user found with that email

---

### DELETE /startup-hub/listings/:id/team/:memberId

🔒 Bearer Token — owner only

**Response `200`:**
```json
{ "message": "Team member removed" }
```

**Error Responses:**
- `404` — Team member not found

---

### POST /startup-hub/listings/:id/leave

🔒 Bearer Token

Leave a listing you're a team member of.

**Response `200`:**
```json
{ "message": "You have left the project" }
```

**Error Responses:**
- `400` — The owner cannot leave their own listing (delete it instead)
- `404` — You are not on this team

---

## 8. Contributor Profile

### GET /startup-hub/contributor-profile/me

🔒 Bearer Token

Get your contributor profile. Returns `null` if you haven't started building one yet.

**Response `200`:**
```json
{
  "id": "uuid",
  "userId": "uuid",
  "displayName": "0xJane",
  "jobTitle": "Smart Contract Security Auditor",
  "coreCategory": "Security",
  "skills": ["Solidity", "Foundry"],
  "languages": ["English"],
  "experienceLevel": "Advanced",
  "school": "MIT",
  "portfolioUrl": "https://jane.dev",
  "githubUrl": "https://github.com/janedoe",
  "availability": "Open to Opportunities",
  "availableHours": 20,
  "socialLinks": { "twitter": "@0xjane" },
  "status": "DRAFT",
  "publishedAt": null,
  "createdAt": "2026-02-20T00:00:00.000Z",
  "updatedAt": "2026-05-01T00:00:00.000Z",
  "projects": [
    { "id": "uuid", "profileId": "uuid", "projectName": "Solstice DAO", "role": "Product Designer", "link": "https://solstice.xyz" }
  ],
  "achievements": [
    { "id": "uuid", "profileId": "uuid", "text": "Audited $50M+ in TVL across 6 protocols" }
  ],
  "certifications": [
    { "id": "uuid", "profileId": "uuid", "title": "Certified Blockchain Developer", "institute": "Blockchain Council" }
  ],
  "completionPercent": 70
}
```

---

### PATCH /startup-hub/contributor-profile/me

🔒 Bearer Token

Create or update your contributor profile (upsert). Defaults to `DRAFT` status — pass `status: PUBLISHED` to make it discoverable.

> `projects`, `achievements`, `certifications`, when included in the body, **fully replace** the existing collection for that field — omit a field to leave it unchanged, or pass `[]` to clear it.

**Body:**
```json
{
  "displayName": "0xJane",
  "jobTitle": "Smart Contract Security Auditor",
  "coreCategory": "Security",
  "skills": ["Solidity", "Foundry", "Slither"],
  "languages": ["English", "Hindi"],
  "experienceLevel": "Advanced",
  "school": "MIT",
  "portfolioUrl": "https://jane.dev",
  "githubUrl": "https://github.com/janedoe",
  "availability": "Open to Opportunities",
  "availableHours": 20,
  "socialLinks": { "twitter": "@0xjane" },
  "status": "PUBLISHED",
  "projects": [
    { "projectName": "Solstice DAO", "role": "Product Designer", "link": "https://solstice.xyz" }
  ],
  "achievements": ["Audited $50M+ in TVL across 6 protocols"],
  "certifications": [
    { "title": "Certified Blockchain Developer", "institute": "Blockchain Council" }
  ]
}
```

All fields optional. `availableHours` must be ≥ 0.

**Response `200`:** The full saved profile — same shape as `GET .../me`.

---

## 9. Interest & Connections

### POST /startup-hub/listings/:id/interest

🔒 Bearer Token

Express interest in a startup listing (as a contributor). Creates a `PENDING` connection to the listing owner, optionally tied to a specific role, and starts a conversation thread. Omit `roleId` for general collaboration interest.

**Body:**
```json
{
  "roleId": "uuid",
  "message": "I'd love to help build out the audit pipeline."
}
```

| Field | Type | Required | Description |
|---|---|---|---|
| `roleId` | uuid | No | Specific role; omit for general interest |
| `message` | string | No | Max 2000 characters |

**Response `200`:** The created `StartupInterest`.
```json
{
  "id": "uuid",
  "listingId": "uuid",
  "roleId": "uuid",
  "contributorId": "uuid",
  "initiatedBy": "CONTRIBUTOR",
  "status": "PENDING",
  "message": "I'd love to help build out the audit pipeline.",
  "conversationId": "uuid",
  "respondedAt": null,
  "createdAt": "2026-05-10T12:00:00.000Z",
  "updatedAt": "2026-05-10T12:00:00.000Z"
}
```

**Error Responses:**
- `400` — Listing not published, own listing, or you already have a pending request for this listing
- `404` — Role not found (if `roleId` given)

---

### POST /startup-hub/listings/:id/outreach

🔒 Bearer Token — owner only

Reach out to a contributor about a listing. Creates a `PENDING` connection initiated by the owner, and starts a conversation thread.

**Body:**
```json
{
  "contributorId": "uuid",
  "roleId": "uuid",
  "message": "We'd love to have you as our smart contract engineer."
}
```

| Field | Type | Required | Description |
|---|---|---|---|
| `contributorId` | uuid | Yes | UUID of the contributor being reached out to |
| `roleId` | uuid | No | Role you're inviting them to fill |
| `message` | string | No | Max 2000 characters |

**Response `200`:** The created `StartupInterest` (same shape as above, `initiatedBy: "OWNER"`).

**Error Responses:**
- `400` — You cannot reach out to yourself
- `403` — Not the listing owner
- `404` — Role not found (if `roleId` given) / Contributor not found

---

### GET /startup-hub/connections

🔒 Bearer Token

Every interest you've sent or received, across your listings and your contributor profile (only `PENDING`/`ACCEPTED` connections are included).

**Query params:**

| Param | Type | Description |
|---|---|---|
| `page` / `limit` | integer | Standard pagination |
| `filter` | string | `all` (default) \| `pending` (awaiting your response) \| `sent` (awaiting theirs) \| `connected` |
| `search` | string | Matches counterpart name or listing name |
| `sortBy` | string | `newest` (default) \| `oldest` \| `alphabetical` |

**Response `200`:**
```json
{
  "data": [
    {
      "id": "uuid",
      "status": "PENDING",
      "direction": "pending",
      "viewerIsOwner": true,
      "title": "0xLena",
      "subtitle": "Interested in Driftnet Protocol — Smart Contract Engineer",
      "snippet": "Hi Reo, I've shipped two DeFi mainnet launches and would love to help with...",
      "tag": "PENDING",
      "actionType": "PENDING_RECEIVED",
      "counterpart": {
        "id": "uuid",
        "name": "0xLena",
        "avatarKey": "avatars/lena.jpg",
        "contributorProfileId": "profile-uuid"
      },
      "listing": { "id": "uuid", "name": "Driftnet Protocol" },
      "role": { "id": "uuid", "title": "Smart Contract Engineer" },
      "roleTitle": "Smart Contract Engineer",
      "message": "Hi Reo, I've shipped two DeFi mainnet launches...",
      "conversationId": "uuid",
      "createdAt": "2026-05-10T12:00:00.000Z",
      "lastMessageAt": "2026-05-10T12:00:00.000Z",
      "respondedAt": null
    }
  ],
  "meta": { "page": 1, "limit": 12, "total": 4, "totalPages": 1 },
  "counts": { "all": 4, "pending": 1, "sent": 2, "connected": 1 }
}
```

> `direction` is computed relative to the viewer: `"pending"` means the connection is awaiting the viewer's response, `"sent"` means the viewer is waiting on the counterpart, `"connected"` means `status: ACCEPTED`. `actionType` is one of `PENDING_RECEIVED` (actions: View Profile, Decline, Accept), `PENDING_SENT` (actions: View Profile, Withdraw Request), `CONNECTED_MEMBER` (action: View Listing), or `CONNECTED_OWNER` (action: View Profile). `counts` reflects your overall totals.

---

### GET /startup-hub/connections/:id

🔒 Bearer Token

Get detailed information for a single connection, including the complete conversation message thread for in-line card expansion.

**Response `200`:** Same as connection item above, plus `messages`:
```json
{
  "id": "uuid",
  "title": "0xLena",
  "subtitle": "Interested in Driftnet Protocol — Smart Contract Engineer",
  "actionType": "PENDING_RECEIVED",
  "...": "...",
  "messages": [
    {
      "id": "msg-uuid-1",
      "senderId": "user-uuid",
      "senderName": "0xLena",
      "isMe": false,
      "body": "Hi Reo, I've shipped two DeFi mainnet launches and would love to help...",
      "createdAt": "2026-05-10T12:00:00.000Z"
    }
  ]
}
```

---

### POST /startup-hub/connections/:id/messages

🔒 Bearer Token

Send an in-line reply or message in the connection conversation thread.

**Request Body:**
```json
{
  "body": "Hi 0xLena, thanks for reaching out! We'd love to see your code samples."
}
```

**Response `201`:**
```json
{
  "id": "msg-uuid-2",
  "conversationId": "uuid",
  "senderId": "your-user-id",
  "body": "Hi 0xLena, thanks for reaching out! We'd love to see your code samples.",
  "createdAt": "2026-05-10T12:30:00.000Z"
}
```

**Error Responses:**
- `403` — You are not a participant in this connection
- `404` — Connection not found

---

### PATCH /startup-hub/connections/:id/accept

🔒 Bearer Token

Accept a pending connection. Also adds the contributor to the listing's team (creates/updates a `StartupTeamMember`, using the connection's role title if set).

**Response `200`:**
```json
{ "message": "Connection accepted" }
```

**Error Responses:**
- `400` — Only pending requests can be responded to
- `403` — You are not authorized to respond to this request
- `404` — Connection not found

---

### PATCH /startup-hub/connections/:id/decline

🔒 Bearer Token

**Response `200`:**
```json
{ "message": "Connection declined" }
```

**Error Responses:**
- `400` — Only pending requests can be responded to
- `403` — You are not authorized to respond to this request
- `404` — Connection not found

---

### PATCH /startup-hub/connections/:id/withdraw

🔒 Bearer Token

Withdraw a connection request you sent. Only the original sender can withdraw, and only while it is still `PENDING`.

**Response `200`:**
```json
{ "message": "Request withdrawn" }
```

**Error Responses:**
- `400` — Only pending requests can be withdrawn
- `403` — Only the person who sent this request can withdraw it
- `404` — Connection not found

---

## Error Responses

| Status | Meaning |
|---|---|
| `400` | Validation error or bad request (e.g. duplicate application, invalid transition) |
| `401` | Missing or invalid access token |
| `403` | Authenticated but not the listing owner / not authorized for this action |
| `404` | Resource not found (listing, role, team member, connection, contributor) |
