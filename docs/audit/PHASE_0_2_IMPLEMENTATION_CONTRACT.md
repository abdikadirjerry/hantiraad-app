> **Historical document:** This report records an earlier implementation or audit state. It is not a description of the current application scope or active APIs. See [Current release scope](../CURRENT_RELEASE_SCOPE.md) for the present feature boundary.

# HantiRaad Subscription and Financial Architecture
## Phase 0.2 Implementation Contract

**Status:** Approved design baseline for implementation planning
**Scope:** Design and documentation only. No application, database, migration, or existing functionality changes are included.

This contract incorporates the approved Phase 0.1 plan limits and the final Phase 0.2 policy decisions. Existing Agent approval, Admin moderation, property lifecycle, private document handling, and customer contact behavior remain in force.

## 1. Plan catalog and entitlements

| Plan | Price | Active listings | Images per property | Video | Featured credits per period | Accounts |
|---|---:|---:|---:|---|---:|---:|
| Free | $0/month | 3 | 5 | No | 0 | 1 |
| Pro | $10/month | 20 | 10 | Yes | 2 | 1 |
| Agency | $25/month | 100 | 10 | Yes | 5 | 5 total, including owner |

Use a versioned server-side plan catalog. Persist the plan code/version and price snapshot with subscription payment records. Never trust plan or quota values supplied by the client.

Platform media caps are at most 10 images per property and 5 MB per image. Plan entitlements are 5 images for Free and 10 for Pro/Agency. Video remains one MP4 or QuickTime video per property, at most 50 MB, with the current signature validation and authenticated Cloudinary delivery. Free cannot upload or publicly play video. Documents remain private with current owner/Admin authorization and Cloudinary protections.

## 2. Data model and indexes

### `AgentAccount`

The billing and entitlement boundary. Existing solo Agents each get a personal account; an Agency owner gets an Agency account.

Fields: `type` (`personal`/`agency`), `ownerUserId`, current plan reference or code, state/version fields, timestamps, and a membership version used to serialize seat changes.

Indexes: unique account ownership as defined by the chosen model; `{ type, ownerUserId }` for account resolution.

### `AccountMembership`

Fields: `accountId`, `userId`, normalized email, status (`invited`, `active`, `revoked`), role (`owner`, `admin`, `member`), invitation and membership timestamps, expiry, and audit fields.

Indexes: unique `{ accountId, userId }`; partial unique active/invited membership by `userId`; partial unique `{ accountId, normalizedEmail }` for active invitations; `{ accountId, status }` for seat checks. A pending invitation reserves a seat. Use an atomic account version/counter or transaction when reserving a seat to prevent concurrent over-invites.

The Agency Owner plus up to four members is the five-account maximum. Invitees must already have a registered account with the exact normalized invited email. Invitations expire seven days after creation.

### `AgentSubscription`

One current record per billing account. Fields: `accountId`, `planCode`, `planVersion`, `status`, `periodStartAt`, `periodEndAt`, `graceEndsAt`, `billingAnchorDay`, `cancelAtPeriodEnd`, optional `scheduledPlanCode`, version, and timestamps.

Indexes: unique `{ accountId }`; `{ status, periodEndAt }` for expiry reconciliation.

### `SubscriptionPayment`

Separate from `FinancialTransaction`. Fields: account/subscription IDs, provider (`zaad`/`edahab`), outcome (`success`/`failed`/`cancelled`), amount, currency, plan/version snapshot, idempotency key, request hash, safe provider reference, `mode: "MOCK/DEMO"`, and creation/processing timestamps. No PIN, OTP, or real provider credentials.

Indexes: unique idempotency key; unique provider reference when present; `{ accountId, createdAt }`; `{ outcome, createdAt }`.

There are no pending payments or asynchronous callbacks. Every mock payment request is synchronously and finally resolved to the user-selected outcome.

### Featured credit ledger

Append-only grants and consumption events with account, billing-period ID, event type, credits, related property, actor, idempotency key, and timestamp. Unused credits expire at period end; removing a featured listing does not return a credit.

Indexes: unique grant `{ accountId, billingPeriodId, eventType }`; unique event idempotency key; `{ accountId, billingPeriodId, createdAt }`.

### Verification and contact audit

Keep `User.isVerified` and preserve all existing `true` values. Add request/review status and Admin actor/time/reason fields or an audit collection. Only explicit Admin approval/removal changes the badge.

