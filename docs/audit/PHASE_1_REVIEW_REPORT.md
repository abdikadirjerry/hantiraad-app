> **Historical document:** This report records an earlier implementation or audit state. It is not a description of the current application scope or active APIs. See [Current release scope](../CURRENT_RELEASE_SCOPE.md) for the present feature boundary.

# HantiRaad — Phase 1 Independent Review Report

**Review Date:** 2026-12-24
**Branch:** `feat/phase-1-security-auth`
**Starting Commit / HEAD:** `80b82656ec03dca40060572d2da667d83314669a`
**Review Mode:** Strict review-only audit. No source, configuration, test, or implementation file was modified; nothing was committed, pushed, merged, deployed, or deleted; `.env` contents were not read. Only this report was added.
**Backups Preserved:** `backend/routes/propertyRoutes.js.backup` (31,058 bytes, Dec 22 18:43) and `frontend/src/pages/AgentDashboard.jsx.backup` (43,042 bytes, Dec 22 02:10) remain untracked and unchanged.
**Verification Basis:** Full source/diff inspection plus the prior Phase 1 verification evidence (194/194 backend tests PASS, frontend ESLint PASS, Vite build PASS, `git diff --check` PASS). This review did not rerun the suites.

**Final Verdict:** **CONDITIONAL PASS — POLISH REQUIRED**

---

## 1. Executive Verdict

Phase 1 implements the intended security and functionality work cleanly in the backend: JWT verification, `tokenVersion` revocation, deactivation invalidation, dummy-bcrypt login timing equalization, per-user rate limiters, strict shared validators, ownership/IDOR checks, land room-count coercion, HTTPS-only image validation, financial validation hardening, CORS/error-log cleanup, and frontend validation alignment are all present and covered by existing or new tests. No critical authentication bypass, broken IDOR check, or new dependency was found.

However, two medium session-handling race conditions in the new frontend auth flow and one low-severity backend revocation edge case remain. None is a broad authorization bypass, but all three are defects in code being introduced by Phase 1 and have small, targeted fixes. The final verdict is therefore **CONDITIONAL PASS — POLISH REQUIRED**, not unconditional approval.

### 1.1 Findings Register

| ID | Severity | Result | Exact Location(s) | Summary |
| --- | --- | --- | --- | --- |
| P1-F01 | MEDIUM | **WARNING** | `frontend/src/context/AuthContext.jsx:36-37, 58-106`; `frontend/src/App.jsx:142-158`; `frontend/src/pages/Login.jsx:54-85`; `frontend/src/pages/Register.jsx:75-108` | Startup `/auth/me` sync can overwrite or clear a newer login/logout because the async effect has no session-generation/token guard, and public login/register routes are usable while `loading` is true. |
| P1-F02 | MEDIUM | **WARNING** | `frontend/src/api/axios.js:29-57`; `frontend/src/context/AuthContext.jsx:45-56` | Axios clears `localStorage["user"]` on any non-auth-flow `401` (or deactivated `403`) without checking that the failed request used the current session token; a stale in-flight request can log out a newly authenticated user. |
| P1-F03 | LOW | **WARNING** | `backend/routes/authRoutes.js:481-487`; `backend/middleware/authMiddleware.js:34-48`; `backend/tests/admin-user-management.test.js:152-166` | `tokenVersion` increments only when an active account is deactivated. Reactivating a pre-Phase-1 inactive account (version already `0`) leaves old tokens valid and can revive them. |
| P1-F04 | LOW | **WARNING** | `backend/models/User.js:22-31`; `backend/routes/authRoutes.js:249-261, 486-487` | Legacy accounts with phones accepted by the old weak validator (e.g. `123abc4567`) now fail schema validation on profile/status `.save()`, potentially blocking profile updates or admin deactivation until data is migrated. |
| P1-T01 | LOW | **WARNING** | `backend/tests/phase1-security.test.js:207-255, 345-371, 405-439`; no frontend test suite | Coverage gaps: no per-user limiter-isolation tests, no regression test for legacy-inactive reactivation, no frontend tests for session races, and test connections bypass `connectDB` so global `sanitizeFilter: true` is not active in tests. |
| P1-P01 | N/A | **PASS** | `backend/middleware/authMiddleware.js:4-66` | JWT verification, active-account check, and `tokenVersion` check are correctly enforced. |
| P1-P02 | N/A | **PASS** | `backend/routes/authRoutes.js:17-19, 43-68, 92-210, 272-356` | Registration/login/password/logout hardening is present as claimed. |
| P1-P03 | N/A | **PASS** | `backend/routes/authRoutes.js:358-507`; `backend/tests/admin-user-management.test.js:138-231` | Admin authorization, strict IDs, self-deactivation and last-admin protections are correctly implemented (except the legacy reactivation edge in P1-F03). |
| P1-P04 | N/A | **PASS** | `backend/routes/propertyRoutes.js:702-735, 961-985, 1070-1076, 1118-1121` | Property ownership/admin checks, pre-Multer authorization, and role boundaries are correct; no cross-owner bypass found. |
| P1-P05 | N/A | **PASS** | `backend/routes/inquiryRoutes.js:15-183`; `backend/routes/favoriteRoutes.js:25-165`; `backend/routes/financialRoutes.js:16, 271-306` | Inquiry, favorite, and financial route scoping/authorization checks are correct and consistent. |
| P1-P06 | N/A | **PASS** | `backend/utils/validators.js:7-100`; `backend/models/Property.js:97-107, 162-185`; `backend/routes/propertyRoutes.js:245-355` | Shared strict validators, land coercion, and HTTPS image validation are implemented and wired into routes/models. |
| P1-P07 | N/A | **PASS** | `backend/server.js:130-147, 193-257`; `backend/routes/propertyRoutes.js:927-938` | CORS rejection safely returns `403` without stack logging; error logging limited to `5xx`; raw `cleanupFailures` removed from the response body. |
| P1-P08 | N/A | **PASS** | `frontend/src/utils/validation.js:1-16`; `frontend/src/App.jsx:40-114`; `frontend/src/pages/Login.jsx:45`; `frontend/src/pages/Register.jsx:58-68`; `frontend/src/pages/Profile.jsx:147, 235`; `frontend/src/translations/translations.js:77, 98, 275, 295` | Frontend validation alignment and route loading guards are correctly wired for the non-race paths. |
| P1-P09 | N/A | **PASS** | Full diff/status reviewed | Scope is clean: 22 expected tracked modifications, expected untracked files, untouched backups, no dependency/config changes, no Phase 2 work. |

