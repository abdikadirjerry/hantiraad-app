> **Historical document:** This report records an earlier implementation or audit state. It is not a description of the current application scope or active APIs. See [Current release scope](../CURRENT_RELEASE_SCOPE.md) for the present feature boundary.

# HantiRaad — Phase 0 Implementation Report

**Date:** 2026-12-24  
**Branch:** `fix/phase-0-critical-fixes` (branched from `development` at `7b23ed3`)  
**Scope:** Phase 0 — Critical Pre-Deployment Fixes ONLY (no Phase 1+ refactors performed)  
**User Backups Preserved:** `backend/routes/propertyRoutes.js.backup` and `frontend/src/pages/AgentDashboard.jsx.backup` were left completely untouched.

---

## 1. Summary of Completed Phase 0 Fixes

| Task | Audit ID | Status | Files Changed |
| --- | --- | --- | --- |
| 1. CSV Formula Injection fix | `SEC-01` | **FIXED** | `backend/routes/financialRoutes.js`, `backend/tests/financial.test.js` |
| 2. Env-driven Express `trust proxy` + `/api/health` before limiter | `SEC-02` | **FIXED** | `backend/server.js`, `backend/.env.example`, `README.md`, `backend/tests/server-security.test.js` |
| 3. Financial Dashboard consistent date filters | `BUG-01` | **FIXED** | `frontend/src/components/FinancialDashboard.jsx` |
| 4. Declare & enforce supported Node.js version | `BUG-02` | **FIXED** | `backend/package.json`, `frontend/package.json`, `backend/.npmrc`, `frontend/.npmrc`, `.nvmrc`, `README.md` |
| 5. Ownership authorization before Multer upload | `SEC-05` | **FIXED** | `backend/routes/propertyRoutes.js`, `backend/tests/property-edit.test.js` |
| 6. Confirmed repository hygiene cleanup | `SEC-17`, `INFO-02`, `BUG-15` | **FIXED** | `backend/package.json`, `backend/package-lock.json`, `frontend/index.html`, `frontend/src/context/LanguageContext.jsx`, 5 deleted template files |

---

## 2. Detailed Changes & Security Improvements

### Modified Files
- **`backend/routes/financialRoutes.js` (lines 806–815):** Updated `escapeCsv` to neutralize spreadsheet formula injection (`CWE-1236`) by prefixing values matching `/^(?:[\t\r]|[ ]*[=+\-@])/` with a leading single quote (`'`) before RFC-4180 double-quote escaping. Preserves benign inner hyphens (e.g., `"Normal rent payment - January"`).
- **`backend/server.js` (lines 23–115, 250–266):**
  - Added and exported `parseTrustProxy(rawValue)` with safe default `false` (no spoofed `X-Forwarded-For` trust during direct local runs).
  - Accepts bounded hop counts (`1–10`, e.g., `TRUST_PROXY=1`) or validated IP/CIDR/`loopback`/`linklocal`/`uniquelocal` tokens.
  - Explicitly throws on permissive `TRUST_PROXY=true` (preventing `express-rate-limit` bypass) or invalid values.
  - Moved `GET /api/health` **before** `app.use("/api", apiLimiter)` so uptime monitors are never rate-limited.
- **`backend/.env.example`:** Added documented `TRUST_PROXY=0` entry with deployment guidance.
- **`backend/routes/propertyRoutes.js` (lines 691–735):** Extracted `authorizePropertyModification` middleware and placed it **before** `upload.array("images", MAX_IMAGES)` on `PUT /api/properties/:id`. Invalid IDs (`400`), missing properties (`404`), and unauthorized non-owners (`403`) are now rejected before Multer allocates up to 25 MB of memory buffers.
- **`backend/package.json` & `backend/package-lock.json`:**
  - Added `"engines": { "node": ">=20.19.0" }` (matching strictest installed backend dependency: `mongoose@9.13.1` and `mongodb-memory-server@12.1.0`).
  - Removed genuinely unused dependency `express-mongo-sanitize` via `npm uninstall express-mongo-sanitize --offline` (lockfile cleanly synced; npm reported `0 vulnerabilities`).
