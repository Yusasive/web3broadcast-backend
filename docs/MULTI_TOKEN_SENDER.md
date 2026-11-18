# Multi Token Sender API Documentation

Base path: `/api/v1/multi-token-sender`

Multi Token Sender lets a project owner distribute tokens or NFTs to many wallets in batches: build a distribution (CSV, pasted list, or an Ambassador/Airdrop/Quiz campaign), review it, sign the transfers in the browser wallet, then track, retry and analyse the results.

> **The server never holds keys or signs transfers.** The browser wallet signs each batch and reports the outcome back (`POST /distributions/:id/transactions`). The server validates, tracks state, estimates gas, schedules reminders and reports.

**Access:** every endpoint requires a Bearer token with role `PROJECT_OWNER` or `ADMIN`. All data is scoped to the caller; other owners' distributions return `404`.

---

## Table of Contents

- [How it fits together](#how-it-fits-together)
- [Supported networks](#supported-networks)
- [Lifecycle and statuses](#lifecycle-and-statuses)
- [1. Overview and wallet session](#1-overview-and-wallet-session)
- [2. Create Distribution wizard](#2-create-distribution-wizard)
- [3. Upload Wallets (staging lists)](#3-upload-wallets-staging-lists)
- [4. Transaction History](#4-transaction-history)
- [5. Failed Transactions and retries](#5-failed-transactions-and-retries)
- [6. Analytics](#6-analytics)
- [Data model](#data-model)
- [Configuration](#configuration)
- [Limits and rules](#limits-and-rules)
- [Known limitations](#known-limitations)

---

## How it fits together

```
 Upload Wallets (optional)            Create Distribution wizard
 ┌──────────────────────┐             ┌─────────────────────────────────────┐
 │ CSV / paste / manual │──"Use in"──▶│ 1 Info → 2 Recipients → 3 Amounts   │
 │ / campaign import    │ Distribution│        → 4 Review & confirm         │
 │ flags valid/dup/bad  │             └──────────────┬──────────────────────┘
 └──────────────────────┘                            │ confirm (needs wallet session)
                                                     ▼
 Wallet session ──────────▶  PENDING / SCHEDULED  ──▶ browser wallet signs batches
 (nonce + signature)                                   │ POST …/transactions
                                                       ▼
        Transaction History ◀── COMPLETED / PARTIAL_FAIL / FAILED ──▶ Failed Transactions
        Analytics                                                      retry queue → retry
```

Distribution sources: `CSV` (manual/CSV), `AMBASSADOR`, `AIRDROP`, `QUIZ` (winners of a published quiz, see [Forms & Quizzes](./FORMS_QUIZZES.md#7-publish-winners-and-payouts)).

---

## Supported networks

| Key | Network | Family | Native | RPC env var | Notes |
|-----|---------|--------|--------|-------------|-------|
| `ETH` | Ethereum | EVM | ETH | `SENDER_RPC_ETH` | |
| `BNB` | BNB Chain | EVM | BNB | `SENDER_RPC_BNB` | |
| `SOLANA` | Solana | Solana | SOL | — | no gas estimate / status check |
| `BASE` | Base | EVM | ETH | `SENDER_RPC_BASE` | |
| `POLYGON` | Polygon | EVM | MATIC | `SENDER_RPC_POLYGON` | |
| `AVALANCHE` | Avalanche | EVM | AVAX | `SENDER_RPC_AVALANCHE` | |
| `ARBITRUM` | Arbitrum | EVM | ETH | `SENDER_RPC_ARBITRUM` | |
| `TON` | TON | TON | TON | — | address checked by format |
| `TRON` | TRON | TRON | TRX | — | address checked by format (no checksum) |

Addresses are validated per network (EVM addresses are lower-cased; Solana/TON/TRON are case-sensitive). Without an RPC URL, balance, gas estimate, congestion and **Check Status** return `null` / are skipped, they never fail the page.

---

## Lifecycle and statuses

**Distribution status**

| Status | Meaning |
|--------|---------|
| `DRAFT` | Being built in the wizard. Not shown in history. Editable and discardable. |
| `SCHEDULED` | Confirmed with a future send time; the owner is reminded when due (the wallet still signs). |
| `PENDING` | Confirmed, nothing sent yet. |
| `PROCESSING` | Some batches reported, wallets still pending. |
| `COMPLETED` | Every recipient sent. |
| `PARTIAL_FAIL` | Some sent, the rest failed. |
| `FAILED` | Nothing sent, all failed. |

Status is **derived** from recipient results every time a batch is reported.

**Recipient status:** `PENDING` → `SENT` or `FAILED`. A wallet can be sent to at most once; reporting an already-sent wallet is rejected (duplicate protection). Failed wallets can be retried.

**Retry state (failed wallets):** `NONE` (not retried), `QUEUED`, `RETRYING`, `RESOLVED` (succeeded on retry, or marked resolved manually), `DISMISSED`.

**Failure categories** (auto-classified from the error text, overridable per wallet via `failures[]`):

| Category | Typical cause | Retryable |
|----------|---------------|-----------|
| `GAS_LIMIT` | out of gas / intrinsic gas too low | yes (raise limit ×1.5) |
| `INVALID_ADDRESS` | malformed or unusable address | no, fix or dismiss |
| `CONTRACT_REJECTED` | revert, allowance, restriction | investigate first |
| `NETWORK_TIMEOUT` | dropped from mempool / congestion | yes |
| `INSUFFICIENT_BALANCE` | sender ran short | yes, after top-up |
| `OTHER` | anything else | review |

---

## 1. Overview and wallet session

The Overview works without a connected wallet. Creating/confirming distributions and reporting transactions require an **active wallet session** (12 hours).

**Connect flow:** `GET /wallet/nonce?walletAddress=…` → sign the returned `message` in the wallet → `POST /wallet/connect { walletAddress, signature, walletType?, chainId? }`. The same pair is used for *Re-verify Wallet*. Supports EVM (`personal_sign`) and Solana (`signMessage`, base64 or base58). Nonces expire after 5 minutes. `DELETE /wallet` closes the session.

*Roles: PROJECT_OWNER, ADMIN*

| Method | Path | Description |
|--------|------|-------------|
| GET | `/multi-token-sender/overview` | Overview page data |
| GET | `/multi-token-sender/wallet` | Current wallet session (connected wallet card / Connect vs Disconnect button) |
| GET | `/multi-token-sender/wallet/nonce` | Get a message to sign (connect or re-verify) |
| POST | `/multi-token-sender/wallet/connect` | Verify signature and open a wallet session |
| DELETE | `/multi-token-sender/wallet` | Disconnect wallet (close the session) |
| GET | `/multi-token-sender/wallet/health` | Wallet Health panel |

**Overview payload** (`GET /overview?chain=`): wallet status, chain tabs, stat cards (total distributed with month-over-month change, recipients with this-week count, failed wallets, gas spent), quick-action counts, 3 recent campaigns, 5 recent transactions and a per-chain breakdown. USD figures are pro-rated to wallets actually sent to.

**Wallet Health** (`GET /wallet/health`): native balance and next-batch gas estimate (needs RPC), plus signature, duplicate-protection and permission flags.

---

## 2. Create Distribution wizard

Step 1 creates a draft; every later step edits it. There is no separate "Save draft" call, each step saves as it goes. All draft fields are optional so a half-filled form can be saved.

| Step | Calls |
|------|-------|
| 1. Info | `POST /distributions` (create draft), `PATCH /distributions/:id` |
| 2. Recipients | `POST /distributions/:id/recipients` (manual, parsed rows or raw `csv`), `POST …/recipients/import` (campaign), `GET …/recipients`, `DELETE …/recipients/:recipientId`, `DELETE …/recipients` |
| 3. Amounts & schedule | `PATCH /distributions/:id/amounts` |
| Preview | `GET /distributions/:id/preview` |
| 4. Confirm | `POST /distributions/:id/confirm` |
| Discard | `DELETE /distributions/:id` (drafts only) |

**Amount methods** (`method`): `EQUAL` (one `amountPerRecipient`), `CUSTOM` (per-wallet `items[].amount`), `WEIGHTED` (`totalBudget` split by `items[].weight`; ambassador imports default to the applicant's score). NFTs always send 1 per wallet; `tokenIds` must match the recipient count and be unique.

**Scheduling:** `scheduleMode: "LATER"` needs a future `scheduledAt`; confirm then sets `SCHEDULED`. A cron job (every 5 minutes) notifies the owner when due.

**Validation:** invalid and duplicate rows are skipped and returned in `skipped` (max 100 shown, `skippedCount` is the total). `GET …/preview` returns `issues[]`, the exact blockers, and `canConfirm`. Max 10,000 recipients per distribution.

**Campaign import** (`ImportCampaignDto`): `source` `AMBASSADOR` | `AIRDROP`, `sourceRefId`, optional `onlyFailed` (re-import wallets whose earlier send failed). Ambassadors resolve to their primary connected wallet.

*Roles: PROJECT_OWNER, ADMIN*

| Method | Path | Description |
|--------|------|-------------|
| GET | `/multi-token-sender/import-sources` | Campaigns to import recipients from (Ambassador programs, Airdrops) |
| POST | `/multi-token-sender/distributions` | Step 1: create a draft distribution |
| PATCH | `/multi-token-sender/distributions/:id` | Step 1: update distribution info (draft only) |
| GET | `/multi-token-sender/distributions/:id/recipients` | Step 2: recipient table (#, wallet, amount, validation) |
| POST | `/multi-token-sender/distributions/:id/recipients` | Step 2: add recipients (Enter Manually / Upload CSV) |
| POST | `/multi-token-sender/distributions/:id/recipients/import` | Step 2: import from an Ambassador program or Airdrop |
| DELETE | `/multi-token-sender/distributions/:id/recipients/:recipientId` | Step 2: remove one recipient (the red X) |
| DELETE | `/multi-token-sender/distributions/:id/recipients` | Step 2: Clear All recipients |
| PATCH | `/multi-token-sender/distributions/:id/amounts` | Step 3: method, amounts and schedule |
| GET | `/multi-token-sender/distributions/:id/preview` | Live Preview + Wallet Balance cards, and what still blocks confirming |
| POST | `/multi-token-sender/distributions/:id/confirm` | Step 4: confirm (Review & Send) |
| DELETE | `/multi-token-sender/distributions/:id` | Discard a draft |
| GET | `/multi-token-sender/csv-template` | Download Template (CSV) |
| GET | `/multi-token-sender/distributions` | All distributions (Recent Campaigns → View all) |
| GET | `/multi-token-sender/distributions/failed-recipients` | Wallets with failed sends (Retry Failed) |
| GET | `/multi-token-sender/distributions/:id` | Distribution detail with recipients and transactions |
| GET | `/multi-token-sender/distributions/:id/failed-recipients` | Failed wallets of one distribution |
| POST | `/multi-token-sender/distributions/:id/transactions` | Report a broadcast batch result |
| POST | `/multi-token-sender/distributions/:id/retry-failed` | Retry N Failed |
| POST | `/multi-token-sender/distributions/:id/check-status` | Check Status of pending transactions |

---

## 3. Upload Wallets (staging lists)

A separate working list for cleaning wallets before using them. Unlike the wizard, **invalid and duplicate rows are kept and flagged** so the user decides what to remove.

- Entry status: `VALID` (first occurrence), `DUPLICATE` (later copies), `INVALID` (bad format or amount). Statuses are recomputed after every edit/removal, removing the first copy promotes the next one.
- Sources: `CSV`, `PASTE`, `MANUAL`, `AMBASSADOR`, `AIRDROP`.
- A list is chain-agnostic: an address is valid if it is valid on any supported network. Network fit is checked at **Use in Distribution**.
- Limits: 10,000 wallets per list, 5 MB CSV text per request.

**Use in Distribution** (`POST /:id/use`): moves valid wallets into a new draft (send `chain`) or an existing one (`distributionId`). Wallets invalid on that network are skipped and returned.

*Roles: PROJECT_OWNER, ADMIN*

| Method | Path | Description |
|--------|------|-------------|
| POST | `/multi-token-sender/wallet-uploads` | Start a wallet list |
| GET | `/multi-token-sender/wallet-uploads` | Recent Uploads card |
| GET | `/multi-token-sender/wallet-uploads/:id` | Upload Summary, Issues Found and Ready-to-distribute data |
| DELETE | `/multi-token-sender/wallet-uploads/:id` | Delete the whole list |
| POST | `/multi-token-sender/wallet-uploads/:id/wallets` | Add wallets: Upload CSV, Paste → Parse & Validate, Add Wallet |
| POST | `/multi-token-sender/wallet-uploads/:id/wallets/import` | Import from Campaign (ambassadors / airdrops, optionally only failed wallets) |
| GET | `/multi-token-sender/wallet-uploads/:id/wallets` | Wallet List table |
| POST | `/multi-token-sender/wallet-uploads/:id/wallets/remove` | Remove checked rows, 'Remove All Invalid' or 'Remove Duplicates' |
| DELETE | `/multi-token-sender/wallet-uploads/:id/wallets` | Clear All (or remove one source's wallets) |
| PATCH | `/multi-token-sender/wallet-uploads/:id/wallets/:entryId` | Edit Wallet (address / amount) |
| DELETE | `/multi-token-sender/wallet-uploads/:id/wallets/:entryId` | Remove one wallet (red X) |
| POST | `/multi-token-sender/wallet-uploads/:id/revalidate` | Re-validate |
| GET | `/multi-token-sender/wallet-uploads/:id/export` | Export / Export Cleaned List (CSV; valid wallets by default) |
| POST | `/multi-token-sender/wallet-uploads/:id/use` | Use in Distribution |

---

## 4. Transaction History

Read-side views over distributions and their transactions. Drafts are excluded.

- **Tabs:** All / Completed / Pending (`PENDING`, `PROCESSING`, `SCHEDULED`) / Failed (`PARTIAL_FAIL`, `FAILED`). Filters: search (name, tx hash, token, description), chain, range (`7D`/`30D`/`90D`/`ALL`), token.
- **Detail drawer:** progress stepper (Submitted → Signing → On-chain → Confirmed, each `DONE`/`ACTIVE`/`FAILED`/`WAITING`), info grid, failure summary, 5 sample recipients, explorer link, `primaryAction` (*Retry N Failed* / *Check Status* / *New Distribution*).
- **Check Status:** asks the chain RPC about each pending transaction and settles the ones that mined (EVM only).
- **Type label** is derived: NFT → "NFT Distribution", Ambassador → "Ambassador Program", Airdrop → "Airdrop Campaign", Quiz → "Quiz Reward", else "Manual Distribution".
- **Exports:** CSV, JSON, and a printable HTML report for PDF (max 5,000 rows).

*Roles: PROJECT_OWNER, ADMIN*

| Method | Path | Description |
|--------|------|-------------|
| GET | `/multi-token-sender/history/stats` | Top stat cards |
| GET | `/multi-token-sender/history/filters` | Options for the All Chains / All Time / All Tokens dropdowns |
| GET | `/multi-token-sender/history` | Distributions table |
| GET | `/multi-token-sender/history/export` | Export Transaction History (CSV / JSON / PDF) |
| GET | `/multi-token-sender/history/:id` | Distribution detail drawer |
| GET | `/multi-token-sender/history/:id/recipients` | All recipients of a distribution (paged, filter by status) |
| GET | `/multi-token-sender/history/:id/recipients/export` | Download full list (CSV) |
| GET | `/multi-token-sender/history/:id/report` | Export Report for one distribution (pdf = printable HTML, csv = recipients, json) |

Related actions on distributions: `POST /distributions/:id/transactions` (report a batch, idempotent per `txHash`), `POST /distributions/:id/check-status`, `POST /distributions/:id/retry-failed`, `GET /transactions`.

---

## 5. Failed Transactions and retries

A managed workflow over failed wallets: reasons, attempt history, a retry queue, manual resolve/dismiss and gas health.

**Scope objects.** Bulk actions take `{ ids: [...] }` (checked rows) or `{ all: true, filters: {...} }` (Select All / Retry All). `excludeInvalid: true` skips wallets whose address is invalid.

**Retry flow**

1. `POST /retry/preview`, per-reason totals, estimated gas, whether gas is sufficient, congestion.
2. `POST /retry/start { scope, confirm: true, gasMultiplier? }`, needs a wallet session. Marks wallets `RETRYING` and returns them grouped by distribution for signing.
3. The wallet signs and reports through `POST /distributions/:id/transactions`. Success resolves the wallet (logged in its history); failure adds another failed attempt.
4. `POST /retry/cancel` backs out a retry that was never signed.

**Schedule for off-peak** (`POST /retry/schedule`): queues wallets with a due time (default next 01:00 UTC); the reminder cron notifies the owner, the wallet still signs.

**Gas Health:** balance, gas price (gwei), estimated retry cost, balance after retry, congestion (`NORMAL`/`MODERATE`/`HIGH`, per-chain gwei thresholds). All `null` without an RPC.

Manual **resolve** and **dismiss** keep the wallet's `FAILED` send status but drop it from every failed count.

*Roles: PROJECT_OWNER, ADMIN*

| Method | Path | Description |
|--------|------|-------------|
| GET | `/multi-token-sender/failed/summary` | Banner, stat cards and Failure Reason Breakdown |
| GET | `/multi-token-sender/failed/filters` | Options for the All Distributions / All Chains / All Statuses dropdowns |
| GET | `/multi-token-sender/failed/gas-health` | Gas Health card |
| GET | `/multi-token-sender/failed/suggestions` | Suggested Fixes cards (each carries the action and scope to send back) |
| GET | `/multi-token-sender/failed/export` | Export Failed / Export CSV (honours the filters) |
| GET | `/multi-token-sender/failed/queue` | Retry Queue panel |
| POST | `/multi-token-sender/failed/queue` | Add to queue (+ Queue / Retry Selected) |
| POST | `/multi-token-sender/failed/queue/remove` | Remove wallets from the queue (the row's Remove / the panel's X) |
| DELETE | `/multi-token-sender/failed/queue` | Clear the whole queue |
| POST | `/multi-token-sender/failed/resolve` | Mark as resolved (drawer's Resolved button) |
| POST | `/multi-token-sender/failed/dismiss` | Mark as dismissed (e.g. 'Mark 8 as dismissed' for invalid addresses) |
| POST | `/multi-token-sender/failed/retry/preview` | Contents of the 'Run retry queue' / 'Retry all failed wallets' confirmation modals |
| POST | `/multi-token-sender/failed/retry/start` | Start Retry / Retry Now |
| POST | `/multi-token-sender/failed/retry/cancel` | Abort a started retry that was never signed (puts wallets back to failed) |
| POST | `/multi-token-sender/failed/retry/schedule` | Schedule for off-peak |
| GET | `/multi-token-sender/failed` | Failed Wallets table |
| GET | `/multi-token-sender/failed/:id` | Failed wallet drawer |

---

## 6. Analytics

`GET /analytics?range=7D|30D|90D|ALL` returns KPI cards (with sparklines and change vs the previous period of equal length), the volume series (daily; weekly for ranges over 120 days), token and chain breakdowns, a 7×24 UTC timing heatmap and generated insights.

**Definitions**

- **Success rate** = sent ÷ (sent + failed). Not-yet-attempted wallets don't count against a campaign.
- **Efficiency score** (0–100) = 70% success rate + 30% gas score. Gas score falls linearly from 100 (free) to 0 when gas ≥ 5% of the USD distributed.
- **USD amounts** are pro-rated to wallets actually sent to; they come from the `usdValue`/`gasUsd` the client supplies (no price oracle).
- **Insights** are rule-based and only appear when the data supports them (gas concentration, recipient growth vs budget, peak send time, most reliable campaign type).
- "All Time" has no previous period, so change values are `null`.

Exports: CSV (per campaign, or per transaction with `dataset=transactions`) and a printable HTML summary. PNG charts are rendered in the browser from the chart data.

*Roles: PROJECT_OWNER, ADMIN*

| Method | Path | Description |
|--------|------|-------------|
| GET | `/multi-token-sender/analytics` | Analytics page data (everything above the campaign table) |
| GET | `/multi-token-sender/analytics/campaigns` | Campaign Statistics table |
| GET | `/multi-token-sender/analytics/export` | Export Analytics Report (CSV data / PDF summary) |
| GET | `/multi-token-sender/analytics/campaigns/:id` | Campaign detail modal (total amount, recipients, gas, cost/recipient, success rate, efficiency score) |

---

## Data model

| Model | Purpose |
|-------|---------|
| `Distribution` | A distribution: info, source, network, method, amounts, status, counters, gas. |
| `DistributionRecipient` | One wallet per distribution (unique per wallet). Status, failure category, retry state, attempt counters. |
| `DistributionTransaction` | One on-chain batch (`txHash`, wallet count, amount, gas, status). |
| `DistributionRecipientAttempt` | Per-wallet history of failed sends and successful retries. |
| `SenderWalletSession` | Signature-verified wallet session (12 h). |
| `WalletUpload`, `WalletUploadEntry` | Upload Wallets staging lists and their flagged rows. |

---

## Configuration

| Variable | Purpose |
|----------|---------|
| `SENDER_RPC_ETH`, `_BNB`, `_POLYGON`, `_ARBITRUM`, `_BASE`, `_AVALANCHE` | JSON-RPC URLs for balance, gas estimates, congestion and status checks. Also used for governance voting power in [Forms](./FORMS_QUIZZES.md#9-governance-voting-power). Optional; features degrade to `null`. |

Redis is used for wallet-session nonces (5 min TTL). The reminder cron needs the Notifications module.

---

## Limits and rules

| Rule | Value |
|------|-------|
| Recipients per distribution / wallets per upload list | 10,000 |
| CSV text per upload request | 5 MB |
| Wallet session | 12 hours |
| Sign nonce | 5 minutes |
| History / analytics export cap | 5,000 rows / 20,000 distributions read |
| Duplicate protection | a wallet can appear once per distribution and be sent to once |

---

## Known limitations

- Transfers are signed in the browser; scheduled sends and scheduled retries only **remind**, they can't send.
- Reported transaction hashes are trusted unless **Check Status** can verify them (EVM with RPC).
- Solana, TON and TRON have no gas estimate or status check.
- TON/TRON address validation is format-only.
- USD values and gas USD come from the client.
- PDF exports are printable HTML (print to PDF in the browser).
- "Announce on social channel" style integrations are not part of this module.