### 1.2 Detailed Warning Findings

#### P1-F01 — Startup session sync can overwrite or clear a newer login/logout — **WARNING / MEDIUM**
- **ID:** P1-F01
- **Severity:** MEDIUM
- **Result:** WARNING
- **Location:** `frontend/src/context/AuthContext.jsx:36-37` (initial state), `58-106` (mount sync effect), `74-84` (success overwrite), `88-92` (failure clear), `108-112` (`login`), `129-131` (`logout`); `frontend/src/App.jsx:142-158` (login/register are public and not loading-gated); `frontend/src/pages/Login.jsx:54-85`; `frontend/src/pages/Register.jsx:75-108`.
- **Explanation:** The mount effect captures `storedUser` once. `login()` updates `localStorage["user"]` and React state immediately but does not cancel the in-flight `GET /auth/me` request. When that old request later resolves, the success branch persists `{...data_from_old_token, token: storedUser.token}` and calls `setUser`, replacing the newer session with the old user/token. If the old request fails with `401`/`403`, the catch block calls `clearSession()` (and the interceptor dispatch also clears React state), destroying the newer session. A logout during pending sync can similarly be undone by a late success response. Public `/login` and `/register` are rendered while `loading` is true, so this is reachable during startup on a slow response.
- **Repro:** 1) Put a stale/earlier session token for user A in `localStorage["user"]`. 2) Reload the app with network throttling so `GET /api/auth/me` is delayed. 3) Immediately open `/login` (or `/register`) and sign in as user B; `login(B)` persists B. 4) Let the old `/auth/me` complete. If A's token is still valid, A's data and token overwrite B in storage/state; if A's token is invalid, `clearSession()`/the 401 interceptor clears B and logs out. Expected: newest session wins; actual: stale async response wins.
- **Recommended correction:** Capture the token/generation at sync start and, before `persistUser`, `setUser`, `clearSession`, or `setLoading`, verify that the current stored token still equals the captured token (or use a monotonically increasing session-generation ref). Ignore stale responses. Gate `/login` and `/register` on `loading` (or disable their submits while startup sync is pending) and ensure `logout()` invalidates the sync generation. Add a regression test/useful manual smoke test for the delayed-`/auth/me` scenario.

#### P1-F02 — Stale 401/403 response clears a newer session token — **WARNING / MEDIUM**
- **ID:** P1-F02
- **Severity:** MEDIUM
- **Result:** WARNING
- **Location:** `frontend/src/api/axios.js:29-57` (response interceptor, especially `41-54`); `frontend/src/context/AuthContext.jsx:45-56` (event handler).
- **Explanation:** The response interceptor unconditionally removes `localStorage["user"]` and dispatches `AUTH_UNAUTHORIZED_EVENT` for `401` (excluding only `/auth/login` and `/auth/register`) and for `403` messages matching `/deactivated/i`. It never compares the failed request's `Authorization` header with the currently stored user's token. Any slow request started under token A that returns `401` after the user has logged in as B clears B's session. This affects the startup `/auth/me` request and other background requests such as favorites fetches (`frontend/src/context/FavoritesContext.jsx` uses the stored token).
- **Repro:** 1) Authenticate as A and start a request carrying `Authorization: Bearer <tokenA>` (for example, throttle `/api/auth/me` or a favorites call). 2) While it is pending, log in as B (storage now holds B's token). 3) Allow A's request to return `401` (or `403 "Your account has been deactivated."`). 4) Observed behavior: `localStorage["user"]` for B is removed and the auth event sets React `user` to null, logging out B. Expected: stale response for A must be ignored because its token no longer matches the active session.
- **Recommended correction:** Extract the request's Bearer token from `error.config.headers.Authorization` and the current stored user's token; only clear/dispatch if the request token matches the current token (or if there is no active session). Treat missing request Authorization as non-destructive when a current session exists. Combine with the session-generation guard from P1-F01.

