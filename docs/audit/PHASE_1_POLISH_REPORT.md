> **Historical document:** This report records an earlier implementation or audit state. It is not a description of the current application scope or active APIs. See [Current release scope](../CURRENT_RELEASE_SCOPE.md) for the present feature boundary.

# HantiRaad — Phase 1 Security Review Polish Report

**Date:** 2026-12-24

**Branch:** `feat/phase-1-security-auth`

**Starting Commit / HEAD:** `80b82656ec03dca40060572d2da667d83314669a` (no commits made)

**Scope:** Fix only independent-review findings `P1-F01`, `P1-F02`, `P1-F03`, and `P1-F04`, plus required regression tests and documentation. No commit, push, merge, deploy, reset, clean, deletion, or Phase 2 work was performed. `.env` contents were not read or printed.

**Preserved User Backups:** `backend/routes/propertyRoutes.js.backup` (31,058 bytes, Dec 22 18:43) and `frontend/src/pages/AgentDashboard.jsx.backup` (43,042 bytes, Dec 22 02:10) remain untouched and untracked.

**Verdict for Polish Scope:** All four review findings are corrected with targeted regression tests and verification.

---

## 1. Findings and Corrections

### P1-F01 — AuthContext Startup Session Sync Race (MEDIUM)

**Finding:** Startup `GET /api/auth/me` could overwrite a newer login or reverse a newer logout because its async response was applied unconditionally, while `/login` and `/register` were usable during stored-session verification.

**Correction:**
- Added an explicit session-generation counter (`sessionGenerationRef`) in `frontend/src/context/AuthContext.jsx:39`. Every session transition increments it:
  - `login()` (`AuthContext.jsx:111-116`)
  - `logout()` / `clearSession()` (`AuthContext.jsx:47-52, 135`)
  - unauthorized event handling (`AuthContext.jsx:41-45`)
  - profile updates (`AuthContext.jsx:118-133`)
- Captured both the stored token and generation when startup verification begins (`AuthContext.jsx:76-77`).
- Extracted a dependency-free, testable `runStartupSessionSync` helper in `frontend/src/utils/authSession.js:25-57`. Before applying success, `401`/`403` clearing, or loading completion, it re-checks:
  - component is still mounted,
  - current generation still equals the captured generation,
  - current stored token still equals the captured token.
- Stale responses or stale errors are ignored without modifying storage, React user state, loading state, or unauthorized state. Normal network errors and `5xx` responses still preserve the stored session and finish loading as before.
- Added `AuthFormRoute` in `frontend/src/App.jsx:40-49` and wrapped public `/login` and `/register` routes (`App.jsx:153-175`) with it. While a stored session is being validated, login/register show `LoadingScreen`; users without a stored token start with `loading === false` and are not blocked from fresh authentication. Existing protected/agent/approval loading guards remain unchanged.

**Files:** `frontend/src/context/AuthContext.jsx`, `frontend/src/utils/authSession.js` (new), `frontend/src/App.jsx`.

### P1-F02 — Stale Axios 401 / Deactivated-403 Clearing Newer Session (MEDIUM)

**Finding:** The Axios response interceptor cleared `localStorage["user"]` and dispatched the unauthorized event for any non-auth-flow `401` or deactivated-account `403`, even when the failed request belonged to an older token.

**Correction:**
- Added `AUTH_TOKEN_CONFIG_KEY` and `getRequestAuthToken` helpers in `frontend/src/utils/authSession.js:1-23`.
- The request interceptor in `frontend/src/api/axios.js:28-49` records the exact token associated with each request in `config[AUTH_TOKEN_CONFIG_KEY]` and attaches `Authorization` as before.
- The response interceptor (`axios.js:51-87`) now:
  - preserves `/auth/login` and `/auth/register` exclusions,
  - preserves ordinary authorization `403`, network-error, and `5xx` behavior,
  - extracts the failed request's token via `getRequestAuthToken(error.config)`,
  - compares it with the currently stored active token,
  - clears storage and dispatches `AUTH_UNAUTHORIZED_EVENT` only when both exist and match.
- An old request using token A returning `401` or deactivated-account `403` cannot clear a newer token B session.
- Duplicate logout events are prevented because the first current-token failure removes storage synchronously; subsequent failures then see no current token and do not dispatch. The response interceptor itself does not issue new authenticated requests, so no interceptor recursion path exists.