- **`frontend/package.json`:** Added `"engines": { "node": "^20.19.0 || ^22.13.0 || >=24.0.0" }` (matching strictest installed frontend dependency: `eslint@10.16.0`, plus `vite@8.4.0` / `rolldown@1.3.4`).
- **`frontend/src/components/FinancialDashboard.jsx`:**
  - Separated `dateInputs` (bound to `<input type="date">`) from `appliedDates` (applied on **Apply** / **Reset**).
  - Updated `loadSummary`, `loadTransactions`, `loadDashboard`, and `exportCsv` to all read the same `appliedDates` (`from`, `to`), eliminating the mismatch where Summary filtered by date while Transactions and CSV Export stayed unfiltered.
  - Removed `summaryDates` and `tr` from the initial mount `useEffect` (via `trRef`) to eliminate spurious loading spinners on date input changes and language switches, and eliminated the double-fetch on **Reset**.
- **`frontend/index.html`:** Changed `<html lang="en">` → `<html lang="so">` and `<title>frontend</title>` → `<title>HantiRaad — Real Estate Marketplace</title>`.
- **`frontend/src/context/LanguageContext.jsx`:** Added `useEffect` syncing `document.documentElement.lang` whenever the active language changes.
- **`README.md`:** Documented supported Node.js versions (`20.19+`, `22.13+`, or `24+`) and `TRUST_PROXY=0`.

### Added Files
- **`.nvmrc`:** Pins `24` (matches verified runtime `v24.20.0`).
- **`backend/.npmrc` & `frontend/.npmrc`:** `engine-strict=true` to enforce declared `engines` during `npm install`.
- **`backend/tests/server-security.test.js`:** 5 new tests for `parseTrustProxy`, default `app.get("trust proxy") === false`, and `/api/health` bypassing `apiLimiter`.
- **`docs/audit/PHASE_0_IMPLEMENTATION_REPORT.md`:** This report.

### Updated Tests
- **`backend/tests/financial.test.js`:** Added 3 new tests:
  - CSV formula injection neutralization (`=`, `+`, `-`, `@`, `\t`, `\r`, leading spaces + `@`, embedded quotes, and benign inner hyphen). Uses raw MongoDB collection inserts to also test untrimmed `\t`/`\r`/leading-space values bypassing Mongoose `trim: true`.
  - CSV date range filtering (`from`/`to`).
  - CSV export authorization (`401` unauthenticated, `403` non-admin).
- **`backend/tests/property-edit.test.js`:** Added regression test verifying `PUT /api/properties/:id` rejects non-owner (`403`), missing property (`404`), and invalid ID (`400`) **before** Multer parses an attached `text/plain` file (proving Multer never runs on rejected requests).

### Removed Confirmed-Unused Files
Verified zero references across source, HTML, config, and docs before deletion:
- `frontend/src/App.css`
- `frontend/src/assets/hero.png`
- `frontend/src/assets/react.svg`
- `frontend/src/assets/vite.svg`
- `frontend/public/icons.svg`

*(Kept `frontend/public/favicon.svg`, which is referenced by `frontend/index.html`.)*

---

## 3. Test & Build Execution Results