#### P1-F03 — Legacy inactive account reactivation can revive old tokens — **WARNING / LOW**
- **ID:** P1-F03
- **Severity:** LOW
- **Result:** WARNING
- **Location:** `backend/routes/authRoutes.js:481-487` (increment only when `!isActive && targetUser.isActive`), `backend/middleware/authMiddleware.js:34-48` (`isActive` check and missing `tokenVersion` defaults to `0`), existing compatibility test `backend/tests/auth-profile.test.js:245-259`, existing reactivation test `backend/tests/admin-user-management.test.js:152-166`.
- **Explanation:** The implementation report states that reactivation does not revive old tokens. That holds for an active account deactivated through the new endpoint, because the deactivation branch increments `tokenVersion`. It does not hold for an account that was already inactive before deployment (deactivated by the pre-Phase-1 code, which did not increment `tokenVersion`) or otherwise inactive with version `0`. Reactivating (`isActive: true`) skips the increment, so an old unexpired token (whose `tokenVersion` is `0`, or which predates `tokenVersion` and is treated as `0`) passes the middleware version check and becomes valid again. The window is bounded by the old token's 7-day expiry, but the behavior contradicts the stated revocation guarantee.
- **Repro:** 1) Create/use a user with `isActive: false` and `tokenVersion: 0` (simulating a pre-deployment deactivated account; the existing test at `admin-user-management.test.js:152-154` manually saves exactly this state). 2) Hold an old token for that user from before deactivation (payload `tokenVersion: 0` or no `tokenVersion`). 3) Admin sends `PATCH /api/auth/users/:id/status` with `{ isActive: true }`; version remains `0`. 4) `GET /api/auth/me` with the old token returns `200` instead of `401`.
- **Recommended correction:** Increment `tokenVersion` whenever the account's status actually changes (both active→inactive and inactive→active), for example `if (targetUser.isActive !== isActive) targetUser.tokenVersion = (targetUser.tokenVersion ?? 0) + 1;`, then save. Fresh login after reactivation will naturally receive the new version. Add a regression test for legacy-inactive → active invalidation.

#### P1-F04 — Legacy invalid phone values can break profile/admin saves — **WARNING / LOW**
- **ID:** P1-F04
- **Severity:** LOW
- **Result:** WARNING
- **Location:** `backend/models/User.js:22-31` (schema validator), `backend/routes/authRoutes.js:249-261` (`PUT /me` calls `req.user.save()`), `backend/routes/authRoutes.js:486-487` (admin status calls `targetUser.save()`).
- **Explanation:** The pre-Phase-1 registration/login/phone validator accepted arbitrary strings with at least 7 digits and length ≤20 (for example `123abc4567`). The new schema-level `isValidPhone` correctly rejects such values, but existing database records created under the old rule are not migrated. Such a user can log in (login does not save the document), but any `PUT /me` profile save or admin status change that calls `.save()` will trigger schema validation and return `400 Validation failed.`, blocking normal account management. This is the same class of migration risk that was documented for legacy non-HTTPS property images.
- **Repro:** Insert or use a legacy user with `phone: "123abc4567"` (valid under the old validator) and valid required fields. Attempt `PUT /api/auth/me` with only a new `name` (or `PATCH /api/auth/users/:id/status` as admin); observed `400` phone validation error, expected profile/status update or clean data-migration outcome.
- **Recommended correction:** Before production deployment, audit/migrate legacy `User.phone` values to the strict format (or explicitly handle/repair invalid legacy phones) and add a one-off cleanup check. For non-phone-only admin transitions, consider a targeted update that does not revalidate unrelated fields only if data migration is not feasible.

#### P1-T01 — Regression coverage gaps — **WARNING / LOW**
- **ID:** P1-T01
- **Severity:** LOW
- **Result:** WARNING
- **Location:** `backend/tests/phase1-security.test.js:207-255` (deactivation test covers active→inactive→active only), `345-371` (password limiter only one user), `405-439` (inquiry limiter only one customer); `backend/config/db.js:8` vs test setup using direct `mongoose.connect`; no frontend test files/runner.
- **Explanation:** Existing tests are strong for the fixed security paths (validators, CORS, expired/forged tokens, stale `tokenVersion`, deactivation, registration coercion, admin token lifetime, dummy compare, limiter blocks, cross-agent availability, property land/image model validation, financial validation). Remaining gaps: (a) no test that one user's limiter bucket does not block another user, and no assertion that successful password changes are skipped by `skipSuccessfulRequests`; (b) no test for P1-F03 legacy-inactive reactivation; (c) no frontend automated coverage for P1-F01/P1-F02 race behavior (repository has no frontend test runner, so this is partly a framework limitation); (d) tests connect with `mongoose.connect` directly and never call `connectDB()`, so the production `mongoose.set("sanitizeFilter", true)` at `backend/config/db.js:8` is not active during test execution.
- **Repro:** Inspect the referenced test blocks: the reactivation test at `admin-user-management.test.js:152-166` never asserts token invalidation; the two new limiter tests only exercise a single account and never send a request for a second account; no test references `sanitizeFilter` or the Axios/AuthContext race; `frontend/package.json` has no test script/framework.
- **Recommended correction:** Add lightweight backend regression cases for P1-F03, per-user limiter isolation/success-skip behavior, and (if desired for harness accuracy) set/assert `sanitizeFilter` in test setup or route through `connectDB`-equivalent setup. For frontend, at minimum add manual smoke-test steps for delayed `/auth/me` + login/logout; automated frontend testing remains a documented Phase 4 item.

### 1.3 Verified PASS Findings

