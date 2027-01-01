> **Historical document:** This report records an earlier implementation or audit state. It is not a description of the current application scope or active APIs. See [Current release scope](../CURRENT_RELEASE_SCOPE.md) for the present feature boundary.

# HantiRaad — Final Comprehensive Project Audit

**Review type:** Independent, read-only source review
**Scope:** Repository files visible in the supplied workspace, including backend, frontend, tests, configuration examples, and audit documentation
**Review date:** 2026-12-24 (workspace date)
**Verdict:** **INSUFFICIENT EVIDENCE**

## 1. Executive summary

The implementation has substantial server-side controls: JWT authentication with account/session checks, role gates, approved-agent checks, property ownership scoping, property moderation and availability filters, upload restrictions, financial admin authorization, and transaction verification/refund logic. The source also has broad backend API test files and a small frontend test suite.

Release readiness cannot be approved from this review. The Git baseline could not be read in this execution environment, and all requested test commands were launched from a Windows UNC path. Both `npm test` invocations exited successfully while reporting **0 tests**, so they provide no validation. Lint and build did not run because the local executables were not found from the UNC-launched process. No browser inspection was performed. The current state therefore needs a valid native-path Git check and test run before release.

One confirmed scalability finding is that financial CSV export loads every matching transaction into memory without pagination or an export limit. Several dashboard collection paths also appear to return complete collections. No confirmed critical or high-severity vulnerability was established by the static review performed here. This is not a penetration test or full runtime verification.

## 2. Project overview and technology stack

HantiRaad is a Somali/English USD real-estate marketplace for Hargeisa/Somaliland. The repository contains a React/Vite frontend and an Express/Mongoose backend, MongoDB persistence, JWT and bcrypt authentication, Cloudinary image storage, Recharts dashboards, and Node test-runner/Supertest test files.

Financial routes provide record entry, verification/rejection, summaries, and CSV export. The inspected code indicates a **manual record-keeping and verification system**; no payment gateway integration was found in the reviewed source. Consequently, the code does not itself initiate or settle buyer payments, seller payouts, or refunds.

## 3. Repository and Git baseline

Expected branch and commit from the brief: `feat/phase-1-security-auth` at `d3abb49564cd5cd06e4cce48344953630a94b73c`; Phase 1 ancestor expected: `423c04868f18e74608c7960d74050f9963f84d14`.

The repository is located at the provided WSL UNC path. Git invoked from that path failed with `Unable to read current working directory: Function not implemented`. Attempting the native WSL path was denied by the execution environment. Therefore current branch, HEAD, ancestry, recent history, and complete working-tree status **could not be independently confirmed**. Existing Phase 2 documentation states a different HEAD (`423c048...`) than the baseline requested in this brief and contains historical working-tree claims; those are not treated as current evidence.

The two known backup files were listed and read-only access was used. They were not intentionally changed. Because Git status and hashes could not be obtained, final byte-for-byte preservation and current untracked/modified status cannot be certified.

## 4. Architecture assessment

The backend is organized by routes, models, middleware, config, utilities, and one cleanup worker. Feature logic remains concentrated in route modules, particularly `propertyRoutes.js` and `financialRoutes.js`; this makes those modules large and couples HTTP handling, validation, persistence, and external-service cleanup. This is a maintainability concern, not a demonstrated runtime defect.

The frontend has pages, shared components, contexts, API utilities, and translation resources. Several dashboard/page files are large and contain their own bilingual message helpers, creating multiple localization patterns. Lazy-loaded route pages and chart components are present. No circular dependency was established in the inspected paths.

## 5. Feature-by-feature review

### Authentication and authorization

`authMiddleware.js` and the auth routes implement bearer JWT validation, active-account/session-version checks, role authorization, and agent approval gating. Frontend route guards improve navigation but are not the authorization boundary. Backend route middleware is applied for financial and protected property/inquiry operations. Password handling uses bcrypt; `server.js` refuses startup without a sufficiently long JWT secret. Rate limiting, Helmet, JSON body limits, CORS origin checks, and explicit trust-proxy parsing are present.