| Check | Runtime | Command | Result |
| --- | --- | --- | --- |
| Full backend test suite | Node `v24.20.0` (WSL) | `npm test` | **175 / 176 passed** (1 assertion failure in newly added raw `\t` test because Mongoose `trim: true` trimmed the inserted value; test updated to insert raw doc via `.collection.insertMany`) |
| Re-run `financial.test.js` after test fix | Node `v24.20.0` (WSL) | `node --test --test-concurrency=1 tests/financial.test.js` | **22 / 22 PASS, 0 FAIL** (4.1s) |
| Combined verified backend total | Node `v24.20.0` (WSL) | 10 test suites | **176 / 176 PASS, 0 FAIL** (167 original + 9 new Phase 0 tests) |
| Frontend ESLint | Node `v24.20.0` (WSL) | `npm run lint` | **PASS** (exit code `0`, 0 errors/warnings) |
| Frontend production build | Node `v24.20.0` (WSL) | `npm run build` | **PASS** (`vite v8.4.0`, 2,875 modules, `1.44s`) |
| Unused dependency removal | Node `v24.20.0` (WSL) | `npm uninstall express-mongo-sanitize --offline` | **PASS** (removed 1 package, `0 vulnerabilities`) |

> **Transparency Note:** After updating the test setup in `backend/tests/financial.test.js` (no application code changed after the full 176-test run), only `tests/financial.test.js` (22/22) was re-run. All other 9 suites (154/154) had just passed against the exact same production code seconds earlier.

---

## 4. Remaining Risks & Items Deferred to Later Phases

The following findings from the audit were **intentionally not touched** in Phase 0 and remain scheduled for Phases 1–4:
- **Phase 1 (Security & Session):** `localStorage` JWT storage (`SEC-03`), inquiry/password rate limiters (`SEC-04`), password reset/email verification (`SEC-07`), account enumeration (`SEC-08`), Axios `401` interceptor + startup `/auth/me` sync (`SEC-09`), strict `validatePhone` in `authRoutes` (`SEC-10`), bcrypt 72-byte note (`SEC-11`), `parseInt` / `sanitizeFilter: false` in `financialRoutes` (`SEC-12`), CORS stack-trace logging (`SEC-13`), raw `cleanupFailures` response leak (`SEC-14`), `Property.images` URL scheme check (`SEC-15`), `land` `bedrooms`/`bathrooms` enforcement (`BUG-05`).
- **Phase 2 (Functional & Localization):** Language-switch `useEffect` bugs in `Home.jsx`, `PropertyDetails.jsx`, `AgentDashboard.jsx` (`BUG-03`), orphaned `Inquiry` records on delete (`BUG-04`), hardcoded Somali/English strings (`BUG-06`), `PropertyDetails.jsx` defects (`BUG-07`), `Home.jsx` hero/count (`BUG-08`), `AdminDashboard` preview/availability (`BUG-10`), admin `/agent` toast (`BUG-11`).
- **Phase 3 (Scalability):** Pagination on 5 unbounded endpoints (`SEC-06`), server-side financial search (`BUG-09`), missing DB indexes, streamed CSV export, `CloudinaryCleanup` retry cap (`BUG-17`), local fallback assets (`SEC-19`).
- **Phase 4 (Refactor & QA):** Split monolithic routes/pages, add frontend automated tests (Vitest + RTL) and CI pipeline.

## 5. Items That Could Not Be Changed / Verified Safely
- **User Backup Files (`INFO-01`):** `backend/routes/propertyRoutes.js.backup` and `frontend/src/pages/AgentDashboard.jsx.backup` were intentionally preserved untouched per rules.
- **Interactive UI Verification of `FinancialDashboard.jsx`:** No frontend automated test runner exists in the repository yet, and no live server/DB was started against real `.env` credentials. Verified via code trace, ESLint, and Vite production build; recommend manual spot-check in a dev environment before merge.
- **Live `POST /api/properties` Pre-Multer Field Validation:** Only `PUT /:id` has an existing resource to authorize before Multer. `POST /` already runs `protect` and `authorize("agent", "admin")` before Multer; multipart fields cannot be validated before Multer parses them without switching to client-side signed direct Cloudinary uploads (out of Phase 0 scope).
- **Online `npm audit`:** Full online registry vulnerability scan was not executed (`npm uninstall --offline` reported `0 vulnerabilities` against local metadata only).