- **P1-P01 — PASS — JWT/auth middleware:** `backend/middleware/authMiddleware.js:4-66` verifies `Bearer` presence, uses `jwt.verify(..., { algorithms: ["HS256"] })`, rejects missing/expired/forged tokens, checks user existence and `isActive`, compares `tokenVersion` against document version (legacy missing version treated as `0`), and delegates `JsonWebTokenError`/`TokenExpiredError` to `401`. **Verification:** source inspection plus `backend/tests/phase1-security.test.js:167-205` and `auth-profile.test.js:245-259`. **Correction:** none required.
- **P1-P02 — PASS — Registration/login/password/logout hardening:** `backend/routes/authRoutes.js:17-19, 43-68, 92-210, 272-356` validates email normalized/length-limited, name/phone/password rules including UTF-8 72-byte limit, coerces public role to `user`/pending `agent`, preserves `409` duplicate-email handling, always performs bcrypt comparison with dummy hash for unknown emails, validates login email/password types, uses `passwordChangeLimiter` after `protect`, increments `tokenVersion` on password change and logout, and never returns password fields (`getSafeUser`). **Verification:** source inspection plus `phase1-security.test.js:257-371` and `auth-profile.test.js:141-243`. **Correction:** none required beyond P1-F03.
- **P1-P03 — PASS — Admin user management:** `backend/routes/authRoutes.js:358-507` protects all admin routes with `authorize("admin")`, validates strict ObjectIds and boolean status, prevents self-deactivation and last-active-admin deactivation, and returns safe user fields. **Verification:** source inspection plus `admin-user-management.test.js:138-231`. **Correction:** apply P1-F03 for reactivation; P1-F04 data remediation for legacy phones.
- **P1-P04 — PASS — Property authorization/IDOR:** public listing/detail endpoints return only `status: "approved"` and `availability: "available"`; agent/admin routes require `protect` + `authorize("agent", "admin")`; `GET /agent/my-properties` scopes to `req.user._id`; `PUT /:id` runs strict ID, existence, and owner/admin check in `authorizePropertyModification` before Multer; `DELETE /:id` and `PATCH /:id/availability` enforce ownership or admin; `GET /admin/all` and `PATCH /:id/status` require admin. **Verification:** source reading `propertyRoutes.js:376-538, 540-562, 568-583, 702-735, 961-985, 1048-1095, 1101-1167` plus `property-edit.test.js:195-260, 588-612` and `phase1-security.test.js:373-403`. **Correction:** none required.
- **P1-P05 — PASS — Inquiry/favorites/financial authorization:** Inquiry creation only allows `user`, validates property ID/existence/approved+available state, derives `agent` from property and `user` from `req.user`; `/agent` scopes non-admin to own agent ID; `/my-inquiries` scopes to own customer ID; status updates verify owning agent or admin and prevent reopening closed inquiries. Favorites apply router-wide `protect + authorize("user")` and only mutate `req.user.favorites`. Financial routes apply router-wide `protect + authorize("admin")`, validate strict IDs, and preserve atomic refund locking. **Verification:** source reading `inquiryRoutes.js:15-183`, `favoriteRoutes.js:25-165`, `financialRoutes.js:16, 97-320, 327-526, 529-583, 586-854`, plus existing `inquiry.test.js`, `favorites.test.js`, `financial.test.js` test lists and phase1 tests. **Correction:** none required for auth/IDOR.
- **P1-P06 — PASS — Shared validators/land/images:** `backend/utils/validators.js:7-100` implements strict phone, 24-hex ObjectId, unsigned safe-int parsing, calendar-valid ISO date parsing, HTTPS URL validation, and 72-byte UTF-8 password check. `Property.js:97-107` validates image count and HTTPS scheme; `Property.js:162-185` and `propertyRoutes.js:245-355` coerce land `bedrooms`/`bathrooms` to `0`; frontend `AgentDashboard.jsx:395, 523-535, 574-581` clears/submits `0` for land fields. **Verification:** `phase1-security.test.js:102-144, 524-563`, new land test in `property-create.test.js`, and source reading. **Correction:** none required for code; classify legacy non-HTTPS image migration as a production deployment prerequisite (Section 8).
- **P1-P07 — PASS — CORS/log/error leak fixes:** `backend/server.js:130-147` sets `error.status = 403` for disallowed origins; `server.js:193-257` returns safe `403` JSON and only logs errors with status `>=500`; `server.js:227-231` handles CORS error without stack logging. `backend/routes/propertyRoutes.js:927-938` removed `cleanupFailures` from PUT response body while retaining `cloudinaryCleanup`/`cleanupJobId`. **Verification:** source inspection plus `phase1-security.test.js:146-165` and new assertion in `property-edit.test.js:285-288`. **Correction:** none required.
- **P1-P08 — PASS — Frontend validation/loading alignment:** `frontend/src/utils/validation.js:1-16` mirrors backend phone and UTF-8 byte rules; `Login.jsx:45` enforces min 8; `Register.jsx:58-68` and `Profile.jsx:235-243` enforce phone/byte rules; translations lines `77, 98, 275, 295` match; `App.jsx:40-114` renders `LoadingScreen` for protected/agent/approval routes while `loading` is true. **Verification:** source inspection and prior ESLint/build pass. **Correction:** none for these paths; frontend race handling requires P1-F01/P1-F02 fixes.
- **P1-P09 — PASS — Scope/diff hygiene:** `git status --short` shows only the 22 expected tracked modified files, expected new untracked directories/files (`backend/utils/validators.js`, `backend/tests/phase1-security.test.js`, `frontend/src/utils/validation.js`, `docs/audit/PHASE_1_IMPLEMENTATION_REPORT.md`), and the two preserved backups. `git diff --name-only` contains no `package.json`, lockfile, config/env, or unrelated Phase 2 files; `git diff --check` is clean. **Verification:** read-only Git commands during review. **Correction:** none required.

---

## 2. Authentication Review

**Result: PASS (with P1-F03 edge case).**

