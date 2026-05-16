# Subscribers API Documentation

Base path: `/api/v1`

The Subscribers module manages newsletter subscriptions for the Web3Broadcast platform. Active subscribers receive email notifications when new content is published in their chosen categories.

---

## Table of Contents

- [Subscription Categories](#subscription-categories)
- [Endpoints](#endpoints)
  - [Subscribe](#subscribe)
  - [Unsubscribe](#unsubscribe)
- [Automatic Notifications](#automatic-notifications)
- [Re-subscription Behaviour](#re-subscription-behaviour)

---

## Subscription Categories

Subscribers can opt into one or more content categories:

| Category | Description |
|----------|-------------|
| `jobs` | New job listings posted on the platform |
| `airdrops` | New airdrop, bounty, and testnet campaigns |
| `ambassador` | New ambassador programs |
| `projects` | New Web3 project profiles |

If no `categories` are specified at subscription time, the subscriber is enrolled in **all four** categories by default.

---

## Endpoints

### Subscribe

**`POST /subscribers`** — Public · Rate-limited (5 req/min)

Subscribes an email address to Web3Broadcast platform updates. A confirmation email is sent on success. If the email was previously subscribed and then unsubscribed, this endpoint re-activates the subscription with the new categories.

**Request Body:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `email` | string | Yes | Email address to subscribe |
| `name` | string | No | Subscriber display name. Max 200 characters |
| `categories` | string[] | No | Categories to subscribe to. Defaults to all four if omitted |

```json
{
  "email": "alice@example.com",
  "name": "Alice",
  "categories": ["jobs", "airdrops"]
}
```

**Response `201`:**
```json
{
  "message": "Subscribed successfully. Check your email for confirmation."
}
```

**Response `201` (re-subscription of a previously unsubscribed address):**
```json
{
  "message": "You have been re-subscribed to Web3Broadcast updates."
}
```

**Error responses:**
- `400` — Validation error (e.g. invalid email format or invalid category value)
- `409` — Email is already actively subscribed
- `429` — Rate limit exceeded (5 requests per minute)

---

### Unsubscribe

**`GET /subscribers/unsubscribe?token=<token>`** — Public

Unsubscribes an email address using the unique token included in all notification and confirmation emails. This endpoint is designed to be triggered from email footer unsubscribe links — no authentication required.

**Query Parameters:**

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `token` | string (UUID) | Yes | Per-subscriber UUID token from the email link |

**Example:**
```
GET /api/v1/subscribers/unsubscribe?token=550e8400-e29b-41d4-a716-446655440000
```

**Response `200`:**
```json
{
  "message": "You have been unsubscribed from Web3Broadcast emails."
}
```

**Error responses:**
- `404` — Token not found or email already unsubscribed

---

## Automatic Notifications

When content is published on the platform, all active subscribers in the matching category are notified by email asynchronously. Notification dispatch does not block the API response — emails are queued and sent via BullMQ.

| Content Type | Subscriber Category | Trigger |
|--------------|---------------------|---------|
| Job listing | `jobs` | Status changed to `PUBLISHED` |
| Airdrop / Bounty / Testnet | `airdrops` | Status changed to `PUBLISHED` |
| Ambassador program | `ambassador` | Status changed to `PUBLISHED` |
| Web3 project | `projects` | Status changed to `PUBLISHED` |

Each notification email includes a one-click unsubscribe link using the subscriber's unique token.

---

## Re-subscription Behaviour

If a previously-unsubscribed email address submits a new subscription request:

1. The existing subscription record is re-activated (`isActive` set to `true`).
2. Categories are updated to the newly specified values (or all four if omitted).
3. The `unsubscribedAt` timestamp is cleared.
4. A fresh confirmation email is sent with an updated unsubscribe link.

A `409 Conflict` is only returned when the address is **currently active** — re-subscription of an inactive address always succeeds.
