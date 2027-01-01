> **Historical document:** This report records an earlier implementation or audit state. It is not a description of the current application scope or active APIs. See [Current release scope](../CURRENT_RELEASE_SCOPE.md) for the present feature boundary.

# HantiRaad — Prioritized Implementation & Remediation Roadmap

**Audit Date:** 2026-12-24  
**Goal:** Move HantiRaad from *good MVP* to *production-hardened release* cleanly, safely, and in dependency order.

---

## Phase 0 — Pre-Deployment Blockers & Critical Fixes (COMPLETED — 2026-12-24)

See [PHASE_0_IMPLEMENTATION_REPORT.md](file:////wsl.localhost/Ubuntu/home/abdikadir_jerry/repos/hantiraad/docs/audit/PHASE_0_IMPLEMENTATION_REPORT.md) for full details and verification results.

1. **Pin Node.js Version (`BUG-02`) — ✅ DONE:**
   - Added `"engines": { "node": ">=20.19.0" }` to `backend/package.json` and `"engines": { "node": "^20.19.0 || ^22.13.0 || >=24.0.0" }` to `frontend/package.json`.
   - Added `engine-strict=true` in `backend/.npmrc` and `frontend/.npmrc`.
   - Added `.nvmrc` (`24`) and updated `README.md` prerequisites.
2. **Fix CSV Formula Injection (`SEC-01`) — ✅ DONE:**
   - Neutralized leading `=`, `+`, `-`, `@`, `\t`, `\r`, and leading spaces + formula triggers in `escapeCsv` (`backend/routes/financialRoutes.js:806-815`).
   - Added regression tests for `GET /api/financial/export` (formula injection including raw untrimmed DB records, date filtering, auth/RBAC) in `backend/tests/financial.test.js`.
3. **Configure `trust proxy` for Reverse Proxies (`SEC-02`) — ✅ DONE:**
   - Added safe env-driven `parseTrustProxy` in `backend/server.js` (default `false`; accepts bounded hop counts `1–10` or explicit IP/CIDR/subnet tokens; rejects permissive `true`). Documented `TRUST_PROXY=0` in `backend/.env.example` and `README.md`.
   - Mounted `GET /api/health` **before** `app.use("/api", apiLimiter)` so monitoring is not rate-limited.
   - Added unit/integration regression tests in `backend/tests/server-security.test.js`.
4. **Fix Financial Dashboard Date Range Filter Disconnect (`BUG-01`) — ✅ DONE:**
   - Separated draft `dateInputs` from `appliedDates` in `frontend/src/components/FinancialDashboard.jsx`; Summary, Transactions, and CSV Export now share consistent `appliedDates` updated only on **Apply** / **Reset**.
   - Removed immediate date-change and `tr`-triggered refetches from the mount `useEffect`.
5. **Move Ownership Check Before Multer Upload on `PUT /api/properties/:id` (`SEC-05`) — ✅ DONE:**
   - Extracted `authorizePropertyModification` middleware and placed it before `upload.array("images", MAX_IMAGES)` in `backend/routes/propertyRoutes.js`.
   - Added regression test verifying `403`/`404`/`400` responses return before Multer parses invalid MIME uploads in `backend/tests/property-edit.test.js`.
6. **Clean Repository Hygiene (`INFO-02`, `SEC-17`, `BUG-15`) — ✅ DONE (User backups preserved):**
   - **Preserved** untracked user backup files (`backend/routes/propertyRoutes.js.backup`, `frontend/src/pages/AgentDashboard.jsx.backup`) per remediation rules.
   - Removed unused `express-mongo-sanitize` from `backend/package.json` + synced `backend/package-lock.json`.
   - Removed 5 confirmed-unreferenced Vite template files (`frontend/src/App.css`, `frontend/src/assets/hero.png`, `react.svg`, `vite.svg`, `frontend/public/icons.svg`).
   - Updated `frontend/index.html` (`<html lang="so">`, `<title>HantiRaad — Real Estate Marketplace</title>`) and synced `document.documentElement.lang` in `frontend/src/context/LanguageContext.jsx`.

---

## Phase 1 — Security Hardening & Session Resilience (COMPLETED — 2026-12-24; items 11 deferred)

See [PHASE_1_IMPLEMENTATION_REPORT.md](PHASE_1_IMPLEMENTATION_REPORT.md) for full details and verification results.

7. **Frontend Session Validation & 401 Interceptor (`SEC-09`) — ✅ DONE:**
   - Added Axios response interceptor in `frontend/src/api/axios.js` to clear stored auth and dispatch an unauthorized event on `401` (excluding login/register requests) and deactivated-account `403`; network/`5xx` failures preserve the session.
   - Added startup `GET /api/auth/me` sync in `AuthContext.jsx` with `loading` state; route guards render `LoadingScreen` until sync completes, and stale sessions are cleared on `401`/`403`.
8. **Add Missing Rate Limiters (`SEC-04`) — ✅ DONE:**
   - Added per-customer `POST /api/inquiries` limiter (10 req / 15 min) after authentication, and per-user failed password-change limiter (5 failed / 15 min, `skipSuccessfulRequests`).
9. **Centralize Validation Helpers (`SEC-10`, `SEC-11`, `SEC-12`, `SEC-15`, `BUG-05`, `BUG-18`) — ✅ DONE:**
   - Created `backend/utils/validators.js` with strict `isValidPhone`, `isValidObjectId`, `parseStrictInt`, `parseStrictIsoDate`, `isValidImageUrl`, and bcrypt 72-byte helper; reused across auth, inquiry, favorite, financial, property routes/models and frontend validation.
   - Enforced `bedrooms: 0, bathrooms: 0` for `land` in `Property.js` `pre("validate")`, `propertyRoutes.js`, and `AgentDashboard.jsx`.
   - Enforced 72-byte UTF-8 password limit on register/password change plus frontend; added dummy bcrypt compare for unknown-email login (`SEC-16`); admin JWT expiry reduced to `1d` as interim `SEC-03` mitigation.
   - Added `payer`/`payee` existence checks in financial transaction creation (`SEC-18`).
10. **Stop Leaking Internal Errors & Noise (`SEC-13`, `SEC-14`) — ✅ DONE:**
    - Removed raw `cleanupFailures` from `PUT /api/properties/:id` HTTP response body.
    - CORS rejection now responds `403` without stack-trace logging; central error handler logs only `5xx`.
11. **Plan Cookie-Based Auth Migration (`SEC-03`) & Account Recovery (`SEC-07`, `SEC-08`) — ⏳ EVALUATED / DEFERRED:**
    - Evaluated `HttpOnly; Secure; SameSite=Lax` cookie auth with short-lived access/refresh tokens and CSRF protection; intentionally deferred rather than performing an incomplete migration. Interim mitigation: admin JWT expiry reduced to `1d`, `localStorage` risk documented in Phase 1 report.
    - Account recovery / email verification remain deferred: no email provider (Resend/SendGrid/SMTP) exists in the repository, so no incomplete password-reset/verification endpoints were invented. Registration keeps `409` duplicate-email response as a documented enumeration trade-off (`SEC-08`). Revisit when email infrastructure is configured (consume `User.isVerified`).

---

## Phase 2 — High-Value Functional & UX Fixes (3–5 days)

12. **Eliminate Language-Switch Re-fetch Bugs (`BUG-03`):**
    - Decouple `t`, `tr`, and `isEnglish` from `useEffect` data-fetching deps in `Home.jsx`, `PropertyDetails.jsx`, `FinancialDashboard.jsx`, and `AgentDashboard.jsx`.
13. **Fix Public Page Defects (`BUG-07`, `BUG-08`, `BUG-12`):**
    - Fix `PropertyDetails.jsx` price label, rental `/ month`, bathrooms display, and international WhatsApp number formatting.
    - Fix duplicate `"Hantiraad"` in Somali hero heading and separate global total vs filtered count in `Home.jsx`.
    - Add keyword search input and sort dropdown (`newest`, `oldest`, `price-low`, `price-high`) to `Home.jsx`.
14. **Fix Dashboard Gaps (`BUG-04`, `BUG-10`, `BUG-11`, `BUG-13`, `BUG-14`, `BUG-20`):**
    - Populate `agent` in `GET /api/inquiries/my-inquiries`.
    - Add property snapshot (title/price/district) on `Inquiry` or switch to soft-delete so deleted properties do not leave blank orphaned inquiries.
    - Add read-only Property Preview Modal + Availability column/filter to `AdminDashboard.jsx`.
    - Fix admin creation/edit message in `AgentDashboard.jsx`.
    - Replace native `window.confirm()` calls with a shared reusable `ConfirmModal` component.
    - Support replacing legacy images (with `publicId: null`) cleanly.
15. **Complete Localization Consistency (`BUG-06`, `BUG-19`):**
    - Migrate all inline `tr(...)` / hardcoded Somali / hardcoded English strings in `AdminDashboard.jsx`, `Login.jsx`, `Register.jsx`, `AgentApproval.jsx`, `AgentDashboard.jsx`, `Footer.jsx`, and `DashboardLayout.jsx` into `translations.js`.
    - Remove or wire the 19 unused translation keys.
    - Standardize brand spelling to **HantiRaad** everywhere.

---

## Phase 3 — Scalability, Pagination & Performance (3–5 days)

16. **Add Pagination & Server-Side Search (`SEC-06`, `BUG-09`):**
    - Add `page`/`limit` pagination to: `GET /api/auth/users`, `GET /api/properties/agent/my-properties`, `GET /api/properties/admin/all`, `GET /api/inquiries/agent`, `GET /api/inquiries/my-inquiries`.
    - Add `search` query support to `GET /api/financial/transactions`.
17. **Add Missing Database Indexes & Text Search:**
    - `Inquiry`: `{ property: 1, createdAt: -1 }`.
    - `FinancialTransaction`: `{ originalTransaction: 1, type: 1, status: 1 }`.
    - `Property`: compound text index on `title`, `description`, `location.district`, `location.landmark`.
18. **Stream CSV Export & Cap Cleanup Retries (`BUG-17`):**
    - Stream `/api/financial/export` using a Mongoose cursor instead of loading 10,000 docs into RAM.
    - Add `maxAttempts` + `status: "failed"` dead-letter state to `CloudinaryCleanup`.
19. **Optimize Media Delivery:**
    - Bundle local fallback property images instead of external Unsplash/`placehold.co` URLs (`SEC-19`).
    - Apply Cloudinary transformation URLs (`f_auto,q_auto,w_600` for cards, `w_1200` for detail gallery).
20. **Add Structured Logging & Audit Trail:**
    - Introduce `pino` (or `winston`) with request IDs; record admin moderation, agent approval, user deactivation, and financial verification audit logs.

---

## Phase 4 — Maintainability Refactor & QA Expansion (Ongoing)

21. **Extract Backend Controller/Service Layers:**
    - Split `propertyRoutes.js` (1,152 lines) and `financialRoutes.js` (857 lines) into `routes/` + `controllers/` + `services/` + `validators/`.
22. **Decompose Monolithic React Pages:**
    - Split `AgentDashboard.jsx` (2,215 lines), `AdminDashboard.jsx` (1,881 lines), and `FinancialDashboard.jsx` (1,374 lines) into focused tab/modal subcomponents and custom hooks.
23. **Expand Automated Testing:**
    - Add missing backend tests for `GET /api/health`, `GET /api/auth/users`, `GET /api/properties/:id`, `GET /api/properties/agent/my-properties`, `PATCH /api/properties/:id/availability`, `GET /api/properties/admin/all`, and `GET /api/financial/export` (including CSV injection test).
    - Add frontend unit/component tests (Vitest + React Testing Library) and CI workflow (GitHub Actions running `npm test`, `npm run lint`, `npm run build`, and `npm audit`).