- **JWT verification** (`backend/middleware/authMiddleware.js:22-24`): signed HS256 tokens verified against `process.env.JWT_SECRET`; algorithm explicitly pinned to `HS256`; malformed, expired, and incorrectly signed tokens return `401` (`authMiddleware.js:54-62`). Missing/empty Bearer headers return `401` (`authMiddleware.js:8-20`).
- **Revocation model** (`authMiddleware.js:26-48`, `backend/models/User.js:37-41`): loads current user, rejects missing user (`401`), rejects inactive user (`403`), requires `decoded.tokenVersion` to equal `user.tokenVersion` (both default `0` for legacy compatibility). Existing tests verify stale version (`phase1-security.test.js:195-205`), expired/forged tokens (`167-193`), and legacy tokens without version (`auth-profile.test.js:245-259`).
- **Registration/login** (`backend/routes/authRoutes.js:92-210`): email normalized and length ≤254 checked; `register` validates name 3–80, strict phone, password 8–128 characters plus ≤72 UTF-8 bytes; duplicate email returns `409`; role is coerced to `user` unless exactly `"agent"`, and `"agent"` gets `agentApprovalStatus: "pending"`. Login performs `bcrypt.compare` even for nonexistent email against a valid dummy hash (`authRoutes.js:17-19, 187-195`), returns generic `401` for bad credentials, and returns `403` only after correct credentials for an inactive account (`authRoutes.js:197-201`).
- **Token issuance** (`authRoutes.js:55-68`): includes user ID and current `tokenVersion`; admin expiry `1d`, other roles `7d` as interim `SEC-03` mitigation.
- **Password change** (`authRoutes.js:272-341`): protected, per-user limiter, type/length/byte checks, verifies current password, disallows same password, rehashes at cost 12, increments `tokenVersion`, and does not return a new token. Existing test `auth-profile.test.js:184-219` asserts old token becomes invalid (`401`) and fresh login works.
- **Logout** (`authRoutes.js:343-356`): protected route increments `tokenVersion` via atomic `$inc`; existing test `auth-profile.test.js:221-237` verifies invalidation.
- **Deactivation/reactivation** (`authRoutes.js:433-507`): active→inactive increments `tokenVersion` (`481-484`), self-deactivation and last-active-admin deactivation blocked (`462-479`); test `phase1-security.test.js:207-255` verifies active→inactive revocation, reactivation does not revive old token, and fresh login works. The exception is legacy already-inactive accounts, covered by **P1-F03**.
- **Authentication verdict:** PASS with the P1-F03 LOW warning; no FAIL-level auth bypass found.

---

## 3. Authorization & IDOR Review

**Result: PASS.**

| Area | Routes Reviewed | Verified Controls |
| --- | --- | --- |
| Auth/admin | `GET /api/auth/me`, `PUT /me`, `PATCH /me/password`, `POST /logout`, `GET /users`, `PATCH /users/:id/agent-approval`, `PATCH /users/:id/status` | All protected; admin routes require `authorize("admin")`; profile updates whitelist only `name`/`phone`; strict ObjectIds; approval only for pending agents; self/last-admin protection; no user can update another user's profile/password. |
| Properties | `GET /`, `GET /:id`, `GET /agent/my-properties`, `POST /`, `PUT /:id`, `DELETE /:id`, `PATCH /:id/availability`, `GET /admin/all`, `PATCH /:id/status` | Public reads filter approved+available; agent/admin routes protected; create assigns `req.user._id`; edit checks owner/admin before Multer; delete/availability enforce owner/admin; moderation admin-only; invalid/shape-wrong IDs rejected `400`; cross-agent availability test passes. |
| Inquiries | `POST /`, `GET /agent`, `GET /my-inquiries`, `PATCH /:id/status` | Create requires customer role, validated approved+available property; list endpoints scope to `req.user._id` for non-admin; status update checks owning agent or admin; closed inquiries cannot reopen. Existing tests cover customer/agent scoping and cross-agent update rejection. |
| Favorites | `GET /`, `POST /:propertyId`, `DELETE /:propertyId` | Router-wide `protect + authorize("user")`; all operations target `req.user._id`; property eligibility enforced on add; cannot read/modify another customer's favorites. Existing tests cover role denial, cross-customer isolation, and invalid IDs. |
| Financial | `POST/GET /transactions`, `PATCH /transactions/:id/verify`, `PATCH /transactions/:id/reject`, `GET /summary`, `GET /export` | Router-wide `protect + authorize("admin")`; strict ObjectIds; admin-only verification/rejection/export; refund locking transaction retained; payer/payee existence checked. Existing tests cover unauth/non-admin rejection, refund over-limit, concurrent refunds, and CSV auth. |
| Middleware role gate | `authorize()` (`authMiddleware.js:68-103`) | Checks role membership; blocks non-null non-approved agents on agent routes; allows admin; legacy `agentApprovalStatus == null` bypass remains documented as `SEC-21` deferred risk. |

**Verdict:** No cross-role, cross-owner, or IDOR bypass found in Phase 1 changes. Legacy null-status agent bypass and other deferred items are tracked in Section 8.

---

## 4. Validation Review

**Result: PASS (with legacy data migration warnings P1-F04 and legacy image prerequisite).**

- **Shared backend helpers** (`backend/utils/validators.js:7-100`):
  - `isValidPhone`: string-only, trims, rejects empty/`>20` chars, enforces `/^[+0-9()\s-]+$/` and 7–15 digits.
  - `isValidObjectId`: strict 24-hex string plus Mongoose validation (avoids lenient 12-char acceptance).
  - `parseStrictInt`: only unsigned digit strings/numbers, safe-integer check, fallback only for undefined/null/empty.
  - `parseStrictIsoDate`: validates calendar date part via real UTC month days (rejects `2026-02-31`, `2026-13-01`), supports strict UTC/offset timestamps.
  - `isValidImageUrl`: absolute URL with `https:` protocol and hostname, max 2048.
  - `isWithinBcryptByteLimit` / `MAX_PASSWORD_BYTES`: UTF-8 byte length ≤72.
