# Internal Messaging API

Base path: `/api/v1`  
Controller prefix: `/messages`  
Authentication: Bearer Token required on all endpoints

---

## Overview

The messaging module provides real-time conversation threads between platform users. Conversations are created automatically when users apply to jobs or ambassador programs, or manually via the compose flow. New messages are pushed to connected clients via WebSocket in real time.

Beyond user-to-user threads, the module also drives three kinds of platform-originated conversations: automated **System** notifications, **editorial review** threads tied to an article, and **account support** threads tied to a verification request. See [System & Platform Conversations](#system--platform-conversations) for details.

---

## Table of Contents

- [Conversations](#conversations)
  - [List Conversations](#list-conversations)
  - [Get Unread Count](#get-unread-count)
  - [List Messages in a Conversation](#list-messages-in-a-conversation)
  - [Send a Message](#send-a-message)
- [Compose](#compose)
  - [Search Recipient Contexts](#search-recipient-contexts)
  - [Compose and Send](#compose-and-send)
- [Drafts](#drafts)
  - [Save Draft](#save-draft)
  - [List Drafts](#list-drafts)
  - [Update Draft](#update-draft)
  - [Delete Draft](#delete-draft)
- [System & Platform Conversations](#system--platform-conversations)
- [WebSocket Events](#websocket-events)

---

## Conversations

### List Conversations

**`GET /messages`** — 🔒 Bearer Token

Returns all active conversations for the authenticated user, ordered by most recent message.

Each conversation now carries a `subject` and `category`, and — for platform-originated threads — a `linkedArticle` and/or `verificationStatus`. See [System & Platform Conversations](#system--platform-conversations) for what populates these and the possible `category` values (`SYSTEM_NOTIFICATION`, `EDITORIAL_REVIEW`, `ACCOUNT_SUPPORT`, or `null`/custom for regular user-to-user and compose threads).

**Response `200`:**
```json
[
  {
    "conversationId": "conv-uuid",
    "subject": "Article Review: How L2 Rollups Work",
    "category": "EDITORIAL_REVIEW",
    "linkedArticle": {
      "id": "article-uuid",
      "title": "How L2 Rollups Work",
      "slug": "how-l2-rollups-work"
    },
    "verificationStatus": null,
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
]
```

| Field | Type | Description |
|-------|------|-------------|
| `subject` | string \| null | Conversation subject line |
| `category` | string \| null | `SYSTEM_NOTIFICATION`, `EDITORIAL_REVIEW`, `ACCOUNT_SUPPORT`, or a custom/compose category |
| `linkedArticle` | object \| null | Present when the thread is an editorial review conversation linked to an article (`id`, `title`, `slug`) |
| `verificationStatus` | string \| null | Present when the thread is an account-support conversation linked to a verification request (the request's current status) |

---

### Get Unread Count

**`GET /messages/unread-count`** — 🔒 Bearer Token

Returns the total number of unread messages across all of the authenticated user's conversations.

**Response `200`:**
```json
{ "count": 5 }
```

---

### List Messages in a Conversation

**`GET /messages/:conversationId`** — 🔒 Bearer Token

Returns a paginated list of messages in the specified conversation thread. Automatically marks fetched messages as read.

**Path Parameters:**

| Param | Description |
|-------|-------------|
| `conversationId` | UUID of the conversation thread |

**Query Parameters:**

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `page` | number | `1` | Page number |
| `limit` | number | `20` | Messages per page |

**Response `200`:**
```json
{
  "conversation": {
    "subject": "Article Review: How L2 Rollups Work",
    "category": "EDITORIAL_REVIEW",
    "linkedArticle": {
      "id": "article-uuid",
      "title": "How L2 Rollups Work",
      "slug": "how-l2-rollups-work"
    },
    "verificationStatus": null
  },
  "data": [
    {
      "id": "msg-uuid",
      "body": "Hello, I'm interested in the position.",
      "senderId": "user-uuid",
      "isRead": true,
      "createdAt": "2026-05-14T10:00:00.000Z"
    }
  ],
  "meta": { "page": 1, "limit": 20, "total": 12, "totalPages": 1 }
}
```

The response now includes a top-level `conversation` object alongside the paginated `data`, carrying the same `subject`/`category`/`linkedArticle`/`verificationStatus` fields described in [List Conversations](#list-conversations).

**Error Responses:**
- `403` — You are not a participant in this conversation
- `404` — Conversation not found

---

### Send a Message

**`POST /messages/:conversationId`** — 🔒 Bearer Token

Sends a new message to the specified conversation. The message is also pushed to connected WebSocket clients in real time.

**Path Parameters:**

| Param | Description |
|-------|-------------|
| `conversationId` | UUID of the conversation thread |

**Request Body:**
```json
{
  "body": "Hey, are you still interested?"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `body` | string | Yes | Message text content |

**Response `201`:** The created message object.

Sending a message notifies every other participant in the conversation: `NEW_INTERNAL_MESSAGES` if this is the thread's first message, `MESSAGE_REPLIES` for any message after that. See [System & Platform Conversations](#system--platform-conversations).

**Error Responses:**
- `400` — Message body is required
- `403` — You are not a participant in this conversation
- `404` — Conversation not found

---

## Compose

The compose flow lets users initiate a new conversation tied to a platform activity they have participated in (a job application, airdrop participation, or ambassador application). The message is routed to the owner of that activity.

---

### Search Recipient Contexts

**`GET /messages/compose/recipients`** — 🔒 Bearer Token

Returns a list of activities the authenticated user has participated in to use as the context/recipient when composing a new message.

**Query Parameters:**

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `search` | string | No | Optional keyword to filter results by title |

**Response `200`:**
```json
[
  {
    "contextType": "JOB",
    "contextId": "job-uuid",
    "title": "Senior Smart Contract Engineer",
    "subtitle": "Decentralized Labs"
  },
  {
    "contextType": "AIRDROP",
    "contextId": "airdrop-uuid",
    "title": "LayerZero Season 2",
    "subtitle": "AIRDROP"
  },
  {
    "contextType": "AMBASSADOR",
    "contextId": "program-uuid",
    "title": "Web3Broadcast Ambassador Program 2026",
    "subtitle": "Ambassador Program"
  }
]
```

---

### Compose and Send

**`POST /messages/compose/send`** — 🔒 Bearer Token

Creates a new message to the owner of an activity the user participated in. Creates a conversation thread if one doesn't already exist; returns the existing one if it does.

**Request Body:**
```json
{
  "contextType": "JOB",
  "contextId": "job-uuid",
  "subject": "Question about the application process",
  "category": "Application Inquiry",
  "body": "Hi, I wanted to ask about the expected timeline for the screening stage."
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `contextType` | string | Yes | `JOB`, `AIRDROP`, or `AMBASSADOR` |
| `contextId` | string (UUID) | Yes | ID of the activity (job post, airdrop, or ambassador program) |
| `subject` | string | No | Optional message subject |
| `category` | string | No | Optional inquiry category (e.g. `"Application Inquiry"`) |
| `body` | string | Yes | Message text content |

**Response `201`:** The conversation object (created or existing), including the new message.

**Error Responses:**
- `404` — No participation found for the given context

---

## Drafts

Drafts allow users to save a partially composed message and return to it later.

---

### Save Draft

**`POST /messages/drafts`** — 🔒 Bearer Token

Saves a partially composed message as a draft. All fields are optional — call this with whatever has been filled in so far.

**Request Body:**
```json
{
  "contextType": "JOB",
  "contextId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "subject": "Question about the application process",
  "category": "Application Inquiry",
  "body": "Hi, I wanted to ask about the timeline for..."
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `contextType` | string | No | `JOB`, `AIRDROP`, or `AMBASSADOR` |
| `contextId` | string (UUID) | No | ID of the activity |
| `recipientId` | string (UUID) | No | Direct recipient user ID |
| `subject` | string | No | Draft subject line |
| `category` | string | No | Inquiry category |
| `body` | string | No | Draft message body |

**Response `201`:**
```json
{
  "id": "draft-uuid",
  "senderId": "user-uuid",
  "contextType": "JOB",
  "contextId": "job-uuid",
  "subject": "Question about the application process",
  "category": "Application Inquiry",
  "body": "Hi, I wanted to ask about the timeline for...",
  "createdAt": "2026-05-16T10:00:00.000Z",
  "updatedAt": "2026-05-16T10:00:00.000Z"
}
```

---

### List Drafts

**`GET /messages/drafts`** — 🔒 Bearer Token

Returns all non-deleted message drafts for the authenticated user.

**Query Parameters:**

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `page` | number | `1` | Page number |
| `limit` | number | `20` | Items per page |

**Response `200`:** Paginated list of draft objects.

---

### Update Draft

**`PUT /messages/drafts/:draftId`** — 🔒 Bearer Token

Updates an existing draft with new content. All fields are optional — only provided fields are updated.

**Path Parameters:**

| Param | Description |
|-------|-------------|
| `draftId` | UUID of the draft |

**Request Body:**
```json
{
  "subject": "Updated subject",
  "body": "Updated message body content..."
}
```

**Response `200`:** Updated draft object.

**Error Responses:**
- `404` — Draft not found

---

### Delete Draft

**`DELETE /messages/drafts/:draftId`** — 🔒 Bearer Token

Soft-deletes a draft message. The draft will no longer appear in list results.

**Path Parameters:**

| Param | Description |
|-------|-------------|
| `draftId` | UUID of the draft |

**Response `200`:**
```json
{ "message": "Draft deleted" }
```

**Error Responses:**
- `404` — Draft not found

---

## System & Platform Conversations

In addition to user-initiated threads, the messaging module models three kinds of platform-originated conversations. All of them are ordinary `Conversation`/`Message` rows and show up through the same `GET /messages` and `GET /messages/:conversationId` endpoints described above — there is no separate API surface for them.

### The System sender

A single reserved user, `System` (fixed id `00000000-0000-0000-0000-000000000001`, email `system@web3broadcast.internal`), represents the platform itself. It is created lazily on first use and can never be registered, logged into, or messaged into existence by a real user.

`sendSystemMessage(recipientId, subject, body)` sends an automated, one-way notice (e.g. "Article Published") from the System user to a recipient. It reuses a single persistent thread per recipient — the `category` is `SYSTEM_NOTIFICATION` — updating the thread's `subject` to reflect the latest event each time it's called, rather than spawning a new conversation per notice.

### Editorial review conversations

`postArticleReviewMessage(articleId, editorId, body)` lets an editor leave feedback on an article. It creates (or reuses) a conversation linked 1:1 to the `Article` via `Article.conversationId`, with `category` `EDITORIAL_REVIEW` and `subject` set to `Article Review: <article title>`. Participants are the editor and the article's author (deduplicated if they're the same user). Subsequent calls for the same article reuse the existing thread.

### Account support conversations

`postVerificationMessage(verificationRequestId, adminId, body)` lets an admin correspond with a user about their verification request. It creates (or reuses) a conversation linked 1:1 to the `VerificationRequest` via `VerificationRequest.conversationId`, with `category` `ACCOUNT_SUPPORT` and `subject` `Account Verification`. Participants are the admin and the request's owner (deduplicated if they're the same user).

Clients can detect these threads via the `category`, `linkedArticle`, and `verificationStatus` fields returned by `GET /messages` and `GET /messages/:conversationId` — e.g. `linkedArticle` is non-null for editorial review threads, and `verificationStatus` is non-null for account support threads.

### New-message notifications

Any message posted via `sendMessage` (`POST /messages/:conversationId`), `postArticleReviewMessage`, or `postVerificationMessage` triggers a notification to every other participant in the conversation:

- **`NEW_INTERNAL_MESSAGES`** — sent when the message is the first one in the thread.
- **`MESSAGE_REPLIES`** — sent for every message after the first.

The notification body is `"<sender display name>: <message preview>"`, truncated to 140 characters, and includes the `conversationId` in its payload. `sendSystemMessage` does not go through this path — System notices are push-only from the platform and are not expected to generate reply notifications back to the System user. Notification delivery failures are swallowed and never block the message send.

---

## WebSocket Events

Real-time messaging events are delivered via Socket.IO.

**Connection:** `ws://host/socket.io?token=<JWT>`

### `new_message`

Emitted when a new message is received in any of the user's conversations.

**Payload:**
```json
{
  "conversationId": "conv-uuid",
  "message": {
    "id": "msg-uuid",
    "body": "Hello!",
    "senderId": "user-uuid",
    "createdAt": "2026-01-01T12:00:00.000Z"
  }
}
```

### `conversation_read`

Emitted when the other participant reads messages in a conversation.

**Payload:**
```json
{
  "conversationId": "conv-uuid",
  "readAt": "2026-01-01T12:05:00.000Z"
}
```

---

## Error Responses (Common)

| Status | Meaning |
|--------|---------|
| `400` | Validation error or missing required field |
| `401` | Missing or invalid Bearer token |
| `403` | Not a participant in the conversation |
| `404` | Conversation, message, or draft not found |