Agency listing contact changes need an append-only audit record containing property, previous contact, new contact, actor, and time. Do not repurpose `Property.agent` as Agency owner: keep it as the public listing contact so current customer phone/WhatsApp behavior remains intact.

### Property account and visibility fields

Add `Property.accountId` for entitlement ownership while preserving existing `agent` values. The listing creator is the default `agent`/public contact. On Agency listings, only the Agency owner may select a different active Agency member as public contact. Record the authenticated creator separately if needed for audit; do not overwrite legacy creator/contact relationships during backfill.

Add separate `entitlementVisibility` (`visible`/`hidden`) and a hiding reason. These fields do not replace or modify `status` or `availability`.

Add indexes for public queries including entitlement visibility, moderation status, availability, and existing filters. Preserve existing property, inquiry, cleanup, user, and financial indexes; verify duplicates before adding unique indexes.

## 3. Account and Agency authorization

Resolve the authenticated user to one billing account on the server. Keep global roles (`user`, `agent`, `admin`) separate from Agency membership roles:

- **Owner:** billing, invitations, member management, role management, and all Agency administration.
- **Admin:** permitted team/property operations; no billing or membership control.
- **Member:** permitted property operations only.

Membership never grants global Admin privileges. Existing Agent approval checks still apply. Agency APIs and property operations must verify active membership and account scope. `Property.agent` continues to identify the public contact, so property ownership checks move to `accountId` plus membership without changing public contact behavior.

The listing creator is the default contact. The Agency Owner may assign another active member as contact, and each change is audited. Removing/deactivating a member who is currently a public contact must not leave customer contact broken; require reassignment or an audited fallback before revocation.

## 4. Entitlement enforcement

Use shared backend entitlement services from property creation, edit, moderation/relisting, media, featured, and Agency routes. Frontend checks are presentation only.

### Active listing count

Count a property when `availability = available` and `status` is `pending` or `approved`. Rejected, sold, and rented properties do not count. Check the limit on create and on edits/transitions that increase the counted set. Pending listings reserve quota. Make concurrent create/transition checks atomic or conditionally updated so requests cannot race past the limit.

### Downgrade visibility

Do not delete excess listings or media. Do not change moderation `status` or `availability`.

When the effective listing quota decreases, order eligible pending/approved available listings deterministically by oldest creation time and ID. Keep the oldest within quota visible; mark the excess hidden using only entitlement visibility fields. Admin and owner views retain all records with a plan-limit explanation. Public list, detail, and video routes exclude hidden properties. Upgrade restoration clears the hidden marker for the next eligible properties in the same order. Repeated reconciliation must be idempotent.

Pending properties count and can be hidden by entitlement. Admin approval must not accidentally expose a hidden property over quota.

### Images and video

Raise the backend hard cap, Property validation, upload field count, and frontend selection cap to 10. Preserve 5 MB/image. On create and edit, calculate retained plus new images against both the hard maximum and current plan maximum.

Keep old images even if they exceed a downgraded plan limit. Public payloads expose at most the account’s current entitled image count, preserving all stored images. Non-media edits to an over-limit legacy property must not fail solely because retained storage exceeds the new entitlement. Adding/replacing images must not increase beyond the current plan limit; removal remains allowed. For edits, calculate final retained images plus new uploads after explicit removals.

Free upload of video is denied, and public video playback is hidden. Preserve an existing video in storage on downgrade and never enqueue its deletion just because of a plan change. Pro/Agency video upload keeps one-video, 50 MB, MP4/QuickTime and secure-delivery rules. Property video deletion/replacement follows existing Cloudinary cleanup handling.

### Featured credits and badges

Grant exactly two Pro or five Agency credits once per billing period. Consume atomically and idempotently. Credits reset with the billing period; unused credits expire; unfeaturing does not refund. Free receives none.

Only Pro and Agency accounts may request verification. An Admin must approve. Payment never grants a badge. Preserve existing verified users; badge removal requires an explicit Admin action with audit metadata.

## 5. Billing, plan changes, and grace

Use UTC timestamps and half-open intervals:

- Paid period: `[periodStartAt, periodEndAt)`.
- Grace: `[periodEndAt, graceEndsAt)`, exactly 72 hours.
- At or after `graceEndsAt`, effective plan is Free.

Paid entitlements remain effective during grace. Compute entitlement from timestamps on every relevant request; expiry workers are for persisted state/reconciliation and must never extend access. A stale worker must condition on the subscription version and period end it observed, so it cannot downgrade a renewed subscription.