- **Auth/User validation:** register and login (`authRoutes.js:92-210`), profile update (`218-270`), password change (`272-341`), User schema phone (`models/User.js:22-31`). Byte limit enforced on register and password change; frontend mirrors it in `frontend/src/utils/validation.js:15-16`, `Register.jsx:66-68`, `Profile.jsx:235-243`. Login page min 8 aligns with registration; note that any manually seeded 6–7-character legacy account would be blocked by the client-side minimum even though backend login only checks string type — accepted compatibility trade-off per `BUG-16` decision, not a Phase 1 security defect.
- **Property validation:** `validatePropertyInput` (`propertyRoutes.js:245-355`) validates title/description/price/category/listing type/location/specifications and coerces land rooms to `0`; `Property` schema enforces max 5 images and HTTPS-only URLs (`models/Property.js:97-107`) and land room coercion in `pre("validate")` (`162-185`). Frontend `AgentDashboard.jsx:395, 523-535, 574-581` clears/submits `0` for land; `phase1-security.test.js:524-563` and `property-create.test.js` cover model/route behavior.
- **Financial validation:** strict pagination (`financialRoutes.js:279-292`), strict calendar dates for list/summary/export/create (`37-61, 143-150, 588-594, 782-786`), existence checks for property/payer/payee (`186-245`), removal of `sanitizeFilter: false` overrides with `mongoose.trusted` used for intentional date operators (`72-75, 606-610`). Type/status allowlists (`77-91`) and amount/decimal checks (`117-131`) remain.
- **Error/response validation:** register returns `400` for invalid fields, `409` for duplicate email; central error handler returns safe `400` for Cast/Validation/Multer errors and hides stack details in production (`server.js:193-257`); `cleanupFailures` no longer leaked.
- **Warnings:** P1-F04 legacy invalid phone records and legacy non-HTTPS property image records can fail newly added schema validation on save; these require pre-production data audit/migration rather than code rollback.

---

## 5. Rate-Limiting Review

**Result: PASS for implemented limiters; production store limitation classified in Section 8.**

- **Global API limiter** (`backend/server.js:166-177`): 150 requests/15 min on `/api`; `/api/health` is mounted before the limiter (`153-164`) so it is not throttled, matching Phase 0 design.
- **Auth limiters** (`backend/routes/authRoutes.js:22-53`):
  - `loginLimiter`: 10 failed requests/15 min per client IP, `skipSuccessfulRequests: true`.
  - `registerLimiter`: 5 requests/hour per client IP.
  - `passwordChangeLimiter`: 5 failed requests/15 min per authenticated user (`keyGenerator: String(req.user._id)`), `skipSuccessfulRequests: true`, mounted after `protect` (`273-276`), so key cannot be spoofed and unauthenticated requests do not hit the handler. Test `phase1-security.test.js:345-371` verifies five failed attempts return `400` and the sixth returns `429` with the expected message.
- **Inquiry limiter** (`backend/routes/inquiryRoutes.js:15-32`): 10 requests/15 min per authenticated customer (`keyGenerator: String(req.user._id)`), mounted after `protect` + `authorize("user")`. Test `phase1-security.test.js:405-439` verifies 10 creations succeed and the 11th returns `429` without creating an extra Inquiry document.
- **Proxy/IP handling:** `parseTrustProxy` (`server.js:26-120`) defaults to `false`, rejects permissive `true`, accepts hop counts/trusted IPs/CIDRs using `net.isIP`, and keeps IP-based limiters resistant to spoofed `X-Forwarded-For` when deployed behind a properly configured proxy. README/.env guidance from Phase 0 remains applicable.
- **Gaps (P1-T01 / deferred):** limiters use default in-memory store; state resets on restart and is not shared across multiple API instances. New tests do not verify per-user bucket isolation (other user unaffected) or successful-request skip behavior; add tests if desired.

---

## 6. Frontend Session Review

**Result: WARNING — two race conditions (P1-F01, P1-F02) require correction; base behavior otherwise correct.**

- **Request interceptor** (`frontend/src/api/axios.js:11-27`): reads `localStorage["user"]` and attaches `Bearer` token when present; safely handles malformed JSON via catch.
- **Response interceptor** (`axios.js:29-57`): ignores `/auth/login` and `/auth/register` auth-flow paths for `401` clearing; clears storage only for `401` or `403` message matching `/deactivated/i`; preserves session on network errors/`5xx`; dispatches `hantiraad:auth-unauthorized` event. Correct for single in-flight session; flawed for stale concurrent responses (**P1-F02**).
- **Startup sync** (`frontend/src/context/AuthContext.jsx:58-106`): on mount with stored token, calls `/auth/me`; success merges fresh safe profile with stored token and persists; `401`/`403` clears session; network/5xx keeps stored user and stops loading; event listener updates state on unauthorized events (`45-56`). Loading state is true while stored token validation is pending (`37`), and `ProtectedRoute`, `AgentDashboardRoute`, `AgentApprovalRoute` show `LoadingScreen` while loading (`App.jsx:40-114`). However, sync does not guard against newer login/logout and public `/login`/`/register` are not loading-gated (**P1-F01**).
- **Logout/password-change flows:** `Profile.jsx:291-302` calls `logout()` after successful password change and navigates to `/login`; Navbar/DashboardLayout/AgentApproval call `/auth/logout`, then in `finally` call `logout()` and navigate regardless of server failure (`Navbar.jsx:25-34`, `DashboardLayout.jsx:43-51`, `AgentApproval.jsx:114-123`). This fails closed locally if server logout fails, though the server-side token may remain valid until expiry/next revocation event if the request never reaches the server (expected network-failure trade-off; retry/logging guidance could be documented).
- **Other observations:** `FavoritesContext.jsx` uses `user.token` and can issue authenticated requests while startup sync is in flight, increasing exposure to P1-F01/P1-F02; there is no cross-tab `storage` listener to synchronize auth state between tabs (not required by Phase 1 scope; note as future hardening).