**File:** `frontend/src/api/axios.js`, `frontend/src/utils/authSession.js`.

### P1-F03 — Legacy Inactive Account Reactivation Revived Old Tokens (LOW)

**Finding:** Deactivation incremented `tokenVersion` only for active-to-inactive transitions. Reactivating an account that was already inactive with version `0` left version `0`, allowing an old unexpired token to pass verification again.

**Correction:**
- Updated admin status handling in `backend/routes/authRoutes.js:481-486` so `tokenVersion` increments whenever the account status actually changes:
  ```js
  if (targetUser.isActive !== isActive) {
    // Permanently revoke previously issued sessions on every status change.
    targetUser.tokenVersion = (targetUser.tokenVersion ?? 0) + 1;
  }
  ```
- This covers both active-to-inactive and legacy inactive-to-active transitions, including records with missing/default `tokenVersion: 0`.
- Repeated activation of an already-active account does not increment `tokenVersion`, so active sessions are not unnecessarily revoked.
- Existing self-deactivation and last-active-admin protections are unchanged (`authRoutes.js:462-479`).
- No middleware change was required: `backend/middleware/authMiddleware.js:40-48` already treats missing token `tokenVersion` as `0` and rejects any mismatch with the current user version.

**Files:** `backend/routes/authRoutes.js`, `backend/tests/phase1-security.test.js`.

### P1-F04 — Legacy Invalid Phone Records Blocking Unrelated Saves (LOW)

**Finding:** Phase 1 added strict schema-level `isValidPhone` to `User.phone`. Existing legacy records with phone values accepted by the old weak route validator (for example `123abc4567`) could still log in, but any full-document `.save()` on unrelated updates (profile name update, admin status update, agent approval, password change) could fail validation.

**Investigation of save/update paths:**
- `PUT /api/auth/me` (`authRoutes.js:218-270`) sets only whitelisted `name`/`phone`, then calls `req.user.save()` — full-document validation.
- `PATCH /api/auth/me/password` (`authRoutes.js:302-332`) calls `user.save()` — unrelated phone would be revalidated.
- Admin agent approval (`authRoutes.js:396-417`) calls `targetUser.save()` — unrelated phone would be revalidated.
- Admin status update (`authRoutes.js:454-487`) calls `targetUser.save()` — unrelated phone would be revalidated.
- Logout (`authRoutes.js:346`) uses `findByIdAndUpdate` `$inc`; favorites/property deletion use targeted updates and do not save the full user document.
- Therefore the issue was full-document validation re-running the new phone validator on unmodified legacy values.

**Correction:**
- Updated the `User.phone` schema validator in `backend/models/User.js:22-45` to validate every new or explicitly modified phone value strictly, while allowing unrelated saves of existing documents whose phone was not modified:
  ```js
  if (
    this &&
    !this.isNew &&
    typeof this.isModified === "function" &&
    !this.isModified("phone")
  ) {
    return true;
  }

  return isValidPhone(value);
  ```
- Strictness preserved for new input:
  - registration and `PUT /me` still validate with `isValidPhone` at the route layer before saving,
  - new `User` documents validate strictly at schema level (`!this.isNew` is false),
  - modifying a phone to an invalid value marks `phone` modified and fails schema validation,
  - modifying a phone to a valid value validates through both route and schema.
- No database records were modified and no migration was run against any real database.
- A safe pre-production audit/migration recommendation is documented in Section 6 below.

**File:** `backend/models/User.js`, `backend/tests/phase1-security.test.js`.

---

## 2. Exact Files Changed by This Polish Task

**Modified tracked files:**
- `backend/models/User.js` — legacy unmodified-phone save compatibility while retaining strict new/modified phone validation.
- `backend/routes/authRoutes.js` — increment `tokenVersion` on every actual account status transition.
- `backend/tests/phase1-security.test.js` — added P1-F03/P1-F04 regression tests (file itself remains newly untracked from Phase 1).
- `frontend/package.json` — added dependency-free `"test": "node --test --test-concurrency=1 tests/*.test.js"` script; no dependencies or lockfile changed.
- `frontend/src/App.jsx` — added `AuthFormRoute` loading guard for public login/register during stored-session verification.
- `frontend/src/api/axios.js` — request-token association and stale-response session-clearing guard.
- `frontend/src/context/AuthContext.jsx` — session-generation/token startup sync guard and extraction to helper.