Logout is client-side token removal plus server-side token-version invalidation as described in the Phase 1 implementation history; source-level checks are present, but runtime execution was not verified in this audit. No claim is made about dependency advisories because dependency audit execution was not available.

### Database and data integrity

Mongoose models declare enum, range, required, and custom validations. Property indexes cover public listing, category/type/price filters, and agent-created listings. Financial transaction amounts are constrained to positive values and two decimal places; currency is fixed to USD; refund references and verification metadata are modeled. These controls provide useful safeguards, though application-level workflows still carry important invariants.

### Property business rules and visibility

The `Property` model rejects land rental and rented land availability, and clears irrelevant room counts for land. The property routes validate category/listing type and public list/detail queries filter to approved and available records. Agent property paths include ownership checks, and an admin all-properties path exists. Source inspection supports the stated land, visibility, and ownership rules; test execution was not successfully completed here.

Property creation and updates include image validation and Cloudinary cleanup handling. Search has category/listing/location/price/keyword query logic and pagination in the public listing path. Search boundary behavior is not runtime-verified.

### Customer experience

Frontend routes and pages exist for home/search, property details, login/register, profile, favorites, inquiries, and WhatsApp/phone contact. The request contained no actual browser verification, and none was performed. Mobile layout, keyboard behavior, contrast, and screen-reader usability remain unverified.

### Agent dashboard

Agent dashboard, approval status page, property and inquiry APIs are present. Server checks remain authoritative for approval and ownership. Dashboard workflows, image replacement behavior, loading/error feedback, and language switching were not browser-tested.

### Admin dashboard

Admin UI includes user/agent/property/inquiry management and financial dashboard components. Backend routes enforce admin authorization for financial management and admin-specific actions. Existing Phase 2 reports describe additional confirmation dialogs and localization changes, but their claimed test outcomes could not be reproduced in this environment. A last-admin/self-deactivation safeguard is documented in prior review material and is represented in existing test files; execution remains unverified.

### Financial system — high priority

`financialRoutes.js` applies `protect` and `authorize("admin")` to its router. The create path validates amount and transaction type, requires original transaction references for refunds, and checks cumulative refund amounts. Verification uses pending-state matching and a serialization mechanism for refund verification. Reject and verify paths use state-constrained updates. The model constrains amount precision/range and USD currency. Summary calculations use aggregation over verified records and distinguish transaction types.

This is an administrative ledger/verification feature, not evidence of payment processing. Manual entries can still be duplicated: the inspected schema has no unique transaction/reference constraint and the create route does not show an idempotency key. Because repeated records may sometimes be legitimate, this is recorded as a **suspected operational risk**, not a confirmed defect. Financial export has no pagination/maximum result bound (finding F-01).

CSV escaping includes formula-injection neutralization in the export helper. This was inspected statically and not exercised with spreadsheet software. Reports may include populated user names; access is admin-only, but deployment data-minimization expectations should be reviewed.

### Cloudinary and image handling

Cloudinary credentials are read from environment variables and are not printed in this report. Multer memory upload, file count/size controls, image type checks, HTTPS URL validation, public-ID-based cleanup, and cleanup queue/worker code are present. Cloudinary behavior and failure recovery were not exercised against a service. Orphan cleanup remains dependent on worker and provider behavior.

### Localization and accessibility

Somali and English dictionaries exist, and frontend tests are written for dictionary parity and static translation-key coverage. The full UI also contains local bilingual helpers, so dictionary parity does not establish complete language coverage. Actual translation quality and visual accessibility were not verified. No claim of complete localization is made.

### API design

Routes use resource-oriented paths and methods, role gates, validation, pagination for public property listing, and response codes. Error response shape is not completely uniform: central errors, route errors, rate-limit responses, and unknown-route responses differ in fields. That inconsistency is a maintainability/API-client concern; no breakage was established. No API contract documentation was found beyond the API inventory audit document.

### Testing and reliability

Test files cover authentication/security, property create/edit/listing/moderation, inquiries, favorites, admin users, and financial behavior. Frontend tests cover session/API utilities, localization/error mapping, and WhatsApp formatting. There are no observed browser/E2E test files in the enumerated project inventory. The actual test commands in this review discovered zero tests due the UNC working directory; detailed results are in the test report.

### Performance and scalability