Monthly anniversaries use a fixed anchor day, not repeated addition from a previously clamped date. For example, a January 31 anchor gets a February month-end and returns to March 31. Store period boundaries explicitly.

Approved plan-change behavior:

- Upgrade: a successful full-price mock payment changes the effective plan immediately. No proration. Preserve the current period end and billing anchor; remaining paid time is not discarded. Apply the higher plan at the existing anniversary unless a new successful renewal period is explicitly purchased.
- Downgrade: schedule the lower plan at the end of the current paid period; until then, retain current paid entitlements. A downgrade to Free takes effect after the current paid period and its three-day grace. A downgrade to another paid tier takes effect at the period boundary only when its full-price mock payment succeeds; that paid period extends from the existing period end. Failed/cancelled attempts do not alter current plan or a previously stored schedule.
- Early renewal: successful renewal extends from the existing period end by one billing period, preserving remaining paid days and the existing anchor where possible.
- Cancellation: stop renewal, retain paid entitlements through the paid period and grace, then Free.
- Expired account: effective Free after grace; may immediately buy Pro or Agency again. Failed/cancelled payments leave it Free.

The expiry worker may update stored status to expired, but access is timestamp-derived. Renewal and expiry writes must be conditional/transactional to avoid races.

## 6. Payment idempotency and API

Use ZAAD and eDahab only as clearly simulated providers. Every record and UI result says `MOCK/DEMO`. The user selects success, failed, or cancelled; the API resolves the result synchronously. No real integration, credentials, pending state, or callbacks.

For each request, persist the selected outcome and idempotency key. Same key and same request returns the same record and side effects. Same key with a different request hash returns conflict. Apply subscription changes and period credit grant only once for success. Failed/cancelled attempts are retained and grant nothing. A failed payment never alters current effective plan.

Recommended endpoints:

**Account**

- `GET /api/subscription` — effective plan, dates, quotas, usage, scheduled downgrade/cancellation.
- `GET /api/subscription/plans` — plan catalog.
- `POST /api/subscription/payments` — synchronously resolve a mock outcome; require provider, target plan, selected outcome, and idempotency key.
- `GET /api/subscription/payments` — own account payment history only.
- `POST /api/subscription/cancel` — stop renewal.
- `POST /api/subscription/downgrade` — schedule end-of-period switch; paid-tier switch requires successful mock payment.

**Agency**

- `GET /api/agency`, `GET /api/agency/members`.
- `POST /api/agency/invitations` — Owner only; invite a registered matching email and reserve a seat for seven days.
- `POST /api/agency/invitations/:id/accept` — authenticated matching invitee.
- `DELETE /api/agency/invitations/:id` — Owner revoke.
- `PATCH /api/agency/members/:id` — Owner role management.
- `DELETE /api/agency/members/:id` — Owner removal.
- Property contact assignment route, Owner only, validates active membership and writes audit event.

**Verification and Admin**

- `POST /api/verification-requests` — Pro/Agency only.
- `GET /api/admin/verification-requests` — Admin review queue.
- `PATCH /api/admin/users/:id/verification` — explicit approve/remove with audit fields.
- `GET /api/admin/subscriptions` and `GET /api/admin/subscription-payments` — Admin views.
- `GET /api/admin/subscription-payments/export` — separate bounded CSV with formula-injection defenses.

All routes use `protect`; Agent routes retain approval checks; Admin endpoints use `authorize("admin")`; membership routes enforce Owner/Admin/Member capabilities above. Never put subscription payments into `/api/financial/transactions`.

## 7. Legacy financial module

Preserve every `FinancialTransaction` record and its meaning. Never infer new paid status from a legacy record whose type is `subscription`. Keep current legacy reads, summaries, CSV export, and manual create/verify/reject actions available for now.

Before any future write retirement, inventory and reconcile every pending transaction. Require an explicit Admin-approved cutoff date. Only after that approval may manual legacy writes be disabled. Continue preserving legacy records, reads, summaries, and CSV. New subscription payments remain in their separate collection and export.

## 8. Migration and backfill

Use new versioned dry-run-first scripts; do not change the existing property-availability migration.