**New files:**
- `frontend/src/utils/authSession.js` — pure session-sync and request-token helpers.
- `frontend/tests/auth-session.test.js` — startup session sync regression tests.
- `frontend/tests/axios-auth.test.js` — Axios interceptor regression tests.

**Documentation updated/added:**
- `docs/audit/PHASE_1_POLISH_REPORT.md` (this report).
- `docs/audit/PHASE_1_IMPLEMENTATION_REPORT.md`.
- `docs/audit/BUGS_AND_ISSUES.md`.
- `docs/audit/SECURITY_REPORT.md`.

**Untouched by polish:** `backend/middleware/authMiddleware.js` (already correct), all other Phase 1 implementation files, existing tests, `docs/audit/PHASE_1_REVIEW_REPORT.md`, `docs/audit/IMPLEMENTATION_ROADMAP.md`, and both user backup files.

---

## 3. Regression Tests Added

### Frontend — dependency-free `node:test` (no new packages)

`frontend/tests/auth-session.test.js` (6 tests):
1. Startup sync does not overwrite a newer login (`token-B` login before old `/auth/me` resolves).
2. Startup sync does not reverse a newer logout.
3. Startup sync applies a normal response to the current session.
4. Startup sync preserves the stored session on network failure.
5. Stale startup `401` does not clear a newer login.
6. Current startup `401` clears the session.

`frontend/tests/axios-auth.test.js` (6 tests):
1. Stale `401` from token A does not clear a newer token B session.
2. Stale deactivated-account `403` from token A does not clear token B.
3. Current active token receiving `401` is cleared and dispatches exactly one unauthorized event (also covers concurrent duplicate-failure behavior).
4. Ordinary authorization `403` does not clear the active session.
5. Login `401` remains excluded from session clearing.
6. Server `500` does not clear the active session.

These tests exercise the extracted pure startup-sync helper, the real Axios instance/interceptors with a controlled adapter, mocked `localStorage`, and mocked `window.dispatchEvent`. No large frontend test framework was added. Limitation: there is no full React DOM integration render test for the `AuthFormRoute` component; that remains covered by source inspection, ESLint, production build, and the recommended manual browser smoke test.

### Backend — `backend/tests/phase1-security.test.js` (now 16 tests; 3 added)

1. **Reactivating a legacy inactive account revokes old tokens and allows fresh login:** creates an inactive `tokenVersion: 0` account with both a `tokenVersion: 0` old token and a pre-`tokenVersion`-claim legacy token, confirms old token is blocked while inactive (`403`), reactivates via admin route, confirms `tokenVersion` becomes `1`, both old tokens return `401`, fresh login succeeds and new token accesses `/api/auth/me`.
2. **Activating an already active account does not revoke its sessions:** confirms repeated `isActive: true` leaves `tokenVersion` unchanged and existing token remains valid.
3. **Legacy invalid phone records allow unrelated saves while modified phones stay strict:** inserts a legacy record with `phone: "123abc4567"` via `User.collection.insertOne` (simulating pre-Phase-1 data), confirms unrelated `PUT /me` name update succeeds while preserving phone, confirms submitting the invalid phone is rejected `400`, confirms admin status deactivation succeeds, confirms new invalid user creation is rejected at schema level, and confirms changing an existing phone to a different invalid value fails schema validation.

---

## 4. Verification Results (Actually Executed)

Runtime: Node.js `v24.20.0` in WSL Ubuntu. Tests use isolated test secrets and `MongoMemoryServer`; no real database was touched.

