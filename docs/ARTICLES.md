# Articles & News API Documentation

Base path: `/api/v1`

The Articles module is the consolidated content platform for long-form content — standard articles, news, insights, project updates, tutorials, events, and more.

---

## Table of Contents

- [Content Types](#content-types)
- [Post Status](#post-status)
- [Article Visibility](#article-visibility)
- [Endpoints](#endpoints)
  - [Create Article](#create-article)
  - [List Articles](#list-articles)
  - [Get Article](#get-article)
  - [Update Article](#update-article)
  - [Delete Article](#delete-article)
  - [Track View](#track-view)
  - [Toggle Like](#toggle-like)
  - [Toggle Save (Bookmark)](#toggle-save-bookmark)
  - [Record Read Session](#record-read-session)
  - [List Categories](#list-categories)
  - [Comments](#comments)
  - [Toggle Comments](#toggle-comments)
- [Scheduling](#scheduling)
- [Comment Moderation](#comment-moderation)
- [Permissions](#permissions)

---

## Content Types

| Type | Description |
|------|-------------|
| `ARTICLE` | Standard long-form content |
| `NEWS` | Latest Web3 ecosystem updates |
| `INSIGHT` | Research-oriented or analytical content |
| `PROJECT_UPDATE` | Project-specific announcements |
| `TOKENOMICS` | Token economics and distribution content |
| `TECHNOLOGY` | Deep dives into blockchain tech and protocols |
| `COMMUNITY` | Community-focused news and announcements |
| `ANNOUNCEMENT` | Official project announcements |
| `TUTORIAL` | Step-by-step guides and educational content |
| `EVENT` | Virtual or physical event information |

---

## Post Status

| Status | Description |
|--------|-------------|
| `DRAFT` | Saved but not publicly visible |
| `PENDING_REVIEW` | Submitted and awaiting editorial review before it can be published |
| `PUBLISHED` | Live and visible in public listings |
| `SCHEDULED` | Will become live at `scheduledAt` |

Whenever an article's `status` transitions to `PUBLISHED` (on create or update), the author is notified automatically: a system message ("Article Published") is sent via the messaging service and an `ARTICLE_PUBLISHED` notification is fired with the article ID.

---

## Article Visibility

| Visibility | Description |
|------------|-------------|
| `PUBLIC` | Default. Visible to everyone in public listings and search |
| `UNLISTED` | Viewable via direct link but excluded from public listings |
| `PRIVATE` | Only visible to the author and Admins |

---

## Endpoints

### Create Article

**`POST /articles`** — 🔒 Requires Bearer Token (PUBLISHER, PROJECT_OWNER, or ADMIN)

Creates a new article, news post, insight, or event.

> **Permissions note:** the PUBLISHER role is required (and permitted) to create, update, and delete articles. This was previously restricted to PROJECT_OWNER and ADMIN only, which meant publishers could not manage their own articles — that has been fixed; see [Permissions](#permissions) below.

**Request Body:**
```json
{
  "title": "Ethereum's Next Upgrade: The Verge",
  "content": "Full article content — supports HTML or Markdown...",
  "type": "NEWS",
  "summary": "Everything you need to know about the upcoming upgrade.",
  "status": "PUBLISHED",
  "categoryId": "uuid",
  "tags": ["ethereum", "scaling", "roadmap"],
  "source": "Original",
  "visibility": "PUBLIC",
  "coverImageKey": "articles/the-verge-eth.jpg",
  "commentsEnabled": true,
  "allowCommentLinks": false,
  "moderateBeforePublish": false,
  "scheduledAt": null
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `title` | string | Yes | Article title. Max 250 characters |
| `content` | string | Yes | Rich text or HTML body |
| `type` | `ArticleType` | No | Defaults to `ARTICLE` |
| `summary` | string | No | Short preview text for cards and feeds |
| `status` | `PostStatus` | No | Defaults to `DRAFT` |
| `categoryId` | string (UUID) | No | Links to a valid article category |
| `tags` | string[] | No | Array of tag strings |
| `source` | string | No | Original source of the content, e.g. `"Original"` or `"Coindesk"` |
| `visibility` | `ArticleVisibility` | No | Who can view the published article. Defaults to `PUBLIC` |
| `coverImageKey` | string | No | S3 storage key for the cover image |
| `commentsEnabled` | boolean | No | Defaults to `true` |
| `allowCommentLinks` | boolean | No | Allow links inside comments on this article. Defaults to `false`. When `false`, comments containing a link are auto-flagged as spam (see [Comment Moderation](#comment-moderation)) |
| `moderateBeforePublish` | boolean | No | If `true`, comments require approval before they are visible |
| `scheduledAt` | datetime | Conditional | Required when `status` is `SCHEDULED` |

**Response `201`:**
```json
{
  "id": "uuid",
  "title": "Ethereum's Next Upgrade: The Verge",
  "slug": "ethereums-next-upgrade-the-verge",
  "type": "NEWS",
  "status": "PUBLISHED",
  "visibility": "PUBLIC",
  "source": "Original",
  "viewCount": 0,
  "likesCount": 0,
  "commentsEnabled": true,
  "allowCommentLinks": false,
  "createdAt": "2026-01-01T00:00:00.000Z",
  "author": {
    "id": "uuid",
    "profile": { "firstName": "Jane", "lastName": "Doe" }
  }
}
```

**Error responses:**
- `400` — Validation error (e.g. missing title, invalid scheduledAt)
- `401` — Unauthorized
- `403` — Insufficient role

---

### List Articles

**`GET /articles`** — Public

Returns a paginated list of published articles.

**Query Parameters:**

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `page` | number | `1` | Page number |
| `limit` | number | `12` | Items per page |
| `type` | `ArticleType` | — | Filter by content type (e.g. `NEWS`, `EVENT`) |
| `categoryId` | string | — | Filter by category UUID |
| `authorId` | string | — | Filter by author UUID |
| `search` | string | — | Full-text search in title and content |
| `sort` | string | `createdAt` | Sort field (`createdAt`, `viewCount`, `likesCount`) |
| `order` | string | `desc` | Sort direction (`asc`, `desc`) |

**Response `200`:**
```json
{
  "data": [ ... ],
  "meta": { "page": 1, "limit": 12, "total": 100, "totalPages": 9 }
}
```

---

### Get Article

**`GET /articles/:id`** — Public

Returns the full detail of a single article.

**Response `200`:** Full article object with author profile, category, tags, comment count, like count, and view count.

**Error responses:**
- `404` — Article not found

---

### Update Article

**`PATCH /articles/:id`** — 🔒 Requires Bearer Token (PUBLISHER, PROJECT_OWNER, or ADMIN; must be the article's author, or an Admin)

Partially updates an article. Only the article's author or an Admin can edit it. All fields are optional. Supports the same fields as [Create Article](#create-article), including `source`, `visibility`, and `allowCommentLinks`.

Updating `status` to `PUBLISHED` triggers the same author notification described under [Post Status](#post-status) (system message + `ARTICLE_PUBLISHED` notification), regardless of the article's previous status.

**Request Body** (all fields optional):
```json
{
  "title": "Updated Title",
  "content": "Updated content...",
  "status": "PUBLISHED",
  "tags": ["updated", "tags"],
  "source": "Coindesk",
  "visibility": "UNLISTED",
  "allowCommentLinks": true,
  "coverImageKey": "articles/new-cover.jpg"
}
```

**Error responses:**
- `400` — Validation error
- `401` — Unauthorized
- `403` — Not the article owner
- `404` — Article not found

---

### Delete Article

**`DELETE /articles/:id`** — 🔒 Requires Bearer Token (PUBLISHER, PROJECT_OWNER, or ADMIN; must be the article's author, or an Admin)

Soft-deletes an article (sets `deletedAt`). The article will no longer appear in public listings.

**Response `200`:**
```json
{ "message": "Article deleted successfully" }
```

**Error responses:**
- `401` — Unauthorized
- `403` — Insufficient permissions
- `404` — Article not found

---

### Track View

**`POST /articles/:id/view`** — Public

Increments the view count for an article. Debounced per IP address per hour to prevent duplicate counting. Authenticated users are also deduplicated by user ID.

**Response `200`:**
```json
{ "viewCount": 142 }
```

**Error responses:**
- `404` — Article not found

---

### Toggle Like

**`POST /articles/:id/like`** — 🔒 Requires Bearer Token

Toggles the like status on an article for the authenticated user. If the user has already liked the article, the like is removed.

**Response `200`:**
```json
{ "liked": true, "likesCount": 58 }
```

**Error responses:**
- `401` — Unauthorized
- `404` — Article not found

---

### Toggle Save (Bookmark)

**`POST /articles/:id/save`** — 🔒 Requires Bearer Token

Toggles the bookmark/save status on an article for the authenticated user. Calling it again on an already-saved article removes the bookmark.

**Response `200`:**
```json
{ "saved": true }
```

| Field | Description |
|-------|-------------|
| `saved` | `true` when the article was just saved; `false` when the bookmark was removed |

**Error responses:**
- `401` — Unauthorized
- `404` — Article not found

> Saved articles are retrievable from the **Saved Items** module (`GET /saved-items`). Publisher-side save counts appear in analytics under engagement breakdown.

---

### Record Read Session

**`POST /publisher/articles/:articleId/read`** — Public (no token required)

Records a client-side read session (time spent reading, scroll completion). Used to power the publisher analytics "Average Read Time" and "Completion %" KPIs.

Call this endpoint once per reading session — typically when the user closes the tab or navigates away. Pass the same `sessionId` for the full session; repeated submissions for the same `sessionId` are idempotent.

**Request Body:**
```json
{
  "sessionId": "client-generated-uuid",
  "readTimeSeconds": 142,
  "completionPct": 78
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `sessionId` | string | Yes | UUID generated on the client to deduplicate submissions |
| `readTimeSeconds` | integer | Yes | Seconds the user actively spent reading |
| `completionPct` | integer | Yes | Percentage (0–100) of the article the user scrolled through |

**Response `201`:**
```json
{ "recorded": true }
```

---

### List Categories

**`GET /articles/categories`** — Public

Returns all available article categories.

**Response `200`:**
```json
[
  { "id": "uuid", "name": "DeFi", "slug": "defi" },
  { "id": "uuid", "name": "Layer 2", "slug": "layer-2" }
]
```

---

## Comments

### List Comments

**`GET /articles/:id/comments`** — Public

Returns paginated threaded comments for an article. Top-level comments include nested `replies`.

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
      "body": "Great article!",
      "createdAt": "2026-01-01T00:00:00.000Z",
      "author": { "profile": { "firstName": "John", "lastName": "Doe" } },
      "replies": [
        {
          "id": "uuid",
          "body": "Thanks!",
          "parentId": "uuid",
          "author": { "profile": { "firstName": "Jane" } }
        }
      ]
    }
  ],
  "meta": { "page": 1, "limit": 20, "total": 45 }
}
```

---

### Post Comment

**`POST /articles/:id/comments`** — 🔒 Requires Bearer Token

Posts a comment on an article. Supports threaded replies via `parentId`.

**Request Body:**
```json
{
  "body": "This is a great article!",
  "parentId": "uuid"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `body` | string | Yes | Comment text |
| `parentId` | string (UUID) | No | Parent comment UUID for threaded replies |

**Response `201`:** The created comment object.

Every submitted comment is run through a lightweight spam heuristic before it's saved (see [Comment Moderation](#comment-moderation) for details). Comments that pass are set to `PENDING` or `APPROVED` depending on the article's `moderateBeforePublish` setting; comments that trip the heuristic are set to `FLAGGED` automatically.

When a new, non-spam comment is posted by someone other than the article's author, the author receives a `NEW_COMMENT_RECEIVED` notification. Flagged (likely spam) comments and self-comments do not trigger a notification.

**Error responses:**
- `400` — Validation error (empty body)
- `401` — Unauthorized
- `403` — Comments are disabled for this article
- `404` — Article not found or parent comment not found

---

### Toggle Comments

**`PATCH /articles/:id/comments-toggle`** — 🔒 Requires Bearer Token (Author or ADMIN)

Enables or disables comments on an article.

**Response `200`:**
```json
{ "commentsEnabled": false }
```

**Error responses:**
- `401` — Unauthorized
- `403` — Insufficient permissions
- `404` — Article not found

---

## Scheduling

To schedule a post for a future publication date:
1. Set `status` to `SCHEDULED`.
2. Provide a valid future datetime in `scheduledAt`.
3. The article will not appear in public listings until the scheduled time has passed.
4. A background job checks for scheduled articles every minute and publishes them automatically.

---

## Comment Moderation

When `moderateBeforePublish` is `true` on an article:
- Newly submitted comments get a `PENDING` status.
- Pending comments are **not visible** to other users.
- The article author or an Admin must approve comments via the admin dashboard.

### Automatic Spam Flagging

Every comment is additionally checked by a lightweight heuristic (`_detectLikelySpam`) at creation time — it is a simple keyword/pattern match, not an ML/AI model. A comment is auto-flagged when:
- It contains a link (`http(s)://`, `www.`, `bit.ly/`, `tinyurl.com/`) **and** the article's `allowCommentLinks` is `false`, or
- It contains one of a set of common spam phrases (e.g. `"free tokens"`, `"airdrop now"`, `"claim now"`, `"click here"`, `"guaranteed profit"`, `"double your"`, `"dm me"`), or
- It contains a link at all, even if not otherwise matched.

When triggered, the comment is created with:
- `status: "FLAGGED"`
- `flagReason` set to a human-readable explanation (e.g. `"Auto-flagged: contains a link, which isn't allowed on this article"`)
- `moderatedById` left `null` — this distinguishes an automatic spam flag from a comment a human moderator manually flagged.

Flagged comments do not trigger a `NEW_COMMENT_RECEIVED` notification to the article author, and are not visible to other users until reviewed. Articles that want to allow links in comments can opt in via `allowCommentLinks: true` on create/update.

---

## Permissions

| Action | Allowed roles |
|--------|---------------|
| Create article (`POST /articles`) | PUBLISHER, PROJECT_OWNER, ADMIN |
| Update article (`PATCH /articles/:id`) | PUBLISHER, PROJECT_OWNER, ADMIN — and must be the article's author, or ADMIN |
| Delete article (`DELETE /articles/:id`) | PUBLISHER, PROJECT_OWNER, ADMIN — and must be the article's author, or ADMIN |

**Fix:** create/update/delete previously only allowed PROJECT_OWNER and ADMIN, which meant publishers could not manage articles they authored. PUBLISHER has been added to all three endpoints' allowed roles.
