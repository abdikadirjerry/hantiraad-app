# Current release scope

The current HantiRaad release is a property marketplace with a Global Admin-only basic manual finance ledger. Administrators can manually record Commission, Service Fee, and Subscription payments as Pending, then verify or reject them with an append-only audit trail. Only Verified payments count toward revenue. The feature uses integer USD cents and does not integrate ZAAD/eDahab or any payment provider. It does not add Agency/Agent finance APIs or UI. Approved agents can use core listing and property-management features without a paid subscription.

## Global Admin Manual Finance

Manual Finance is available only to users authorized with the global `admin` role, through AdminDashboard. It does not add Agency or Agent finance routes or screens and does not change the established agency-finance permission decision: Agency Owners and Agency Admins are the authorized agency actors; Agency Members must not access agency financial transactions or revenue. All endpoints described in this feature are Global Admin-only. Manual payments are stored in the separate `ManualPayment`, `ManualPaymentAuditEvent`, and `ManualFinanceLedgerState` collections; historical finance records are not migrated, overwritten, or reinterpreted.

An Admin records a USD payment in one of three categories: Commission, Service Fee, or Subscription. Every new record starts Pending. A Pending record can be Verified or Rejected; rejection requires a reason of 3–1000 characters. Creation and successful review transitions persist append-only audit events with actor and timestamp. Payment records cannot be edited or deleted through the protected application model APIs. Idempotency keys are unique and retained with their payment records; a retry using the same key and normalized payload replays the existing result, while a different payload returns a conflict.

All amounts are parsed from decimal strings into integer cents and stored as BSON Decimal128. A singleton ledger reservation is performed in the same transaction as payment and audit creation; the configured aggregate ceiling is enforced atomically. Summary amounts are aggregated exactly, and only Verified payments contribute to Total Revenue and the independently calculated Commission, Service Fee, and Subscription totals. Pending, Verified, and Rejected status summaries remain separate from revenue. These guarantees depend on MongoDB transaction support and the explicitly provisioned, verified indexes described below.

Mongoose `sanitizeFilter` remains enabled globally. Trusted operators are limited to server-generated filter conditions: the atomic ledger reservation `$lte` condition and the payment-history date range used by the list query are wrapped with `mongoose.trusted()`. User-provided filter values are validated and are not marked trusted. The aggregation pipeline keeps its independently constructed date filter. Global sanitization is not disabled.

Payment history supports search, category/status/date filters, exact decimal-string pagination metadata, and per-payment audit history. The UI formats monetary amounts and large counts without converting the underlying integer strings to JavaScript Number. Manual entry in the Subscription category is a one-time recorded payment only. Subscription plans, recurring billing, automated subscription management, and subscription entitlements remain out of scope.

### Verification evidence

Full local automated verification performed on 2026-12-28:

- `cd backend && npm test` — **304 passed, 0 failed**. The suite uses isolated in-memory MongoDB instances, including a replica set for transaction tests; it did not use Atlas or production data.
- `cd frontend && npm test` — **23 passed, 0 failed**.
- `cd frontend && npm run lint` — passed.
- `cd frontend && npm run build` — passed.
- `git diff --check` — passed.

The backend tests include synthetic Manual Finance API requests and local test-database writes for lifecycle, concurrency, rollback, idempotency, authorization, and persistence assertions. They do not establish the target database's index state or live backend behavior. Browser visual QA, live-server checks, deployment verification, and target database index provisioning were not performed. No real payment request is represented by these automated test results.

Requester-reported manual browser observations (provided for documentation; not repeated during this review):

1. Admin Finance page opened successfully.
2. A Subscription payment for $10 was recorded as Pending.
3. Revenue totals remained $0 while it was Pending.
4. The Subscription $10 payment was Verified successfully.
5. Total Revenue became $10 and Subscription became $10.
6. The Verified payment and totals persisted after refresh.
7. A Commission payment for $100 was recorded as Pending.
8. Reject required a reason.
9. The Rejected payment remained recorded after refresh.
10. The Rejected payment did not affect verified revenue.

Before enabling Manual Finance writes against a database, provision and verify its indexes from the backend directory with `npm run provision:manual-finance-indexes`. Run this command after deploying the finance models and before allowing payment creation or status transitions. The declared keys are: unique `ManualPayment { reference: 1 }`; unique `ManualPayment { idempotencyKey: 1 }`; `ManualPayment { status: 1, paymentDate: -1, createdAt: -1 }`; `ManualPayment { category: 1, status: 1, paymentDate: -1 }`; unique `ManualFinanceLedgerState { key: 1 }`; unique `ManualPaymentAuditEvent { paymentId: 1, action: 1 }`; `ManualPaymentAuditEvent { paymentId: 1, createdAt: 1 }`; and `ManualPaymentAuditEvent { createdAt: -1 }`. The verifier compares full relevant index semantics, including options, rather than treating a same-name partial or hidden index as equivalent. It also applies a strict allowlist: any additional non-`_id` index on these collections, even a harmless one, causes verification to fail and finance writes to remain blocked. Provisioning is safe to repeat; it fails on conflicting or unexpected definitions and does not drop or replace unrelated indexes. Review unexpected indexes and reconcile the index policy before enabling writes; do not blindly drop indexes. The application keeps `autoIndex` disabled and rejects finance writes with a service-unavailable response if a required index is missing or mismatched. Ordinary server startup never provisions indexes. The Mongoose model guards cover ordinary application model APIs; raw collection/native-driver calls bypass those guards, and no production finance route uses such a bypass. The target database indexes were not provisioned or verified in this review.

The marketplace retains normal authentication, agent approval, property ownership and account isolation, agency roles, moderation, listing lifecycle, inquiries, and search/discovery rules. Agency management permissions are based on account role and ownership. Normal ownership of properties within personal and Agency accounts remains part of account management; account-to-account property ownership transfer is out of scope.

Property Ownership Transfer and Property Archive, including archive/restore operations, are out of the current release scope and are not available through active application routes or interfaces. Existing property and transfer records, archive metadata, transaction history, database collections, and backups are preserved. Deletion of a property with transaction history is blocked to preserve the property and its historical records.

Global Admins may manually record a one-time payment in the Subscription category. Subscription plans, recurring billing, automated subscription management, subscription entitlements, refunds, adjustments, property transactions, ownership transfers, and archive/restore remain outside the current release. The new manual finance implementation uses separate collections and does not delete, migrate, overwrite, or reinterpret historical finance records. No payment-provider integration or finance background worker is included. Property deletion still checks the historical `propertytransactions` collection and blocks deletion when a record exists; this read-only compatibility check preserves linked property history without loading a retired transaction model.

## Property MAP scope

Basic MAP support is implemented through the existing property create/edit APIs: agents may select coordinates by clicking the map, drag the pin, or clear the selection. Coordinates are an optional numeric latitude/longitude pair in `location.coordinates`, with latitude from -90 to 90 and longitude from -180 to 180. A property details page displays the map and a Google Maps directions link only when saved coordinates are valid. There is no separate map API, geocoding, or location-based search feature.

Older audit documents describe historical implementation plans, APIs, test counts, and findings. Their historical banners mean those snapshots are not current release or API specifications. Use the current [API reference](audit/API_INVENTORY.md) and this scope document for active functionality. Backup files `backend/routes/propertyRoutes.js.backup` and `frontend/src/pages/AgentDashboard.jsx.backup` are preserved unchanged.