| Check | Command | Actual Result |
| --- | --- | --- |
| Full backend test suite (11 suites) | `cd backend && npm test` | **197 / 197 PASS, 0 FAIL** (~65.55s), including all 16 `phase1-security.test.js` tests |
| Isolated Phase 1 suite | `cd backend && node --test tests/phase1-security.test.js` | **16 / 16 PASS, 0 FAIL** (~12.32s) |
| Frontend regression tests | `cd frontend && npm test` | **12 / 12 PASS, 0 FAIL** (~0.68s) |
| Frontend ESLint | `cd frontend && npm run lint` | **PASS** (exit 0, no output/errors) |
| Frontend production build | `cd frontend && npm run build` | **PASS** (`vite v8.4.0`, 2877 modules transformed, built in ~1.50s) |
| Whitespace/diff hygiene | `git diff --check` | **PASS** (no whitespace errors) |
| Backup preservation | `ls -l` / file stat review | **PASS** — both backups remain 31,058 bytes (Dec 22 18:43) and 43,042 bytes (Dec 22 02:10), untouched |
| Secret check | Review of changed file contents; `.env` never read | **PASS** — no secrets introduced; only isolated test literal/hash and test-only dummy values |

Note: The prior Phase 1 implementation report's full-suite count was 194; three new backend tests bring the verified total to 197. Frontend test count is 12 new dependency-free regression tests. One intermediate full-suite rerun during polish hit the pre-existing transient `mongodb-memory-server` startup timeout before `phase1-security.test.js` started (16 failed tests from the failed before-hook, zero application assertion failures); the isolated Phase 1 suite passed 16/16 and the immediate clean full-suite rerun passed **197/197**. This is documented as the known test-harness flake, not an application failure.

---

## 5. Remaining Limitations

- **No live browser or live API smoke test was performed.** The frontend race fixes are covered by pure-helper and real-Axios-interceptor unit tests plus ESLint/build; actual browser behavior with delayed network responses should still be smoke-tested manually before release.
- **No full React component rendering test framework exists.** Adding React DOM/testing-library was intentionally avoided as too large for this polish task. The `AuthFormRoute` loading gate and `AuthContext` React wiring are verified by source review, lint, build, and helper-level tests.
- **Legacy phone records remain in production data until operator migration/audit.** The code now allows unrelated saves and rejects invalid new/modified phones, but existing invalid phone values are not silently normalized or deleted. See Section 6.
- **Pre-existing deferred risks remain unchanged:** `SEC-03` (`localStorage` token storage / cookie migration), `SEC-07` (no email recovery/verification), `SEC-08` (registration `409` enumeration trade-off), `SEC-16` (global `tokenVersion` all-device logout), `SEC-21` (legacy null agent approval), in-memory rate-limit store for multi-instance deployment, legacy non-HTTPS property image data audit, and online dependency audit. These were outside this polish task's scope.
- **Startup verification has no explicit Axios timeout.** This was pre-existing behavior; while a stored-session verification is pending, protected routes and now `/login`/`/register` show `LoadingScreen`. A permanent network stall could keep that loading state until the browser/network fails; adding a bounded timeout/recovery UX is a future hardening item rather than part of P1-F01's session-race fix.

---

## 6. P1-F04 Pre-Production Legacy Phone Audit & Migration Recommendation

**Important:** Do NOT run any migration against production as part of this task; no database credentials or production records were accessed. This is an operator procedure to perform safely before production deployment.

### Purpose
Identify existing `User` documents whose `phone` value would fail the strict Phase 1 `isValidPhone` rule (letters/symbols, fewer than 7 or more than 15 digits, longer than 20 chars, etc.) so they can be reviewed and corrected deliberately. The P1-F04 code fix prevents unrelated saves from failing, but legacy values still exist until reviewed.

### 1. Identify legacy invalid records (read-only)
Run a read-only report using the same shared validator on a staging replica or production read replica with least-privilege read credentials. Do not print connection strings or full user datasets unnecessarily.

