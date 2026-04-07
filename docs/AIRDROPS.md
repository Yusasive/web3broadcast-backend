# Airdrops, Bounties & Testnets API Documentation

Base path: `/api/v1`

The Airdrops module allows Web3 projects to create and manage reward campaigns — token airdrops, bounties, and incentivized testnets — with participant registration and management.

---

## Table of Contents

- [Listing Types](#listing-types)
- [Timeline Status](#timeline-status)
- [Endpoints](#endpoints)
  - [Create Listing](#create-listing)
  - [List Listings](#list-listings)
  - [Get Listing](#get-listing)
  - [Update Listing](#update-listing)
  - [Delete Listing](#delete-listing)
  - [Register Participation](#register-participation)
  - [List Participants](#list-participants)

---

## Listing Types

| Type | Description |
|------|-------------|
| `AIRDROP` | Direct token or NFT distribution to wallets |
| `BOUNTY` | Task-based rewards (social tasks, bug bounties, dev challenges) |
| `TESTNET` | Rewards for participating in protocol testnets |

---

## Timeline Status

Timeline status is derived automatically from `startDate` and `endDate`:

| Status | Condition |
|--------|-----------|
| `upcoming` | `startDate` is in the future |
| `active` | Current time is between `startDate` and `endDate` |
| `ended` | `endDate` is in the past |

---

## Endpoints

### Create Listing

**`POST /airdrops`** — 🔒 Requires Bearer Token (PROJECT_OWNER or ADMIN)

Creates a new airdrop, bounty, or testnet campaign.

**Request Body:**
```json
{
  "title": "Web3Broadcast Genesis Airdrop",
  "description": "Exclusive rewards for our early adopters.",
  "type": "AIRDROP",
  "rewardType": "Token",
  "totalSupply": "1,000,000 W3B",
  "perParticipantCap": "100 W3B",
  "startDate": "2026-05-01T00:00:00Z",
  "endDate": "2026-06-01T00:00:00Z",
  "maxParticipants": 10000,
  "requireWalletAddress": true,
  "requireSocialFollow": true,
  "blockchain": "Ethereum",
  "status": "PUBLISHED"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `title` | string | Yes | Campaign name. Max 200 characters |
| `description` | string | Yes | Full campaign description (rich text) |
| `type` | `AirdropType` | No | Defaults to `AIRDROP` |
| `rewardType` | string | No | `Token`, `NFT`, `Point`, or `Mixed` |
| `totalSupply` | string | No | Total reward pool (display string, e.g. `"1,000,000 W3B"`) |
| `perParticipantCap` | string | No | Max reward per user (display string) |
| `startDate` | datetime | No | Campaign start time |
| `endDate` | datetime | No | Campaign end time |
| `maxParticipants` | number | No | Maximum number of participants |
| `requireWalletAddress` | boolean | No | If `true`, users must submit a wallet address when participating |
| `requireSocialFollow` | boolean | No | If `true`, social follow requirements apply |
| `blockchain` | string | No | Target blockchain (e.g. `Ethereum`, `Solana`, `BNB Chain`) |
| `status` | `PostStatus` | No | `DRAFT`, `PUBLISHED`, or `SCHEDULED`. Defaults to `DRAFT` |

**Response `201`:** The created airdrop listing object.

**Error responses:**
- `400` — Validation error
- `401` — Unauthorized
- `403` — PROJECT_OWNER or ADMIN role required

---

### List Listings

**`GET /airdrops`** — Public

Returns a paginated list of airdrop listings.

**Query Parameters:**

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `page` | number | `1` | Page number |
| `limit` | number | `12` | Items per page |
| `type` | `AirdropType` | — | Filter by type (`AIRDROP`, `BOUNTY`, `TESTNET`) |
| `timeline` | string | — | Filter by timeline status (`upcoming`, `active`, `ended`) |
| `blockchain` | string | — | Filter by blockchain network |
| `status` | `PostStatus` | — | Filter by publish status (public API only returns `PUBLISHED` by default) |
| `search` | string | — | Full-text search in title and description |
| `sort` | string | `createdAt` | Sort field |
| `order` | string | `desc` | Sort direction (`asc`, `desc`) |

**Response `200`:**
```json
{
  "data": [
    {
      "id": "uuid",
      "title": "Web3Broadcast Genesis Airdrop",
      "type": "AIRDROP",
      "rewardType": "Token",
      "startDate": "2026-05-01T00:00:00.000Z",
      "endDate": "2026-06-01T00:00:00.000Z",
      "maxParticipants": 10000,
      "_count": { "participants": 4210 },
      "owner": {
        "profile": { "firstName": "Alice", "lastName": "Johnson" }
      }
    }
  ],
  "meta": { "page": 1, "limit": 12, "total": 38, "totalPages": 4 }
}
```

---

### Get Listing

**`GET /airdrops/:id`** — Public

Returns the full detail of a single airdrop listing.

**Response `200`:** Full listing object including reward info, requirements, timeline, and participant count.

**Error responses:**
- `404` — Airdrop not found

---

### Update Listing

**`PATCH /airdrops/:id`** — 🔒 Requires Bearer Token (Owner or ADMIN)

Partially updates an airdrop listing. Only the listing owner or an Admin can edit.

**Request Body** (all fields optional — same shape as create):
```json
{
  "title": "Updated Campaign Title",
  "endDate": "2026-07-01T00:00:00Z",
  "maxParticipants": 20000,
  "status": "PUBLISHED"
}
```

**Error responses:**
- `400` — Validation error
- `401` — Unauthorized
- `403` — Not the listing owner
- `404` — Airdrop not found

---

### Delete Listing

**`DELETE /airdrops/:id`** — 🔒 Requires Bearer Token (Owner or ADMIN)

Soft-deletes an airdrop listing. The listing will no longer appear in public results.

**Response `200`:**
```json
{ "message": "Airdrop deleted successfully" }
```

**Error responses:**
- `401` — Unauthorized
- `403` — Insufficient permissions
- `404` — Airdrop not found

---

### Register Participation

**`POST /airdrops/:id/participate`** — 🔒 Requires Bearer Token (INDIVIDUAL or PUBLISHER)

Registers the authenticated user as a participant in the campaign. Only `INDIVIDUAL` and `PUBLISHER` roles can participate.

**Request Body:**
```json
{
  "walletAddress": "0xAbCdEf1234567890..."
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `walletAddress` | string | Conditional | Required if listing has `requireWalletAddress: true` |

**Response `201`:**
```json
{
  "id": "uuid",
  "airdropId": "uuid",
  "userId": "uuid",
  "walletAddress": "0xAbCdEf1234567890...",
  "createdAt": "2026-05-15T12:00:00.000Z"
}
```

**Error responses:**
- `400` — Already participating, or campaign is not active, or wallet address missing when required
- `401` — Unauthorized
- `403` — Only INDIVIDUAL and PUBLISHER roles can participate
- `404` — Airdrop not found

---

### List Participants

**`GET /airdrops/:id/participants`** — 🔒 Requires Bearer Token (Owner or ADMIN)

Returns a paginated list of registered participants. Only accessible to the listing owner or an Admin.

**Query Parameters:**

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `page` | number | `1` | Page number |
| `limit` | number | `25` | Items per page |

**Response `200`:**
```json
{
  "data": [
    {
      "id": "uuid",
      "walletAddress": "0xAbCdEf...",
      "createdAt": "2026-05-15T12:00:00.000Z",
      "user": {
        "id": "uuid",
        "email": "participant@example.com",
        "profile": { "firstName": "Bob", "lastName": "Smith", "country": "Nigeria" }
      }
    }
  ],
  "meta": { "page": 1, "limit": 25, "total": 4210, "totalPages": 169 }
}
```

**Error responses:**
- `401` — Unauthorized
- `403` — Forbidden — owner or Admin access required
- `404` — Airdrop not found
