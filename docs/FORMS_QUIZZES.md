# Forms & Quizzes API Documentation

Base paths: `/api/v1/forms`, `/form-responses`, `/saved-questions`, `/quiz-leaderboard`, `/publish-winners`, `/form-analytics` (owner side) and `/public/quizzes`, `/public/forms` (participant side).

One form model powers four types: **General Form**, **Quiz**, **Governance Proposal** and **Bounty / Task Submission**. Owners build and publish forms, participants answer them (guest or signed in), and owners review responses, rank quizzes, publish winners, pay rewards and read analytics.

**Access**

- Owner endpoints: Bearer token, roles `PROJECT_OWNER`, `PUBLISHER`, `ADMIN`. Everything is scoped to the caller's forms.
- Public endpoints: no token. Participant state is held by an opaque token in a header (`x-attempt-token` for quizzes, `x-draft-token` for other forms), issued when the participant starts.

---

## Table of Contents

1. [Form types and lifecycle](#1-form-types-and-lifecycle)
2. [Building a form (wizard)](#2-building-a-form-wizard)
3. [Taking a quiz (public)](#3-taking-a-quiz-public)
4. [General forms, bounties and votes (public)](#4-general-forms-bounties-and-votes-public)
5. [Participants / Responses](#5-participants--responses)
6. [Quiz leaderboard](#6-quiz-leaderboard)
7. [Publish winners and payouts](#7-publish-winners-and-payouts)
8. [Saved questions](#8-saved-questions)
9. [Governance voting power](#9-governance-voting-power)
10. [Analytics](#10-analytics)
11. [Data model](#data-model)
12. [Configuration and limits](#configuration-and-limits)
13. [Known limitations](#known-limitations)

---

## 1. Form types and lifecycle

| Type | Purpose | Card stats |
|------|---------|-----------|
| `GENERAL` | Surveys, polls, sign-ups. Free-form fields. | Responses, Fields |
| `QUIZ` | Scored questions with a pass mark, timer and optional rewards. | Participants, Avg score |
| `GOVERNANCE` | One vote per wallet on a proposal with options and quorum. | Votes cast, Quorum reached |
| `BOUNTY` | Reports with proof, severity tiers and payouts. | Submissions, Approved |

**Status:** `DRAFT` → `LIVE` → `ENDED`. A `LIVE` form past its `endAt` is reported as `ENDED` everywhere (lists, filters, public pages). Deleting is soft.

**Field types:** `short_text`, `long_text`, `email`, `phone`, `number`, `wallet`, `file`, `multiple_choice`, `checkbox`, `dropdown`, `date`, `rating`, `true_false`.

**Defaults on create:** Quiz `passingScore 60`; Governance `quorumPct 65`, options `Yes`/`No`, source `TOKEN_BALANCE`; Bounty four standard fields (Title of report, Description, Proof / attachment, Payout wallet) and tiers Low 250 / Medium 1,000 / High 3,000 / Critical 5,000 USDT.

**Type-specific `settings`**

| Type | Keys |
|------|------|
| Quiz | `passingScore`, `randomize`, `tabSwitchMonitoring`, `source` (`AI`/`MANUAL`) |
| Governance | `quorumPct`, `votingPowerSource` (`STAKED`/`TOKEN_BALANCE`/`NFT`), `options[]`, `votingToken {chain,address}`, `eligibleSupply`, `snapshot` (system-managed) |
| Bounty | `severityTiers[{severity,payout}]` |

Other form-level JSON: `reward {enabled,type,pool,distribution,split?}`, `protection {duplicateIp,deviceFingerprint,captcha}`, `socialTasks {enabled,telegram,twitter,linkedin,discord}`.

---

## 2. Building a form (wizard)

Step 1 creates a draft of the chosen type; steps 2-4 save through one `PATCH`, which also serves *Save as draft*. The public slug (`web3bc.com/<slug>`) is derived from the title until set explicitly; collisions get a `-2` suffix and explicit duplicates are rejected.

**Publish validation** (`GET /:id/review` and `POST /:id/publish`) returns readable blockers: missing title or slug, end before start, empty labels, choice fields with fewer than 2 options, quiz questions without a correct answer, quiz passing score outside 1-100, governance needing 2+ unique options and a quorum, bounty needing a severity tier, reward without pool, social task without a link (links must be `https://`), and an invalid voting-token address.

*Roles: PROJECT_OWNER, PUBLISHER, ADMIN*

| Method | Path | Description |
|--------|------|-------------|
| GET | `/forms` | My Forms: search, type/status filters, sort and tab counts |
| POST | `/forms` | Step 1 (Type): create a draft of the chosen type |
| GET | `/forms/slug-available` | Slug availability check (web3bc.com/<slug>) |
| GET | `/forms/:id` | Form detail (the modal) and wizard state for editing |
| PATCH | `/forms/:id` | Steps 2–4: save basics, fields/questions, type settings, reward, protection, social tasks |
| GET | `/forms/:id/review` | Step 5 (Review & Publish): summary plus anything blocking publish |
| POST | `/forms/:id/publish` | Publish / unpublish (the Published toggle) |
| POST | `/forms/:id/duplicate` | Duplicate as a new draft |
| DELETE | `/forms/:id` | Delete (soft) |

---

## 3. Taking a quiz (public)

The attempt is a separate record from the response: **a response is created only on submit**, so in-progress attempts never show in stats, responses or the leaderboard.

**Flow**

1. `GET /public/quizzes/:slug`, landing page: banner, facts (questions, time limit, pass score, reward pool), the "Before you begin" rules, social tasks, participant count. With a Bearer token it also returns `me` (account email, connected wallets, already-taken state).
2. `POST /:slug/start`, email (guests; signed-in users use their account email) + wallet. **One attempt per wallet and per email.** Enforces dates and the participant cap, starts the timer, returns the attempt token and the questions **without correct answers**, in this participant's order (shuffled when randomisation is on).
3. Optional social tasks: `POST /attempts/:id/social`. Completion is **self-reported** (no platform OAuth).
4. `PUT /attempts/:id/answer` per question (send `null` to skip). Answers after the deadline plus 15 s are rejected. `GET /attempts/:id` resumes after a refresh.
5. `POST /attempts/:id/tab-switch` when monitoring is on, the **third** switch auto-submits.
6. `POST /attempts/:id/submit`, signed-in users submit directly; guests send the "Almost There!" `account` (name, email, password, country, terms), which uses normal registration and sends the verification email. Scoring is server-side: score = points earned ÷ total points (10 per question by default); status `COMPLETED` if ≥ pass score else `FAILED`; the response includes rank. Idempotent.
7. If the quiz auto-submitted (tab limit/timer) before sign-up, `POST /attempts/:id/claim-account` attaches the account afterwards.

**Anti-cheat flags** (set on the response, shown to the owner): `DUPLICATE_IP`, `DEVICE_MATCH` (only when the owner enabled those protections), `TAB_SWITCH`. Duplicate IP/device are **flagged, not rejected**: shared networks make hard rejection unsafe. Flagged participants stay ranked but are **skipped for rewards by default** (see [Leaderboard](#6-quiz-leaderboard)).

**Wallet verification.** A wallet already connected to the signed-in account is trusted. Any other wallet is verified only when it matters, i.e. when a passing participant could receive a reward: `GET /attempts/:id/wallet-nonce` → sign → `POST /attempts/:id/verify-wallet` (EVM and Solana). The submit result carries `verifyWalletPrompt`. Unverified winners are excluded from payouts by default.

**Question types in quizzes:** multiple choice, True/False, and single answer (typed; compared case- and spacing-insensitively).

*Public (no token)*

| Method | Path | Description |
|--------|------|-------------|
| GET | `/public/quizzes/attempts/:id` | Resume: attempt state (questions in this participant's order, saved answers, time left, review grid data) |
| POST | `/public/quizzes/attempts/:id/social` | Mark a social task done (Already Following / after following) |
| PUT | `/public/quizzes/attempts/:id/answer` | Save (or clear, to skip) one answer — call on Next Question |
| POST | `/public/quizzes/attempts/:id/tab-switch` | Report a tab switch. The third one auto-submits the quiz |
| POST | `/public/quizzes/attempts/:id/submit` | Submit Quiz / Create Account & Submit |
| GET | `/public/quizzes/attempts/:id/wallet-nonce` | Message to sign to prove wallet ownership (needed to receive a reward) |
| POST | `/public/quizzes/attempts/:id/verify-wallet` | Verify wallet ownership by signature; saves it to the account when there is one |
| POST | `/public/quizzes/attempts/:id/claim-account` | Attach an account to a quiz that auto-submitted (tab limit or timer) before sign-up |
| GET | `/public/quizzes/:slug/winners` | Public winners page (only when published with the public-page channel on). Names, country, score and reward follow the owner's display settings |
| GET | `/public/quizzes/:slug` | Quiz landing page: banner, facts, 'Before you begin' rules, social tasks, participant count |
| POST | `/public/quizzes/:slug/start` | Start Quiz: email + wallet. One attempt per wallet and per email. Starts the timer |

---

## 4. General forms, bounties and votes (public)

Answers are **saved as the visitor types, before any sign-in**, in a draft; the guest signs up only at submit.

1. `GET /public/forms/:slug`, page content (fields, vote options, estimate, copy). Governance includes `weighted` and a voting-weight note; with a Bearer token `me` includes prefill and previous answers.
2. `POST /:slug/draft` on the first keystroke → draft token. `PUT /drafts/:id` autosaves (unknown fields are dropped, formats are not enforced yet). `GET /drafts/:id` restores.
3. `POST /drafts/:id/upload-url` presigned upload for file fields (put the key in the answer). Allowed types come from the Storage module (images, PDF, video, audio).
4. `POST /drafts/:id/submit`, strict validation with per-field errors `{ errors: { fieldId: message } }`; signed-in users submit directly, guests include `account`.

**Rules:** required fields; email/phone/number/wallet/date/rating/choice formats; one response per account, and per wallet for votes and bounties; participant cap and dates enforced. A bounty response starts `PENDING` with payout status "Under review". A governance vote must be one of the proposal's options.

*Public (no token)*

| Method | Path | Description |
|--------|------|-------------|
| GET | `/public/forms/drafts/:id` | Restore saved answers after a refresh |
| PUT | `/public/forms/drafts/:id` | Autosave answers as the visitor types (works before sign-in) |
| POST | `/public/forms/drafts/:id/upload-url` | Presigned upload for a file field (proof / attachment); put the returned key in the answer |
| GET | `/public/forms/drafts/:id/wallet-nonce` | Weighted proposals: message to sign to prove wallet ownership |
| POST | `/public/forms/drafts/:id/verify-wallet` | Verify the signature; returns the voting weight the wallet will carry |
| POST | `/public/forms/drafts/:id/submit` | Submit report / Submit vote / Submit |
| GET | `/public/forms/:slug` | Public page for a general form, bounty or governance proposal |
| POST | `/public/forms/:slug/draft` | Start a draft (call on first keystroke); returns the draft token to keep client-side |

---

## 5. Participants / Responses

Owner view of every response, with columns by type: Quiz (score, time, flags), General (satisfaction from the rating field, fields answered `8 / 9`), Governance (vote, voting weight), Bounty (severity, payout status).

- **Stat cards** are type-specific; each carries a `hint` for the (i) tooltip. Completion rate = completed ÷ total; bounty "approved" = approved ÷ total.
- **Drawer:** each answer; quiz answers are marked `CORRECT`/`FAILED` (multi-select supported).
- **Bounty review:** `PATCH /:id/review` (`APPROVED`/`REJECTED`/`PENDING`). Approving needs a `severity` and takes the payout from that tier ("Approved - 5,000 USDT"). `POST /:id/mark-paid` locks it as "Paid".
- **Export:** all responses (CSV, one column per field, honours filters and checked ids) or one participant.

*Roles: PROJECT_OWNER, PUBLISHER, ADMIN*

| Method | Path | Description |
|--------|------|-------------|
| GET | `/form-responses/forms` | Left panel: published forms with response counts (searchable) |
| GET | `/form-responses/forms/:formId/summary` | Header stat cards (type-specific) and the status dropdown options |
| GET | `/form-responses/forms/:formId` | Participants table; columns depend on the form type |
| GET | `/form-responses/forms/:formId/export` | Export All (CSV). Pass ids for checked rows |
| GET | `/form-responses/:id` | Response drawer: submission info plus each answer (quiz answers marked CORRECT / FAILED) |
| GET | `/form-responses/:id/export` | Export Response (one participant, CSV) |
| PATCH | `/form-responses/:id/review` | Bounty review: approve / reject / back to pending; severity sets the payout from the form's tiers |
| POST | `/form-responses/:id/mark-paid` | Mark an approved bounty as paid (after the payout, e.g. via Multi Token Sender) |

---

## 6. Quiz leaderboard

Ranking is by **score, ties broken by faster time, then earlier submission**. Filters (period `GLOBAL`/`DAILY` 24h/`WEEKLY` 7d, members `ALL`/`EXISTING`/`NEW`, country) re-rank within the filtered set; `sort=time` only reorders the display.

- **Membership:** "New user" = account created after the quiz was published.
- **Rewards:** the pool (`reward.pool`, e.g. `500 USDT`) is split by `reward.split` (default `30/20/15/10/10`%). Slots go to the **top eligible** finishers: passed, social tasks done when required, and **not flagged** for duplicate IP/device unless `includeFlagged=true`. Ineligible rows get `rewardBlocked: "FLAGGED"` so the UI can explain.
- **Stat cards** describe the selected period, independent of the member/country filters.

*Roles: PROJECT_OWNER, PUBLISHER, ADMIN*

| Method | Path | Description |
|--------|------|-------------|
| GET | `/quiz-leaderboard/quizzes` | Left list: your quizzes with status and participant counts |
| GET | `/quiz-leaderboard/quizzes/:formId` | Leaderboard: header, reward summary, period stats, countries and ranked rows |
| GET | `/quiz-leaderboard/quizzes/:formId/export` | Export Leaderboard (CSV, current view) |
| POST | `/quiz-leaderboard/quizzes/:formId/publish-winners` | Publish Winners |
| GET | `/quiz-leaderboard/responses/:id` | Participant drawer (rank in the current view, result, reward, answers). Pass the same period/filters |
| POST | `/quiz-leaderboard/responses/:id/notify` | Notify Winner |
| GET | `/quiz-leaderboard/responses/:id/export` | Export Result (one participant, CSV) |

---

## 7. Publish winners and payouts

A configure-then-publish flow (this supersedes the older one-click `POST /quiz-leaderboard/quizzes/:id/publish-winners`, which still works).

**Configuration** (`WinnersConfigDto`)

| Field | Notes |
|-------|-------|
| `mode` | `AUTO` (top N who passed and aren't flagged; `count` defaults to the split length) or `MANUAL` (`selectedIds`) |
| `title`, `intro` | defaults "<short quiz name> Winners" and a congratulations message |
| `display` | `maskNames`, `showCountry`, `showScore`, `showReward` |
| `channels` | `page` (public winners page), `email`, `social`, `feed` |

**Publish** freezes the winners, stores their rank and reward, notifies every winner with an account in-app (email too when `channels.email`), and enables the public page when `channels.page`. The public page `GET /public/quizzes/:slug/winners` applies masking and hides fields **on the server**. `social` and `feed` are accepted but reported as skipped (no integration yet), see `unavailableChannels`.

**Payouts.** `POST /publish-winners/quizzes/:formId/create-payout { chain, tokenAddress?, tokenSymbol?, includeUnverified? }` creates a [Multi Token Sender](./MULTI_TOKEN_SENDER.md) draft (source `QUIZ`) from the published winners. Unverified wallets are skipped unless overridden. When that distribution **sends successfully to a winner's wallet, the winner's payout status becomes `PAID`** automatically; analytics then shows real Paid/Pending counts.

*Roles: PROJECT_OWNER, PUBLISHER, ADMIN*

| Method | Path | Description |
|--------|------|-------------|
| GET | `/publish-winners/quizzes` | Left list: quizzes with participants and Published / Not published |
| GET | `/publish-winners/quizzes/:formId` | Editor state: banner, saved config, ranked candidates (selected flags), live preview, public link |
| POST | `/publish-winners/quizzes/:formId/preview` | Live preview for unsaved settings (send the form as it is now; nothing is stored) |
| PUT | `/publish-winners/quizzes/:formId/config` | Save the configuration without publishing |
| POST | `/publish-winners/quizzes/:formId/publish` | Publish Winners |
| POST | `/publish-winners/quizzes/:formId/create-payout` | Send rewards: create a Multi Token Sender draft from the published winners |
| POST | `/publish-winners/quizzes/:formId/unpublish` | Take the winners page down |
| GET | `/publish-winners/quizzes/:formId/export` | Export CSV / JSON / PDF (printable HTML) of the selected winners |

---

## 8. Saved questions

A reusable question bank per owner.

- **Types:** multiple choice (2-8 unique options, the correct one must be among them), True/False, single answer (typed).
- **Fields:** difficulty (`EASY`/`MEDIUM`/`ADVANCED`), points, topic (six defaults, custom allowed), tags (normalised: no `#`, lower-case, unique, max 10), source (`MANUAL`/`AI`/`BUILDER`).
- **Add to quiz** copies the question into a quiz and records usage ("Used in N quizzes"). **Draft quizzes only**, changing a live quiz would alter scoring under participants. Questions already in the quiz are skipped. Deleting a bank question doesn't affect quizzes that already contain it.
- **Builder Save** (`POST /bulk`) skips questions already in the bank (same text).
- **Top cards:** saved, most reused topic, average reuse (usages ÷ questions), never used. Topic tab counts follow the other filters.

*Roles: PROJECT_OWNER, PUBLISHER, ADMIN*

| Method | Path | Description |
|--------|------|-------------|
| GET | `/saved-questions/summary` | Top cards: saved, most reused topic, avg reuse per question, never used |
| GET | `/saved-questions/topics` | Topic options for the create/edit modal |
| GET | `/saved-questions/quiz-targets` | 'Add to Quiz' dropdown: your draft quizzes |
| GET | `/saved-questions` | Question cards with search, difficulty/type/usage filters, sort, topic tabs (with counts) |
| POST | `/saved-questions` | New saved question |
| POST | `/saved-questions/bulk` | Quiz builder: Save / Save all to Saved Questions (duplicates skipped) |
| POST | `/saved-questions/add-to-quiz` | Add checked questions (or one via +) to a draft quiz; records usage |
| GET | `/saved-questions/:id` | Edit modal data including 'Used in' (quiz + date) |
| PATCH | `/saved-questions/:id` | Save Changes (full question body) |
| DELETE | `/saved-questions/:id` | Delete (quizzes already using it keep their copy) |
| POST | `/saved-questions/:id/duplicate` | Duplicate (copy icon) |

---

## 9. Governance voting power

By default a proposal is **one wallet, one vote** (weight not recorded). Setting `settings.votingToken { chain, address }` makes it **weighted**:

- The contract is a token, NFT collection or staking contract (anything with `balanceOf`), chosen to match `votingPowerSource`.
- The first time the proposal goes live, a **snapshot** is stored: block number and total supply. Votes read the balance **at that block**, so buying tokens afterwards adds nothing. If the RPC can't serve historical state (needs an archive-capable node), the live balance is used and a warning is logged.
- Voting requires a **signature** from the wallet: `GET /public/forms/drafts/:id/wallet-nonce?walletAddress=…` → sign → `POST …/verify-wallet` (returns the weight the wallet will carry). Weighted voting supports EVM wallets only.
- A wallet with **zero** voting power at the snapshot is rejected.
- Requires `SENDER_RPC_<CHAIN>` for the token's chain.

**Quorum and approval (analytics):** quorum = weight voted (including abstain) ÷ eligible supply (`settings.eligibleSupply`, else the snapshot's total supply). Without weights it falls back to votes ÷ `maxParticipants`. Approval = For ÷ (For + Against), abstentions excluded, by weight when available. `outcome` is `QUORUM_NOT_MET`, `PASSING` or `FAILING` (simple majority).

---

## 10. Analytics

Read-only aggregation, no schema of its own. `GET /form-analytics/overview` ("All forms") and `GET /form-analytics/forms/:id`.

| View | Contents |
|------|----------|
| All forms | totals, average completion, rewards paid (per currency, e.g. `8,000 USDT`), responses by category, top forms, country share (+ "Other"), best users by average score, reward status |
| Quiz | cards, last 7 days, 3 hardest questions with "Most missed picked X instead of Y", score distribution (0-20 … 81-100), countries, best users, reward status |
| General | cards, last 7 days, most-skipped fields, countries |
| Governance | cards, last 7 days, quorum banner and outcome, For/Against/Abstain breakdown (count and weight), countries |
| Bounty | cards, last 7 days, "paid out to date" banner, Approved/Pending/Rejected, countries |

**Definitions:** completion = completed or approved ÷ all responses; the 7-day chart uses the real last seven dates ending today (UTC); "last day" = last 24 hours; rewards paid are summed per currency (no FX conversion); reward status for quizzes: Paid = payout `PAID`, Pending = reward assigned but unpaid, Not eligible = below pass mark.

Export: CSV or a printable HTML summary (`?formId=` for one form, omit for all).

*Roles: PROJECT_OWNER, PUBLISHER, ADMIN*

| Method | Path | Description |
|--------|------|-------------|
| GET | `/form-analytics/forms` | Left list: your published/live forms with response counts |
| GET | `/form-analytics/overview` | 'All forms' view: totals, responses by category, top forms, countries (share), best users, reward status |
| GET | `/form-analytics/export` | Export Report (CSV, or printable HTML for PDF) for one form or all |
| GET | `/form-analytics/forms/:id` | One form: type-specific cards, last-7-days chart, hardest questions / most-skipped fields / quorum / status breakdown, score distribution, countries, best users, reward status |

---

## Data model

| Model | Purpose |
|-------|---------|
| `Form` | A form of any type: fields, settings, reward, protection, social tasks, winners config and snapshot. |
| `FormResponse` | A submitted response: answers, score, status, time, flags, country, voting weight, severity/payout, reward rank/amount. |
| `FormAttempt` | An in-progress or finished quiz attempt (token hash, order, answers, flags, wallet verification). One per wallet per form. |
| `FormDraft` | Autosaved answers for general/bounty/governance before sign-in. |
| `SavedQuestion`, `SavedQuestionUsage` | The question bank and where each question is used. |

---

## Configuration and limits

| Item | Value |
|------|-------|
| `SENDER_RPC_<CHAIN>` | needed for weighted governance (snapshot and balance reads) |
| `JWT_ACCESS_SECRET` | also used to recognise a signed-in visitor on public endpoints |
| Quiz timer grace | 15 seconds after the deadline |
| Tab-switch limit | 3 |
| Fields / questions per form | 200 |
| Rows read for analytics and exports | 20,000 responses / 5,000 export rows |
| Bounty file types | images, PDF, video, audio (Storage module) |

---

## Known limitations

- **AI quiz generation** is not implemented (the `AI` source value exists).
- **Social tasks** are self-reported; "announce on social channel" and "pin to community feed" are not available.
- **Messaging a participant** from the responses screen isn't wired (no messaging context for forms).
- **Weighted voting** is EVM-only and needs an RPC (archive-capable for true snapshots).
- **Quiz payout tracking** depends on rewards being sent through Multi Token Sender; manual payouts must be marked outside.
- Bounty payout `mark-paid` is manual; only quiz rewards are marked automatically.