---

## 7. Test Coverage Review

**Result: PASS for overall suite exit status; WARNING for specific gaps (P1-T01).**

- **Reported execution:** 194/194 backend tests PASS across 11 suites (~73.8s), new `phase1-security.test.js` 13 tests PASS, property create/edit suites 37/37 PASS, frontend ESLint PASS, Vite production build PASS, `git diff --check` PASS. Prior report documents one transient `mongodb-memory-server` startup flake under concurrent build load, resolved by rerunning the suite cleanly.
- **New Phase 1 coverage verified in source:**
  - `backend/tests/phase1-security.test.js:102-144`: validators (phone, ObjectId, strict int, strict ISO date rollover, HTTPS URL, 72-byte UTF-8).
  - `146-165`: disallowed CORS origin returns `403` with no `console.error`.
  - `167-205`: expired/forged JWT and stale `tokenVersion` return `401`.
  - `207-255`: deactivation revokes old token; reactivation does not revive it; fresh login works.
  - `257-319`: registration invalid phone/oversized password/admin role coercion; admin `1d` vs user `7d` token lifetime.
  - `321-343`: unknown-email login invokes bcrypt compare (dummy hash path).
  - `345-371`: failed password-change limiter returns `429` after threshold.
  - `373-403`: cross-agent availability update `403`; owner succeeds.
  - `405-439`: inquiry creation limiter per customer blocks the 11th request and persists only 10 records.
  - `441-522`: financial malformed pagination/dates, unknown payer/payee `404`, valid payment date persistence.
  - `524-563`: property model land room zeroing and non-HTTPS image rejection.
- **Existing coverage cross-checked:** logout/password-change invalidation (`auth-profile.test.js:184-237`), legacy token compatibility (`245-259`), admin status/self/last-admin protections (`admin-user-management.test.js:138-231`), inquiry scoping/status/closed rules (`inquiry.test.js`), favorites role/scoping (`favorites.test.js`), financial auth/refunds/CSV (`financial.test.js`), property ownership/Multer order/delete edit regressions (`property-edit.test.js`), property land create (`property-create.test.js`).
- **Missing coverage (P1-T01):** no test for P1-F03 legacy-inactive reactivation; limiter tests lack second-user isolation and successful-attempt skip assertions; no frontend automated tests (no test runner); tests connect directly and do not activate/assert global `Mongoose.set("sanitizeFilter", true)` production setting; no algorithm-confusion JWT variant test (algorithm is pinned in source, so low risk).
- **Note on flake:** `mongodb-memory-server` startup timeout is environmental; clean rerun passed. Mentioned for CI reliability only.

---

## 8. Deferred Risks & Classification

Each deferred or newly identified risk is classified as one of the three required categories:

| Risk / Item | Details / Location | Classification | Required Action |
| --- | --- | --- | --- |
| P1-F01 startup auth sync race | `AuthContext.jsx:58-106`; public auth routes `App.jsx:142-158` | **requires correction before commit** | Add token/generation guard + loading gate/manual smoke test. |
| P1-F02 stale 401/403 clears newer token | `axios.js:29-57` | **requires correction before commit** | Compare failed request token with current stored token before clearing. |
| P1-F03 legacy-inactive reactivation revives old token | `authRoutes.js:481-487`; `authMiddleware.js:41-42` | **requires correction before commit** | Increment `tokenVersion` on inactive→active transition; add regression test. |
| P1-T01 missing regression/frontend tests | `phase1-security.test.js:207-255, 345-371, 405-439`; no frontend runner | **acceptable deferral** | Add backend tests noted in P1-T01; frontend test framework remains Phase 4 item, manual smoke test for race fixes recommended. |
| P1-F04 legacy invalid phone records | `models/User.js:22-31`; `authRoutes.js:249-261, 486-487` | **requires correction before production deployment** | Audit/migrate legacy `phone` values before deployment; verify admin status/profile updates on migrated data. |
| `SEC-03` `localStorage` JWT / cookie migration | `frontend/src/context/AuthContext.jsx:6-33`; `axios.js:11-27`; mitigation admin token expiry `1d` at `authRoutes.js:65` | **requires correction before production deployment** | Dedicated HttpOnly cookie + CSRF + refresh-rotation migration and test coverage; interim `1d` expiry does not remove XSS token-theft exposure for all roles. |
| `SEC-07` password reset / email verification | No email provider/SMTP infrastructure; `User.isVerified` unused (`models/User.js:52-55`) | **requires correction before production deployment** | Implement email delivery-backed reset/verification before public production account lifecycle is considered complete. |
| `SEC-08` registration `409` enumeration | `authRoutes.js:138-144`; kept for compatibility; rate-limited by `registerLimiter` | **acceptable deferral** | Documented trade-off; revisit generic response + out-of-band notification when email verification exists. |
| `SEC-16` global `tokenVersion` invalidates all devices | `authRoutes.js:329-332, 343-356`; per-session IDs not implemented | **acceptable deferral** | Secure but coarse all-device logout; per-session ID/refresh-token granularity is future work. |
| `SEC-06` list pagination gaps | Roadmap Phase 3; not changed by Phase 1 | **acceptable deferral** | Schedule in Phase 3; no auth impact. |
| `SEC-19` external fallback image URLs | Hardcoded Unsplash/placehold URLs in frontend components | **acceptable deferral** | Bundle local fallback assets in future hardening phase. |
| `SEC-20` missing CSP/security headers on frontend host | API uses `helmet()` (`server.js:128`), static host configuration external | **requires correction before production deployment** | Configure CSP, `X-Content-Type-Options`, `Referrer-Policy`, HSTS at production frontend host/proxy. |
| Legacy non-HTTPS property image URLs | `models/Property.js:97-107`; validation now rejects `http://`/non-URL images | **requires correction before production deployment** | Audit/migrate existing production property image URLs so edits/moderation/availability saves do not fail and insecure URLs are removed. |
| Legacy tokens without `tokenVersion` | `authMiddleware.js:41-42`; compatibility test `auth-profile.test.js:245-259` | **acceptable deferral** | Bounded by 7-day legacy token lifetime; logout/password change/deactivation invalidates; optional forced re-auth migration if policy requires immediate invalidation. |
| `SEC-21` legacy `agentApprovalStatus: null` bypass | `authMiddleware.js:84-99`; compatibility behavior retained | **requires correction before production deployment** | Audit production agent records and migrate to explicit `approved`/`pending`/`rejected`, then remove null bypass; pending/rejected agents must not gain agent access. |
| In-memory rate-limit store / multi-instance deployment | `loginLimiter`, `registerLimiter`, `passwordChangeLimiter` (`authRoutes.js:22-53`), `inquiryCreationLimiter` (`inquiryRoutes.js:15-24`) default memory store | **requires correction before production deployment** | Use shared store (e.g., Redis) if running more than one API instance or require sticky single-instance; document single-instance limitation. |
| No frontend automated test runner / manual smoke | Repository has no frontend test framework; build/lint only | **acceptable deferral** | Keep ESLint/build gate; perform manual browser smoke test of startup sync, 401/logout, deactivated 403 before release. |
| Online dependency audit not rerun | No package/lockfile changes in Phase 1; prior audit could not run online | **requires correction before production deployment** | Run `npm audit`/lockfile scan in CI before production deployment. |
| Password complexity/breach checks not introduced | Only length + 72-byte UTF-8 limit enforced (`authRoutes.js:122-136, 290-300`) | **acceptable deferral** | Pre-existing design; consider breached-password check/stronger policy in later hardening phase. |
| Test-harness `mongodb-memory-server` transient flake | One concurrent-run startup timeout noted in implementation report; clean rerun 194/194 PASS | **acceptable deferral** | Environmental/CI reliability note; monitor CI, isolate concurrent heavy tasks. |