Example Node script (run from `backend/`, using the application's normal environment loading; dry-run/report only):

```js
// audit-legacy-phones.js — READ-ONLY AUDIT (review before running anywhere)
const mongoose = require("mongoose");
const connectDB = require("./config/db");
const User = require("./models/User");
const { isValidPhone } = require("./utils/validators");

async function main() {
  await connectDB();
  const users = await User.find()
    .select("_id name email phone role isActive createdAt updatedAt")
    .lean();

  const invalid = users
    .filter((user) => !isValidPhone(user.phone))
    .map((user) => ({
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      isActive: user.isActive,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    }));

  console.log(JSON.stringify({ invalidCount: invalid.length, invalid }, null, 2));
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error("Legacy phone audit failed:", error.message);
  await mongoose.disconnect().catch(() => {});
  process.exitCode = 1;
});
```

Also record total user count and invalid count; do not treat the report content as commit-able data (it contains PII).

### 2. Review each flagged record
- Confirm whether the account is active, dormant, staff/admin, agent, or customer.
- Check whether the existing value is malformed but recoverable (e.g., stray letters, repeated punctuation, formatting like `+252 (61) 000-0000`, which the strict validator already accepts) or genuinely unknown.
- For recoverable formatting issues, derive the normalized number only if it clearly preserves the same digits and still satisfies `isValidPhone` (7–15 digits, allowed characters, max 20 chars).
- For values with arbitrary letters/unknown digits, do not guess or invent a phone number. Contact the account owner through a verified channel or leave the record flagged for account support; the application can continue to allow unrelated saves after P1-F04, so unreachable accounts do not have to be forcibly changed.

### 3. Prepare a reviewed, explicit correction plan
- Export a backup/report of affected `_id`, old `phone`, proposed new `phone`, reviewer name/date, and justification (keep secure/restricted; do not commit PII).
- Validate every proposed new value with `isValidPhone` before touching any database.
- Apply to a staging restore/copy first; never bulk auto-normalize production phone numbers.
- Use a dry-run mode that logs intended changes without writing; require an explicit `--apply` flag and an allowlist file of reviewed `_id` → corrected phone pairs.

Example correction pattern for each reviewed record (after validating all entries):

```js
// corrections.json: [{ "id": "<reviewed ObjectId>", "phone": "<validated value>" }]
for (const item of corrections) {
  if (!mongoose.isValidObjectId(item.id) || !isValidPhone(item.phone)) {
    throw new Error(`Invalid correction entry for ${item.id}`);
  }

  const doc = await User.findById(item.id);

  if (!doc) {
    throw new Error(`User not found: ${item.id}`);
  }

  doc.phone = item.phone.trim();
  await doc.validate(["phone"]);
  await doc.save();
}
```

Because the P1-F04 schema validator validates modified phone values, this fails closed for any invalid correction. Wrap in a reviewed maintenance script with logging and backup of previous values.

### 4. Verify before deployment
- Re-run the read-only audit script and confirm the invalid list contains only intentionally retained/unresolved reviewed entries.
- On staging (or a controlled test account), verify:
  - login still works for migrated and non-migrated legacy accounts,
  - `PUT /api/auth/me` name update works without phone modification,
  - `PUT /api/auth/me` with a corrected valid phone succeeds and persists,
  - `PUT /api/auth/me` with an invalid new phone returns `400`,
  - admin `PATCH /api/auth/users/:id/status` activation/deactivation succeeds for migrated/legacy records,
  - password change and agent approval saves work for accounts with retained legacy phone values.
- Confirm rollback plan: keep the pre-migration report of old values; restoring a specific old phone is possible only for reviewed records if required.

### 5. Non-goals / safety
- Do not weaken `isValidPhone`.
- Do not silently accept invalid new input.
- Do not modify production records in this branch/task.
- Do not run the audit or migration using `.env` secrets through this development session.

---

## 7. Scope, Git, and Backup Verification

- Branch remains `feat/phase-1-security-auth`; HEAD remains `80b82656ec03dca40060572d2da667d83314669a`; no commit/push/merge/deploy performed.
- Only the four review findings and their tests/docs were touched; no Phase 2 work, no unrelated refactors, no dependency additions, no `.env` access.
- Existing Phase 1 uncommitted work was preserved.
- Both user backups remain untracked and unchanged at their original sizes/timestamps.
- Final `git status --short` is reported after this report is written and verified:
  - All pre-existing Phase 1 modified/untracked files remain.
  - New untracked items from polish: `frontend/src/utils/authSession.js`, `frontend/tests/`, `docs/audit/PHASE_1_POLISH_REPORT.md`.
  - Tracked polish edits include `backend/models/User.js`, `backend/routes/authRoutes.js`, `frontend/package.json`, `frontend/src/App.jsx`, `frontend/src/api/axios.js`, `frontend/src/context/AuthContext.jsx`, plus docs and `backend/tests/phase1-security.test.js` (already untracked in Phase 1).
- Work is left uncommitted for independent review. **Stopping here and waiting for explicit approval.**
