# Publisher Dashboard API

Base path: `/api/v1`  
Controller prefix: `/publisher`  
Authentication: Bearer Token required (unless marked 🌐 Public)  
Required role: `PUBLISHER` or `ADMIN` (unless marked 🌐 Public)

---

## Overview

The Publisher module powers every tab of the publisher dashboard. It is organized into:

1. [Dashboard Overview](#1-dashboard-overview)
2. [Verification](#2-verification)
3. [Public Profile](#3-public-profile)
4. [Articles Management](#4-articles-management)
5. [Analytics](#5-analytics)
6. [Followers](#6-followers)
7. [Participations](#7-participations)
8. [Comments Moderation](#8-comments-moderation)
9. [Publisher Settings](#9-publisher-settings)

> **Shared tabs** (Messages, Notifications bell, Account & Security, Wallet, Preferences, Integrations, Appearance, Danger Zone) are served by existing modules:
> - Messages → `/api/v1/messages` — see [MESSAGING.md](./MESSAGING.md)
> - Notifications → `/api/v1/notifications` — see [NOTIFICATIONS.md](./NOTIFICATIONS.md)
> - Shared settings tabs → `/api/v1/settings` — see [SETTINGS.md](./SETTINGS.md)

---

## 1. Dashboard Overview

### GET /publisher/dashboard/overview

🔒 Bearer Token | Role: PUBLISHER, ADMIN

Returns KPI cards, activity timeline, recent articles, top-performing articles, recent program participation, and verification status.

**Response `200`:**
```json
{
  "kpis": {
    "articles": {
      "thisMonth": 4,
      "lastMonth": 3,
      "total": 42
    },
    "readerReach": 1284,
    "totalPostsPublished": 42,
    "totalComments": 312,
    "activeApplications": 2
  },
  "recentActivities": [
    {
      "id": "uuid",
      "type": "ARTICLE_PUBLISHED",
      "title": "Published 'Understanding zkEVM'",
      "description": null,
      "metadata": { "articleId": "uuid", "slug": "understanding-zkevm" },
      "createdAt": "2026-05-16T10:00:00.000Z"
    }
  ],
  "recentArticles": [
    {
      "id": "uuid",
      "title": "Understanding zkEVM",
      "slug": "understanding-zkevm",
      "status": "PUBLISHED",
      "viewCount": 540,
      "likesCount": 31,
      "publishedAt": "2026-05-14T09:00:00.000Z",
      "createdAt": "2026-05-14T08:00:00.000Z",
      "category": { "name": "Technology", "slug": "technology" }
    }
  ],
  "topArticles": [
    {
      "id": "uuid",
      "title": "Understanding zkEVM",
      "slug": "understanding-zkevm",
      "totalViews": 540,
      "monthlyViews": 320,
      "totalComments": 18,
      "likes": 31,
      "publishedAt": "2026-05-14T09:00:00.000Z"
    }
  ],
  "programParticipation": [
    {
      "id": "uuid",
      "programId": "uuid",
      "title": "Web3 Africa Ambassador Program",
      "slug": "web3-africa-ambassador",
      "status": "ACCEPTED",
      "appliedAt": "2026-03-28T12:00:00.000Z"
    }
  ],
  "verification": {
    "status": "PENDING",
    "appliedAt": "2026-05-10T08:00:00.000Z",
    "reviewedAt": null
  }
}
```

**KPI field guide:**

| Field | Description |
|---|---|
| `articles.thisMonth` | Articles created during the current calendar month |
| `articles.lastMonth` | Articles created during the previous calendar month |
| `articles.total` | All-time published article count |
| `readerReach` | Total distinct unique readers (deduped by IP) across all articles |
| `totalPostsPublished` | Same as `articles.total` |
| `totalComments` | Total (non-deleted) comments across all of the publisher's articles |
| `activeApplications` | Open ambassador/program applications (status: pending or accepted) |

**`programParticipation`** — the 5 most recent ambassador program applications, each with a UI-facing `status` label derived the same way as the [Participations](#7-participations) tab: `IN-REVIEW` (pending), `ACCEPTED`, `REJECTED`, or `WITHDRAWN`.

**`verification`** — the publisher's current verification state. `status` is one of `VERIFIED`, `PENDING`, `REJECTED`, or `NOT_APPLIED`. See [Verification](#2-verification) for the dedicated endpoints.

---

## 2. Verification

### GET /publisher/verification

🔒 Bearer Token | Role: PUBLISHER, ADMIN

Returns whether the publisher is verified, has an application pending review, was rejected, or has not applied yet.

**Response `200`** (verified):
```json
{ "status": "VERIFIED", "appliedAt": null, "reviewedAt": null }
```

**Response `200`** (pending):
```json
{
  "status": "PENDING",
  "appliedAt": "2026-05-10T08:00:00.000Z",
  "reviewedAt": null,
  "rejectReason": null
}
```

**Response `200`** (rejected):
```json
{
  "status": "REJECTED",
  "appliedAt": "2026-04-01T08:00:00.000Z",
  "reviewedAt": "2026-04-05T09:00:00.000Z",
  "rejectReason": "Insufficient published work to verify authorship"
}
```

**Response `200`** (never applied):
```json
{ "status": "NOT_APPLIED", "appliedAt": null, "reviewedAt": null }
```

---

### POST /publisher/verification/apply

🔒 Bearer Token | Role: PUBLISHER, ADMIN

Submits a verification request for admin review. Fails with `400` if the publisher is already verified or already has a request pending review.

**Body:**
```json
{ "note": "I publish weekly DeFi research and have 5 years of on-chain analysis experience." }
```

| Field | Type | Required | Description |
|---|---|---|---|
| `note` | string | No | Optional note supporting the verification request |

**Response `201`:** The created verification request record.
```json
{
  "id": "uuid",
  "userId": "uuid",
  "status": "PENDING",
  "note": "I publish weekly DeFi research and have 5 years of on-chain analysis experience.",
  "reviewedAt": null,
  "rejectReason": null,
  "createdAt": "2026-05-10T08:00:00.000Z"
}
```

> Admin review of verification requests is documented in [ADMIN.md](./ADMIN.md).

---

## 3. Public Profile

### GET /publisher/profile/:username

🌐 Public (optional Bearer Token — affects `isFollowing` and privacy bypass)

Returns a publisher's public-facing profile. Respects `publicProfile` privacy setting.

**Path params:** `username` — the publisher's username

**Response `200`:**
```json
{
  "id": "uuid",
  "username": "yusuf_web3",
  "displayName": "Yusuf Abdulahi",
  "firstName": "Yusuf",
  "lastName": "Abdulahi",
  "bio": "Web3 developer and DeFi researcher.",
  "location": "Lagos, Nigeria",
  "avatarKey": "avatars/uuid.jpg",
  "publisherTitle": "Senior DeFi Analyst",
  "tagline": "Making on-chain data make sense.",
  "expertiseFocus": ["DeFi", "Layer 2", "zkEVM"],
  "twitter": "@yusuf_web3",
  "linkedin": "https://linkedin.com/in/yusuf",
  "website": "https://yusuf.dev",
  "walletAddress": "0x71C7...",
  "role": "PUBLISHER",
  "isVerified": true,
  "displayAsVerified": true,
  "joinedAt": "2025-01-15T00:00:00.000Z",
  "stats": {
    "publications": 42,
    "followers": 830,
    "following": 12,
    "researchReports": 5,
    "contributions": 3
  },
  "badges": [
    { "badgeType": "VERIFIED_PUBLISHER", "awardedAt": "2025-03-01T00:00:00.000Z" },
    { "badgeType": "TOP_CONTRIBUTOR", "awardedAt": "2025-06-15T00:00:00.000Z" }
  ],
  "wallets": [
    { "walletAddress": "0x71C7...", "walletType": "METAMASK", "isPrimary": true }
  ],
  "publishedContent": [
    {
      "id": "uuid",
      "type": "Article",
      "title": "Understanding zkEVM",
      "slug": "understanding-zkevm",
      "views": 540,
      "publishedAt": "2026-05-14T09:00:00.000Z"
    },
    {
      "id": "uuid",
      "type": "Research Paper",
      "title": "State of Layer 2 Q2 2026",
      "slug": null,
      "views": 210,
      "publishedAt": "2026-04-20T00:00:00.000Z"
    }
  ],
  "web3Authority": [
    { "label": "Verified Web3 Publisher", "achieved": true },
    { "label": "On-chain identity confirmed", "achieved": true },
    { "label": "Contributor to ecosystem research", "achieved": true },
    { "label": "Published multi-network reports", "achieved": true }
  ],
  "activityTimeline": [
    {
      "id": "uuid",
      "type": "ARTICLE_PUBLISHED",
      "title": "Published 'Understanding zkEVM'",
      "createdAt": "2026-05-14T09:00:00.000Z"
    }
  ],
  "isFollowing": false
}
```

> `wallets` is only included when the publisher has `displayWallet: true`. `walletAddress` (the primary wallet) is also gated by `displayWallet` and is `null` otherwise.  
> `activityTimeline` is only included when `showActivityHistory: true`.  
> `publisherTitle`, `tagline`, and `expertiseFocus` are free-text profile fields the publisher sets themselves (see [SETTINGS.md](./SETTINGS.md)).  
> `publishedContent` merges the publisher's 10 most recent published articles and research papers, sorted by publish date.  
> `web3Authority` is a fixed checklist of trust signals: verification status, a connected wallet, at least one accepted ambassador program participation, and at least one published research paper.

---

### POST /publisher/profile/:username/follow

🔒 Bearer Token | Role: any authenticated user

Toggles follow/unfollow. Automatically logs a `FOLLOWER_MILESTONE` activity when milestones (10, 50, 100, 500, 1000, 5000, 10000) are hit.

**Response `200`:**
```json
{ "following": true }
```

---

## 4. Articles Management

### GET /publisher/articles

🔒 Bearer Token | Role: PUBLISHER, ADMIN

Lists all articles owned by the authenticated publisher with search and status filtering.

**Query params:**

| Param | Type | Values | Description |
|---|---|---|---|
| `search` | string | any | Filter by title or summary |
| `status` | string | `DRAFT`, `PENDING_REVIEW`, `PUBLISHED`, `SCHEDULED` | Filter by status |
| `page` | integer | ≥1 | Page number (default: 1) |
| `limit` | integer | 1–50 | Results per page (default: 20) |

**Response `200`:**
```json
{
  "data": [
    {
      "id": "uuid",
      "title": "Understanding zkEVM",
      "slug": "understanding-zkevm",
      "status": "PUBLISHED",
      "viewCount": 540,
      "likesCount": 31,
      "publishedAt": "2026-05-14T09:00:00.000Z",
      "category": { "name": "Technology", "slug": "technology" },
      "_count": { "comments": 18, "likes": 31, "views": 540 }
    }
  ],
  "meta": { "page": 1, "limit": 20, "total": 42, "totalPages": 3 }
}
```

> For creating, updating, and deleting articles use the main `/articles` endpoints — see [ARTICLES.md](./ARTICLES.md).

---

## 5. Analytics

All analytics endpoints accept a `period` query param: `7d`, `30d` (default), `90d`, `12m`, except [`GET /publisher/analytics/insights`](#get-publisheranalyticsinsights), which is not period-scoped.

---

### GET /publisher/analytics

🔒 Bearer Token | Role: PUBLISHER, ADMIN

Returns top-level KPIs with period-over-period change percentages.

**Response `200`:**
```json
{
  "totalReads": { "value": 4820, "change": 12 },
  "uniqueReads": { "value": 3210, "change": 8 },
  "engagement": { "value": 540, "change": -3 },
  "avgReadTime": {
    "seconds": 187,
    "formatted": "3m 7s",
    "change": 5
  }
}
```

> `change` is a percentage vs the previous equivalent period. `null` means not enough history to calculate.

---

### GET /publisher/analytics/reads-over-time

🔒 Bearer Token | Role: PUBLISHER, ADMIN

Daily reads chart data. Each entry is one calendar day.

**Response `200`:**
```json
{
  "data": [
    { "date": "2026-05-01", "reads": 142, "uniqueReads": 98 },
    { "date": "2026-05-02", "reads": 207, "uniqueReads": 155 }
  ]
}
```

---

### GET /publisher/analytics/content-insights

🔒 Bearer Token | Role: PUBLISHER, ADMIN

Per-article breakdown of performance metrics for the selected period.

**Response `200`:**
```json
{
  "data": [
    {
      "id": "uuid",
      "title": "Understanding zkEVM",
      "slug": "understanding-zkevm",
      "publishedAt": "2026-05-14T09:00:00.000Z",
      "totalViews": 540,
      "periodViews": 320,
      "uniqueReaders": 280,
      "totalComments": 18,
      "totalLikes": 31,
      "avgReadTimeSec": 187,
      "avgReadTimeFormatted": "3m 7s",
      "avgCompletionPct": 64
    }
  ]
}
```

---

### GET /publisher/analytics/engagement

🔒 Bearer Token | Role: PUBLISHER, ADMIN

Engagement breakdown into comments, likes, saves, and shares.

**Response `200`:**
```json
{
  "comments": { "value": 312, "change": 7 },
  "likes": { "value": 198, "change": -2 },
  "saves": { "value": 87, "change": 14 },
  "shares": 43
}
```

---

### GET /publisher/analytics/insights

🔒 Bearer Token | Role: PUBLISHER, ADMIN

Returns short, computed text tips derived from the publisher's real performance data — e.g. which category outperforms their average, and which day of the week their posts do best on. Not period-scoped, and takes no query params. Returns an empty `insights` array when there isn't enough published content (fewer than 3 published articles) to produce a meaningful comparison.

**Response `200`:**
```json
{
  "insights": [
    {
      "type": "TOP_CATEGORY",
      "message": "Articles in Technology get 34% more reads than your average."
    },
    {
      "type": "BEST_PUBLISH_DAY",
      "message": "Posts published on Tuesday perform best for your audience."
    }
  ]
}
```

| `type` | Meaning |
|---|---|
| `TOP_CATEGORY` | The best-performing category beats the publisher's overall average view count by 5%+ |
| `BEST_PUBLISH_DAY` | The day of week with the highest average views among published articles |

---

### GET /publisher/analytics/top-articles

🔒 Bearer Token | Role: PUBLISHER, ADMIN

Top 10 articles ranked by all-time view count, with period-specific view count, saves, and a combined engagement score.

**Response `200`:**
```json
{
  "data": [
    {
      "id": "uuid",
      "title": "Understanding zkEVM",
      "slug": "understanding-zkevm",
      "publishedAt": "2026-05-14T09:00:00.000Z",
      "totalViews": 540,
      "periodViews": 320,
      "likes": 31,
      "comments": 18,
      "saves": 12,
      "engagement": 61
    }
  ]
}
```

> `engagement` = `likes + comments + saves`.

---

### POST /publisher/articles/:articleId/read

🌐 Public (no authentication required)

Called by the frontend when a reader finishes or leaves an article. Records read time and scroll completion percentage for analytics. Uses `sessionId` to deduplicate — a second call with the same `sessionId` updates the existing record.

**Body:**
```json
{
  "sessionId": "browser-session-fingerprint-abc123",
  "readTimeSeconds": 187,
  "completionPct": 64
}
```

**Response `200`:**
```json
{ "recorded": true }
```

---

## 6. Followers

### GET /publisher/followers

🔒 Bearer Token | Role: PUBLISHER, ADMIN

Paginated list of followers with full profile details and KPI summary. Each follower is annotated with an activity level and a "Top Fan" flag.

**Query params:**

| Param | Type | Values | Description |
|---|---|---|---|
| `search` | string | any | Filter by follower username, first name, or last name |
| `page` | integer | ≥1 | Page number |
| `limit` | integer | 1–50 | Results per page |

**Response `200`:**
```json
{
  "kpis": {
    "total": 830,
    "newThisMonth": 42,
    "newLastMonth": 37,
    "newToday": 3,
    "growth": 14,
    "engagementRate": 27
  },
  "data": [
    {
      "followedAt": "2026-05-10T14:00:00.000Z",
      "user": {
        "id": "uuid",
        "role": "INDIVIDUAL",
        "createdAt": "2025-06-01T00:00:00.000Z",
        "profile": {
          "firstName": "Ada",
          "lastName": "Osei",
          "username": "ada_defi",
          "avatarKey": "avatars/ada.jpg",
          "bio": "DeFi enthusiast",
          "location": "Accra, Ghana"
        }
      },
      "activityLevel": "HIGH",
      "isTopFan": true
    }
  ],
  "meta": { "page": 1, "limit": 20, "total": 830, "totalPages": 42 }
}
```

**KPI field guide:**

| Field | Description |
|---|---|
| `newToday` | Followers gained since midnight (server local time) |
| `engagementRate` | % of all followers who liked, commented, or saved one of the publisher's articles in the last 30 days |

**Per-follower field guide:**

| Field | Description |
|---|---|
| `activityLevel` | `HIGH` (5+ interactions in the last 30 days), `MEDIUM` (1–4), or `LOW` (0) |
| `isTopFan` | `true` when the follower has 10+ all-time interactions (likes + comments + saves) on the publisher's articles |

---

### GET /publisher/followers/interests

🔒 Bearer Token | Role: PUBLISHER, ADMIN

Infers audience interests from engagement-weighted article tags and categories. Useful for content planning.

**Response `200`:**
```json
{
  "topTags": [
    { "tag": "DeFi", "score": 8420 },
    { "tag": "Layer 2", "score": 6100 },
    { "tag": "zkEVM", "score": 5330 }
  ],
  "topCategories": [
    { "category": "Technology", "score": 12800 },
    { "category": "Insight", "score": 9400 }
  ]
}
```

> Score = sum of `(views + likes×2 + comments×3)` across articles tagged/categorized that way. `percentage` is that score's share of the total weighted engagement across all tags (or categories), rounded to the nearest whole number.

**`onChainAudience`** — share of followers who have at least one connected wallet:

```json
{
  "onChainAudience": {
    "verifiedCount": 610,
    "totalFollowers": 830,
    "verifiedPct": 73
  }
}
```

Full response shape:
```json
{
  "topTags": [
    { "tag": "DeFi", "score": 8420, "percentage": 42 },
    { "tag": "Layer 2", "score": 6100, "percentage": 30 },
    { "tag": "zkEVM", "score": 5330, "percentage": 28 }
  ],
  "topCategories": [
    { "category": "Technology", "score": 12800, "percentage": 58 },
    { "category": "Insight", "score": 9400, "percentage": 42 }
  ],
  "onChainAudience": {
    "verifiedCount": 610,
    "totalFollowers": 830,
    "verifiedPct": 73
  }
}
```

---

## 7. Participations

### GET /publisher/participations

🔒 Bearer Token | Role: PUBLISHER, ADMIN

Lists the publisher's ambassador program applications and airdrop/bounty/testnet participations, with header KPIs computed across all participations regardless of the active filter.

**Query params:**

| Param | Type | Values | Description |
|---|---|---|---|
| `status` | string | `active`, `completed`, `rejected` | Filter by participation status |
| `search` | string | any | Filter by program/airdrop title |
| `page` | integer | ≥1 | Page number |
| `limit` | integer | 1–50 | Results per page |

**Status mapping** (per-item `status`, derived from application status and program/airdrop end date):

| UI status | Covers |
|---|---|
| `IN-REVIEW` | Ambassador application still `pending` |
| `ACCEPTED` | Ambassador `accepted` with the program still running, or an active airdrop participation |
| `COMPLETED` | Ambassador `accepted` after the program ended, or an airdrop after its campaign ended |
| `REJECTED` | Ambassador application `rejected` |
| `WITHDRAWN` | Ambassador application withdrawn by the publisher |

**Filter mapping** (`status` query param → which items are included):

| Filter | Covers |
|---|---|
| `active` | Ambassador: `pending` or `accepted` + program still running. Airdrops: campaign end date in the future. |
| `completed` | Ambassador: `accepted` + program ended. Airdrops: campaign ended. |
| `rejected` | Ambassador: `rejected` or `withdrawn`. Airdrops: not applicable (excluded). |

**Response `200`:**
```json
{
  "kpis": {
    "active": 3,
    "rewards": [
      { "token": "USDC", "amount": 3500 },
      { "token": "ARB", "amount": 1200 }
    ]
  },
  "data": [
    {
      "id": "uuid",
      "type": "AMBASSADOR",
      "title": "Web3 Africa Ambassador Program",
      "slug": "web3-africa-ambassador",
      "category": "Ambassador",
      "status": "ACCEPTED",
      "startDate": "2026-04-01T00:00:00.000Z",
      "endDate": "2026-09-30T00:00:00.000Z",
      "reward": "500 USDC/month",
      "participatedAt": "2026-03-28T12:00:00.000Z"
    },
    {
      "id": "uuid",
      "type": "BOUNTY",
      "title": "Protocol Bug Bounty",
      "slug": "protocol-bug-bounty",
      "category": null,
      "status": "ACCEPTED",
      "startDate": "2026-05-01T00:00:00.000Z",
      "endDate": null,
      "reward": "Up to 10,000 USDC",
      "participatedAt": "2026-05-03T09:00:00.000Z"
    }
  ],
  "meta": { "page": 1, "limit": 20, "total": 5, "totalPages": 1 }
}
```

**`kpis` field guide:**

| Field | Description |
|---|---|
| `active` | Count of items currently `ACCEPTED` or `IN-REVIEW`, across all participations (not affected by the `status` filter) |
| `rewards` | Reward totals grouped by token/reward-type, summed across `ACCEPTED`/`COMPLETED` ambassador programs and airdrops with a fixed per-participant reward |

> `category` is the ambassador program's category (e.g. "Ambassador", "Content", "Community"); it is `null` for airdrop/bounty/testnet participations, which have no category field.

---

## 8. Comments Moderation

### GET /publisher/comments

🔒 Bearer Token | Role: PUBLISHER, ADMIN

All comments on the publisher's articles with commenter profile details and status counts for tab badges.

**Query params:**

| Param | Type | Values | Description |
|---|---|---|---|
| `status` | string | `PENDING`, `APPROVED`, `FLAGGED`, `SPAM` | Filter by comment status |
| `search` | string | any | Filter by comment body or commenter username |
| `page` | integer | ≥1 | |
| `limit` | integer | 1–50 | |

**Response `200`:**
```json
{
  "data": [
    {
      "id": "uuid",
      "body": "Great breakdown of zkEVM internals!",
      "status": "APPROVED",
      "flagReason": null,
      "flaggedByAi": false,
      "createdAt": "2026-05-15T11:20:00.000Z",
      "article": {
        "id": "uuid",
        "title": "Understanding zkEVM",
        "slug": "understanding-zkevm"
      },
      "user": {
        "id": "uuid",
        "profile": {
          "firstName": "Ada",
          "lastName": "Osei",
          "username": "ada_defi",
          "avatarKey": "avatars/ada.jpg"
        }
      }
    }
  ],
  "counts": {
    "pending": 14,
    "approved": 280,
    "flagged": 9,
    "spam": 9,
    "flaggedByAi": 6
  },
  "meta": { "page": 1, "limit": 20, "total": 312, "totalPages": 16 }
}
```

**Field guide:**

| Field | Description |
|---|---|
| `flaggedByAi` (per-comment) | `true` when the comment is `FLAGGED` and has not been moderated by a human (`moderatedById` is `null`) — i.e. it was auto-flagged by the spam heuristic rather than the publisher |
| `counts` | Status totals across all of the publisher's comments, unaffected by the current `status`/`search` filter — used to badge the moderation tabs |
| `counts.flaggedByAi` | Count of currently flagged comments that were auto-flagged rather than flagged by the publisher |

---

### PATCH /publisher/comments/:id/approve

🔒 Bearer Token | Role: PUBLISHER, ADMIN

Approves a pending or flagged comment. Sets `status: APPROVED`.

**Response `200`:** Updated comment object.

---

### PATCH /publisher/comments/:id/flag

🔒 Bearer Token | Role: PUBLISHER, ADMIN

Flags a comment for review. Sets `status: FLAGGED`.

**Body (optional):**
```json
{ "reason": "Contains misleading information" }
```

**Response `200`:** Updated comment object.

---

### PATCH /publisher/comments/:id/spam

🔒 Bearer Token | Role: PUBLISHER, ADMIN

Marks a comment as spam. Sets `status: SPAM`.

**Response `200`:** Updated comment object.

---

### DELETE /publisher/comments/:id

🔒 Bearer Token | Role: PUBLISHER, ADMIN

Soft-deletes a comment (sets `deletedAt`).

**Response `200`:**
```json
{ "message": "Comment deleted" }
```

---

## 9. Publisher Settings

The publisher dashboard has dedicated sub-tabs for settings beyond the shared individual settings. These are served at `/publisher/settings/*`.

For shared settings tabs (Profile, Account & Security, Wallet, Preferences, Integrations, Appearance, Danger Zone) → see [SETTINGS.md](./SETTINGS.md).

---

### Publishing References

#### GET /publisher/settings/publishing

🔒 Bearer Token | Role: PUBLISHER, ADMIN

**Response `200`:**
```json
{
  "displayAsVerified": true,
  "allowCollaborators": true,
  "autoPublishArticles": false
}
```

#### PATCH /publisher/settings/publishing

🔒 Bearer Token | Role: PUBLISHER, ADMIN

All fields optional.

**Body:**
```json
{
  "displayAsVerified": true,
  "allowCollaborators": false,
  "autoPublishArticles": true
}
```

| Field | Description |
|---|---|
| `displayAsVerified` | Show the "Verified Publisher" badge on your public profile |
| `allowCollaborators` | Let other publishers co-author articles with you |
| `autoPublishArticles` | Publish articles immediately without manual review |

---

### Privacy & Visibility

#### GET /publisher/settings/privacy

🔒 Bearer Token | Role: PUBLISHER, ADMIN

**Response `200`:**
```json
{
  "publicProfile": true,
  "displayWallet": false,
  "showActivityHistory": true,
  "showMetrics": true
}
```

#### PATCH /publisher/settings/privacy

🔒 Bearer Token | Role: PUBLISHER, ADMIN

All fields optional.

**Body:**
```json
{
  "publicProfile": true,
  "displayWallet": true,
  "showActivityHistory": false,
  "showMetrics": true
}
```

| Field | Description |
|---|---|
| `publicProfile` | Make your profile visible to anyone |
| `displayWallet` | Show connected wallet addresses on your public profile |
| `showActivityHistory` | Show your activity timeline on your public profile |
| `showMetrics` | Show article view/like counts publicly |

---

### Notification Preferences

#### GET /publisher/settings/notifications

🔒 Bearer Token | Role: PUBLISHER, ADMIN

**Response `200`:**
```json
{
  "contentEngagementAlerts": true,
  "platformAnnouncements": true,
  "collaborationInvitations": true,
  "approvedArticlesAlerts": true
}
```

#### PATCH /publisher/settings/notifications

🔒 Bearer Token | Role: PUBLISHER, ADMIN

All fields optional. Changes are mirrored into the `NotificationPreference` table so the shared notification system respects these toggles.

**Body:**
```json
{
  "contentEngagementAlerts": true,
  "platformAnnouncements": false,
  "collaborationInvitations": true,
  "approvedArticlesAlerts": true
}
```

| Field | Notification type |
|---|---|
| `contentEngagementAlerts` | Likes, comments, and shares on your articles |
| `platformAnnouncements` | Platform-wide updates and announcements |
| `collaborationInvitations` | Invitations to collaborate on projects or articles |
| `approvedArticlesAlerts` | Notifications when submitted articles are approved |

---

## Activity Types

Publisher activity timeline entries have the following `type` values:

| Type | Triggered by |
|---|---|
| `ARTICLE_PUBLISHED` | Publishing an article |
| `ARTICLE_FEATURED` | An article is featured by admins |
| `RESEARCH_PUBLISHED` | Publishing a research paper |
| `PROJECT_CONTRIBUTED` | Joining a project as contributor |
| `BADGE_EARNED` | Receiving a new badge |
| `MILESTONE_REACHED` | Reaching a content milestone |
| `COLLABORATION_JOINED` | Joining a collaboration |
| `FOLLOWER_MILESTONE` | Reaching 10/50/100/500/1000/5000/10000 followers |

---

## Badge Types

| Badge | Description |
|---|---|
| `VERIFIED_PUBLISHER` | Awarded by platform admin to verified publishers |
| `TOP_CONTRIBUTOR` | High volume of quality contributions |
| `TRENDING_AUTHOR` | Articles frequently appear in trending |
| `RESEARCH_PIONEER` | Notable research publications |
| `COMMUNITY_CHAMPION` | Strong community engagement |
| `EARLY_ADOPTER` | Joined the platform in its early days |
| `PROLIFIC_WRITER` | High article output |
| `ENGAGEMENT_EXPERT` | Exceptionally high engagement rate |

---

## Error Responses

| Status | Meaning |
|---|---|
| `401` | Missing or invalid access token |
| `403` | Authenticated but does not have PUBLISHER or ADMIN role |
| `404` | Resource not found (article, comment, profile) |
| `409` | Conflict (e.g. already following) |
