# Active HantiRaad API Reference

This is the current route inventory, checked against `backend/server.js` and the route modules on 2026-12-28. Base prefix: `/api`. The global API limiter, CORS policy, JSON body limit, and centralized error handler apply as configured in `backend/server.js`. Protected endpoints use a Bearer JWT. A valid token does not replace route-level role, ownership, account-context, or approval checks.

This reference describes active application routes only. Dated documents in this directory with a **Historical document** banner are audit snapshots and must not be used as the active route specification. There are no active legacy `/financial`, subscription-plan, or payment-provider routes. Global Admin Manual Finance is separate from historical finance collections and does not add Agency/Agent finance routes.

## Authentication and user administration

Mounted at `/api/auth`.

| Method and path | Access | Request / response summary |
|---|---|---|
| `POST /register` | Public; rate-limited | Registration fields; `201` returns a safe user and token. Agent registration creates a pending application. |
| `POST /login` | Public; rate-limited | Credentials; returns a safe user and JWT on success. |
| `GET /me` | Authenticated | Returns the authenticated safe profile. |
| `PUT /me` | Authenticated | Updates allowed profile fields; returns `{ message, user }`. Role/email changes are not supported here. |
| `PATCH /me/password` | Authenticated | `{ currentPassword, newPassword }`; changes the password and invalidates existing tokens. |
| `POST /logout` | Authenticated | Invalidates current tokens; returns `{ message }`. |
| `GET /users` | Global Admin | Query: `page`, `limit`, `role`, `status`, `search`; returns `{ users, pagination, summary }`. |
| `PATCH /users/:id/agent-approval` | Global Admin | `{ status: "approved" \| "rejected" }`; returns `{ message, user }`. |
| `PATCH /users/:id/status` | Global Admin | `{ isActive: boolean }`; returns the status result; self/last-active-admin safety rules apply. |

## Properties, ownership, moderation, and media

Mounted at `/api/properties`.

| Method and path | Access | Response / behavior |
|---|---|---|
| `GET /` | Public | Approved, available listings; filters include keyword, listing type, property category, district, price bounds, sort, page, and limit. Returns a property array and pagination headers. |
| `GET /:id` | Public | One public property or an error response. Public fields are sanitized. |
| `GET /:id/video` | Public | Returns access information for an approved, available property's video when present. |
| `GET /agent/dashboard/metrics` | Approved Agent account context | Returns `{ accountId, metrics }`; metrics summarize property counts/prices by listing type. |
| `GET /agent/my-properties` | Agent or Admin | Returns the caller's account-scoped properties, or all for Admin. |
| `POST /` | Agent or Admin | Multipart property creation, including images and optional documents/video. Agent listings start pending; returns creation message and property. |
| `PUT /:id` | Owning Agent or Admin | Multipart update; preserves ownership checks and returns updated property data. |
| `DELETE /:id` | Owning Agent or Admin | Deletes only when historical transaction constraints allow; cleanup is queued for stored media. |
| `PATCH /:id/availability` | Owning Agent or Admin | Changes availability within listing-type lifecycle rules; returns `{ message, property }`. |
| `GET /documents/:propertyId` | Owning Agent or Admin | Returns the property's safe document metadata array. |
| `GET /documents/:propertyId/:documentId` | Owning Agent or Admin | Streams an authorized private document. |
| `DELETE /documents/:propertyId/:documentId` | Owning Agent or Admin | Removes an authorized document and queues media cleanup. |
| `GET /videos/:propertyId` | Owning Agent or Admin | Returns safe video metadata for the authorized property. |
| `DELETE /videos/:propertyId` | Owning Agent | Removes an owned property's video and queues cleanup. |
| `GET /admin/all` | Global Admin | Query: `page`, `limit`, `status`, `search`; returns `{ properties, pagination, summary }`. |
| `PATCH /:id/status` | Global Admin | `{ status: "pending" \| "approved" \| "rejected", rejectionReason? }`; rejection requires a 5–1000 character reason. Returns `{ message, property }`. |

Property categories are House, Apartment, and Land. Listing types are Sale and Rent. New Agent listings are pending; only approved and available properties are public. House/Apartment room counts are validated, and Land room counts are normalized to zero. Sale and Rent availability transitions are checked by the backend. Optional MAP coordinates are stored in `location.coordinates` on existing create/edit requests; there is no separate map endpoint. Property details show an interactive map and Google Maps directions only for valid saved coordinates.

## Inquiries

Mounted at `/api/inquiries`.

| Method and path | Access | Response / behavior |
|---|---|---|
| `POST /` | Authenticated Customer | `{ propertyId, message, phone? }`; creates an inquiry for an approved, available listing and returns `201 { message, inquiry }`. |
| `GET /agent` | Agent or Global Admin | Optional `status`, `page`, `limit`; Agent results are ownership-scoped, Admin can view all. Returns `{ inquiries, pagination, summary }`. |
| `GET /my-inquiries` | Authenticated Customer | Returns only the caller's inquiry array with sanitized property fields. |
| `PATCH /:id/status` | Owning Agent or Global Admin | `{ status: "contacted" \| "closed" }`; closed inquiries cannot be reopened. Returns updated inquiry/message. |

## Favorites

Mounted at `/api/favorites`; all routes require an authenticated Customer.