1. Back up and report counts for Agent users, properties by status/availability, images/video/documents, verified users, memberships if any, and legacy transactions by status.
2. Create a personal Free `AgentAccount` for each existing Agent, including pending/rejected Agents while retaining their existing approval status. Do not infer paid tiers from financial history.
3. Backfill `Property.accountId` from its current `agent`; preserve `agent`, creator/contact references, status, availability, and media.
4. Preserve every existing `isVerified=true` account.
5. For Free accounts above three active listings, mark excess visibility only, oldest-first; leave status/availability and media untouched.
6. Validate duplicate account/membership/payment keys before unique index creation. Stop for manual review on conflicts.
7. Roll out entitlement calculations in shadow mode, compare proposed visibility and quota decisions, then enable enforcement gradually.
8. Retain a verified rollback path for new references/visibility state. Never rollback by deleting existing properties, media, or financial records.

## 9. Test matrix

| Area | Cases |
|---|---|
| Plans | Exact prices, limits, immutable snapshots; client cannot choose arbitrary quota. |
| Listing quota | Pending/approved available count; rejected/sold/rented excluded; create/edit/transition checks and concurrent race. |
| Visibility | Downgrade hides excess only; stable oldest-first rule; upgrade restores; moderation/availability unchanged; hidden public detail/video denied. |
| Images | Hard cap 10; Free 5 and paid 10; 5 MB; create/edit retained/new/removal; legacy overage preserved and capped in public output. |
| Video/documents | Free video upload/public play denied; stored video retained; Pro/Agency validation; private docs stay owner/Admin-only. |
| Payments | Both mock providers and all outcomes; synchronous final status; explicit MOCK/DEMO; idempotent duplicate/concurrent success; request mismatch conflict. |
| Billing | Month ends/leap year; anchor preservation; early renewal extends old end; upgrade/downgrade timing; cancellation; 72-hour grace; stale worker vs renewal; expired re-purchase. |
| Credits | Correct grants, grant-once, concurrent consumption, reset/expiry, unfeature no refund. |
| Agency | Five-seat ceiling, existing-account email, seven-day invite expiry, seat reservation/revocation, Owner/Admin/Member access, contact selection/audit, no global Admin. |
| Badge | Only Pro/Agency requests, Admin-only approval/removal, payment does not grant, existing verified users preserved. |
| Legacy | All old records and meaning preserved; no legacy subscription inference; current reads/summaries/CSV and write actions remain available; cutoff requires Admin approval. |
| Regression | Agent approval, Admin moderation, customer phone/WhatsApp, property lifecycle, inquiry/favorites, media security and cleanup. |

Use the existing Node test runner, Supertest, and MongoDB Memory Server. Use a replica set for transactional concurrency cases.

## 10. Rollout sequence

1. Implement and test plan/time/account-resolution helpers.
2. Add models/indexes and verify uniqueness using dry-run data reports.
3. Add synchronous mock payment processing and idempotency.
4. Add subscription/expiry reconciliation and featured-credit ledger.
5. Backfill personal Agent accounts and property account IDs, preserving all existing fields.
6. Run quota/visibility logic in shadow mode; then enforce listings, images, and video without cleanup on downgrade.
7. Add Agency invitations, roles, account-scoped operations, public contact assignment and audit.
8. Add verification requests/Admin review, preserving existing verified accounts.
9. Add frontend account, payment, quota, credit, Agency, verification, and Admin views with explicit MOCK/DEMO labeling.
10. Keep legacy finance behavior fully available. Any future write retirement requires pending-record reconciliation and explicit Admin-approved cutoff.
11. Roll out gradually with monitoring and a reversible migration plan.

## 11. Remaining unresolved decisions

The approved policies settle the former open questions about badge eligibility, Agency roles/seats/invitations, synchronous mock outcomes, cancellation, expiry, and legacy write retirement. The following implementation details remain to be confirmed:

1. **Upgrade payment semantics:** This contract uses a full target-plan price, changes entitlements immediately, and preserves the current period end/anchor. Confirm that a user accepts a full monthly target price for a partial remaining period with no proration credit.
2. **When the higher tier renews:** This contract renews at the preserved anniversary. Confirm that the upgrade does not start a new monthly anniversary.
3. **Downgrade payment timing:** This contract requires a successful full-price mock payment for a lower paid tier, schedules its period from the existing end, and applies it then. Confirm whether payment should instead be collected at the boundary.
4. **Contact change and member removal:** Confirm the recommended block/reassign behavior if a member being removed is a property’s current public contact.
5. **Scheduled downgrade and cancellation interaction:** Define whether cancellation clears a scheduled downgrade or simply suppresses future renewals while leaving the schedule intact.
6. **Admin visibility of hidden properties:** This contract keeps hidden properties visible to owners and Admins; confirm whether Admin should receive an explicit filter/indicator in the UI.