---

## 9. Scope Verification

- **Branch/HEAD:** `feat/phase-1-security-auth` at `80b82656ec03dca40060572d2da667d83314669a`; no commits made, HEAD unchanged.
- **Working tree:** 22 tracked modified files exactly match the Phase 1 implementation report: backend models (`Property.js`, `User.js`), routes (`authRoutes.js`, `favoriteRoutes.js`, `financialRoutes.js`, `inquiryRoutes.js`, `propertyRoutes.js`), `server.js`, tests (`property-create.test.js`, `property-edit.test.js`), docs (`BUGS_AND_ISSUES.md`, `IMPLEMENTATION_ROADMAP.md`, `SECURITY_REPORT.md`), frontend files (`App.jsx`, `axios.js`, `AuthContext.jsx`, `AgentDashboard.jsx`, `Login.jsx`, `Profile.jsx`, `PropertyDetails.jsx`, `Register.jsx`, `translations.js`), plus untracked expected files (`backend/utils/validators.js`, `backend/tests/phase1-security.test.js`, `frontend/src/utils/validation.js`, `docs/audit/PHASE_1_IMPLEMENTATION_REPORT.md`) and the two user backups. `docs/audit/PHASE_1_REVIEW_REPORT.md` is the only file added by this review.
- **Backups preserved untouched:** `backend/routes/propertyRoutes.js.backup` (31,058 bytes, Dec 22 18:43) and `frontend/src/pages/AgentDashboard.jsx.backup` (43,042 bytes, Dec 22 02:10), matching Phase 0 preservation state.
- **No unrelated scope:** No `package.json`/lockfile changes, no new dependencies, no `.env`/config modifications, no Phase 2+ refactors, no deletions, no destructive operations, no secrets exposed. Docs changes align statuses with Phase 1 work; test modifications map to land coercion/cleanup leak fixes.
- **Hygiene:** `git diff --check` PASS. No `.orig`/`.rej`/stray temporary files found in source trees. Backups remain untracked.
- **Caveat:** This review was read-only; automated verification statuses are from the implementation report and were not rerun by this reviewer. Manual browser smoke testing remains recommended for the frontend races and startup UX.

---

## 10. Final Commit Recommendation

**Verdict: CONDITIONAL PASS — POLISH REQUIRED.**

Recommended sequence:

1. **Before committing**, apply the three targeted corrections:
   - **P1-F01:** Guard startup `/auth/me` sync against stale session overwrite and gate/disable login/register while loading.
   - **P1-F02:** Only clear auth in the Axios interceptor when the failing request's token matches the current stored token.
   - **P1-F03:** Increment `tokenVersion` on inactive→active reactivation (and add a regression test).
2. Add the small regression/coverage improvements feasible without new dependencies (legacy reactivation test; per-user limiter isolation; manual smoke checklist for frontend races).
3. Re-run the backend full suite, frontend ESLint/build, and `git diff --check`; then commit Phase 1 and stop for user approval before any push/merge/deploy or Phase 2 work.
4. **Before production deployment**, complete the items marked **requires correction before production deployment** in Section 8 (legacy phone/image data audit, legacy agent status migration, cookie/CSRF/refresh migration for `SEC-03`, email recovery/verification `SEC-07`, CSP/headers, shared rate-limit store if multi-instance, and dependency audit).

No source, configuration, test, implementation file, or backup was modified during this review. **Waiting for explicit approval** before any commit or further action.