| Method and path | Response / behavior |
|---|---|
| `GET /` | Returns the caller's approved saved properties. |
| `POST /:propertyId` | Saves an eligible approved/available listing; duplicate favorites are rejected. |
| `DELETE /:propertyId` | Removes the caller's saved reference. |

## Agent accounts and Agency membership

`GET /api/agent/accounts` returns `{ accounts }` for an approved Agent. Agency routes are mounted at `/api/agency`, require an Agent identity, and resolve an authorized account context from the supported account selector.

| Method and path | Summary |
|---|---|
| `GET /api/agency/accounts` | Returns the caller's authorized account contexts. |
| `POST /api/agency` | Creates an Agency account; returns `{ account }`. |
| `GET /api/agency` | Returns selected Agency details and seat counts. |
| `GET /api/agency/members` | Returns active/invited members for the selected Agency. |
| `GET /api/agency/invitations/mine` | Returns current user's matching active invitations. |
| `POST /api/agency/invitations` | Owner/Admin invitation workflow, subject to membership checks. |
| `POST /api/agency/invitations/:id/accept` | Accepts an authorized invitation. |
| `DELETE /api/agency/invitations/:id` | Revokes an authorized invitation. |
| `PATCH /api/agency/members/:id` | Owner updates an eligible member role. |
| `DELETE /api/agency/members/:id` | Owner removes an eligible member, subject to contact reassignment. |
| `PATCH /api/agency/properties/:propertyId/contact` | Owner assigns a valid Agency member as a public property contact. |

Agency Owners and Agency Admins retain the established agency-financial permission decision; Agency Members must not access agency financial transactions or revenue. No active Agency finance API or UI is added by this release or documented in this active route list. Agency membership does not grant the global `admin` role.

## Agent verification

Mounted directly at `/api`:

| Method and path | Access | Response / behavior |
|---|---|---|
| `POST /verification-requests` | Agency/account Owner Agent | Creates a pending request; returns `201 { verificationRequest }`. |
| `GET /admin/verification-requests` | Global Admin | Paginated pending requests; returns `{ requests, pagination }`. |
| `PATCH /admin/users/:id/verification` | Global Admin | Reviews/removes verification; transactionally returns user, request, and audit result. |

## Global Admin Manual Finance

Mounted at `/api/admin/finance`. Every route is protected by authentication and `authorize("admin")`; Agency role membership does not grant access.

| Method and path | Request | Success response |
|---|---|---|
| `POST /payments` | `Idempotency-Key` header plus `{ category, amount, paymentDate?, externalReference?, description }`; categories: `commission`, `service_fee`, `subscription` | `201 { payment, replay: false }`; same-key/same-normalized-payload retry returns `200 { payment, replay: true }`; different payload for the key conflicts. New payment is Pending. |
| `GET /payments` | Optional `page`, `limit`, `search`, `category`, `status`, `from`, `to` | `{ payments, pagination: { page, limit, total, totalPages } }`; `page` and `limit` are numbers; `total` and `totalPages` are exact decimal strings. |
| `GET /summary` | Optional `from`, `to` | `{ currency, revenue: { totalCents, subscriptionCents, commissionCents, serviceFeeCents }, statuses: { pending, verified, rejected } }`; each status contains decimal-string `count` and `amountCents`. Monetary amounts and counts are exact decimal strings. Only Verified payments are included in revenue. |
| `GET /payments/:id/audit` | Payment ID | `{ events }`, chronologically ordered; `404` if payment does not exist. |
| `PATCH /payments/:id/verify` | Payment ID | `{ payment, event }`; only Pending can transition. |
| `PATCH /payments/:id/reject` | `{ reason }` (3–1000 trimmed characters) | `{ payment, event }`; only Pending can transition. |

Payment create/reserve/audit writes and status-transition/audit writes use MongoDB transactions. Required unique and query indexes on the three new collections must be explicitly provisioned and verified before writes are enabled. The application has `autoIndex` disabled, does not provision indexes at startup, and fails closed when required indexes are absent or mismatched. Provision with `cd backend && npm run provision:manual-finance-indexes` against the intended database only after deployment planning and before enabling writes. The script is repeatable, verifies definitions, and does not drop unrelated indexes. Its verifier uses a strict allowlist, so any additional non-`_id` index on these collections, even a harmless one, can cause verification to fail and finance writes to remain blocked. Review unexpected indexes and reconcile the index policy before enabling writes; do not blindly drop indexes. No target database indexes were verified by this documentation audit.

## Health and errors

`GET /api/health` returns `200` when the database connection is ready and `503` otherwise. Validation and authorization failures generally return JSON with a stable `code` where provided and a user-facing `message`; exact status/body is endpoint-specific. Internal database details and raw CastError values are not returned to clients. Safe Manual Finance CastError diagnostics are opt-in through `MANUAL_FINANCE_CAST_DIAGNOSTICS=true` and are not part of the response body.

## Verification status

On 2026-12-28, the backend automated suite passed 304/304 and the frontend automated suite passed 23/23; frontend lint and production build passed. See [Current release scope](../CURRENT_RELEASE_SCOPE.md) for test commands, reported manual observations, and unverified live/browser/database checks. This reference was checked against source routes; it is not a claim that the application is deployed or that target database indexes have been provisioned.