Public property listing uses pagination and relevant compound indexes. The financial export query loads all matched transactions and then builds the full CSV in memory; this becomes a resource and response-time risk as ledger volume grows. Admin dashboard requests also appear to retrieve complete user/property/inquiry collections, and Phase 2 audit notes already identify admin pagination as deferred. These are current scalability limitations, not measured performance benchmarks.

### Configuration and deployment readiness

Backend and frontend `.env.example` files exist. Backend startup validates JWT secret presence/length and database connection, configures Helmet/CORS/body limits/rate limiting, and handles SIGINT/SIGTERM shutdown. Frontend environment config contains the public API URL. Production deployment, HTTPS, proxy hop configuration, health checks, actual allowed origins, and Cloudinary/MongoDB setup require environment-specific verification. No secret values were read into the report.

## 6. Role and permission matrix

| Capability | Guest | Customer | Agent | Admin |
|---|---:|---:|---:|---:|
| Browse approved and available listings | Yes | Yes | Yes | Yes |
| Manage favorites / submit inquiries | No | Own records | No customer actions | Admin inquiry management |
| Create/manage property listing | No | No | Own properties, approved agents | Admin moderation/management |
| View agent inquiries | No | No | Scoped to own listings | Admin view/manage path |
| Manage users/agent approval | No | No | No | Yes |
| Manage/verify financial ledger | No | No | No | Yes |

This matrix reflects routes and pages inspected; it is not a dynamic authorization test result.

## 7. Previous audit verification

`PHASE_2_AUDIT_REPORT.md` and `PHASE_2_IMPLEMENTATION_REPORT.md` were read. The implementation report claims fixes for the Phase 2 localization, WhatsApp, detail-page, dashboard confirmation, and error-code findings, with backend/frontend test results. Current source includes the corresponding utility, component, and translation patterns described there. However, the documented test totals were not reproducible here, and current Git history could not be obtained. Mark those fixes **source-present, runtime/commit status not independently verified**.

Phase 0/1 protections are represented in current source: secret validation, trust-proxy restrictions, role/approval middleware, token-version checks, and auth/security test files. Whether later commits weakened them cannot be proven without Git history; static code inspection found these protections present.

## 8. Confirmed findings

The actionable confirmed finding is F-01 in the findings register: financial CSV export is unbounded. No critical or high finding was confirmed in the inspected paths. Test execution failures are documented as verification limitations, not application defects.

## 9. Suspected risks

- Duplicate ledger entries may be recorded because transaction creation has no visible idempotency key or uniqueness rule. Intentional repeated entries are possible, so impact requires an operational policy decision.
- Admin collections and CSV generation may consume excessive memory/time at larger data volumes.
- Visual accessibility, responsive layout, real service integration, and end-to-end authorization behavior remain unverified.
- Current branch/HEAD and working-tree status remain unknown in this environment.

## 10. Positive findings

- Strong baseline security middleware and backend role/ownership checks are present.
- Public property visibility predicates enforce approved plus available.
- Land rental restrictions exist in both route and model logic.
- Financial amount precision/range checks, admin-only access, state-constrained verification, and refund controls are present.
- CSV formula-injection neutralization is implemented.
- Cloudinary cleanup is designed around provider public IDs and a cleanup worker.
- Existing test source covers many high-value backend workflows.

## 11. Release blockers

No confirmed code vulnerability was classified as a release blocker in this partial static review. **Release approval is blocked by insufficient verification evidence**: establish Git baseline from native WSL, run the actual backend and frontend test suites, lint, and build from native paths, then review any failures. This is an evidence gate, not a claim that the application has a confirmed release-blocking defect.

## 12. Remediation roadmap

See `FINAL_AUDIT_REMEDIATION_ROADMAP.md`. P0/P1 contain no confirmed source defect from this review. P2 addresses bounded financial export and duplicate-entry policy/idempotency. P3 addresses collection scalability. P4 addresses route-module and error-response consistency.

## 13. Final release-readiness verdict

**INSUFFICIENT EVIDENCE.** The visible source contains meaningful security and business-rule controls, but baseline and test/build verification could not be established. Complete the safe verification steps in the test report before making a release decision.
