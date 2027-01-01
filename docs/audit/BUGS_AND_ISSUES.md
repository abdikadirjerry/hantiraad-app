> **Historical document:** This report records an earlier implementation or audit state. It is not a description of the current application scope or active APIs. See [Current release scope](../CURRENT_RELEASE_SCOPE.md) for the present feature boundary.

# HantiRaad — Prioritized Bugs, Defects & Issues Registry

**Audit Date:** 2026-12-24  
**Scope:** Confirmed functional bugs, UX defects, business-logic mismatches, localization defects, and runtime/code-quality issues. (Security-specific findings are cross-referenced to [SECURITY_REPORT.md](file:///home/abdikadir_jerry/repos/hantiraad/docs/audit/SECURITY_REPORT.md).)

> **Phase 1 Remediation Update (2026-12-24):** Functional items resolved in Phase 1 are marked `FIXED — Phase 1` below (`BUG-05`, `BUG-16`, `BUG-18`). Remaining items are unresolved and scheduled for later roadmap phases; see [PHASE_1_IMPLEMENTATION_REPORT.md](PHASE_1_IMPLEMENTATION_REPORT.md).
>
> **Phase 1 Review Polish Update (2026-12-24):** Independent review findings `P1-F01`–`P1-F04` were corrected and regression-tested; see [PHASE_1_POLISH_REPORT.md](PHASE_1_POLISH_REPORT.md) and the Phase 1 Review Polish section below. Existing functional items and the original counts remain unchanged.

---

## Summary by Severity

| Severity | Count |
| --- | --- |
| **CRITICAL** | 0 |
| **HIGH** | 2 |
| **MEDIUM** | 9 |
| **LOW** | 9 |
| **INFO** | 4 |

---

## HIGH Priority Bugs

### BUG-01 — Financial Dashboard Date Filter Does Not Filter Transaction Ledger or CSV Export *(FIXED — Phase 0)*
- **Severity:** HIGH
- **Status:** **FIXED (2026-12-24)** — `dateInputs` and `appliedDates` separated; Summary, Transactions, and Export now share `appliedDates` updated on **Apply** / **Reset**. Mount `useEffect` no longer refetches on date edits or language change.
- **Area:** Frontend / Financial Management
- **Location:** `frontend/src/components/FinancialDashboard.jsx:104-114, 138-162, 188-226, 419-431`
- **Description:** The date picker form binds to `summaryDates` (`from`, `to`), which is sent **only** to `GET /api/financial/summary`. Meanwhile, `loadTransactions()` and `exportCsv()` read `filters.from` and `filters.to`, which have **no UI inputs** and remain `""` permanently.
- **Impact:** Administrators filtering by date range see filtered summary KPIs/charts alongside an **unfiltered** transaction table and export **all** historical transactions to CSV — creating misleading financial reconciliation reports.
- **Fix:** Pass `summaryDates` (or unify `from`/`to` in one filter state) to `loadTransactions` and `exportCsv`, and reload both summary and transactions only when clicking **Apply** or **Reset**.

### BUG-02 — Runtime Crash on Node.js 18.x (Missing `"engines"` Specification) *(FIXED — Phase 0)*
- **Severity:** HIGH
- **Status:** **FIXED (2026-12-24)** — Declared `"engines"` in `backend/package.json` (`>=20.19.0`) and `frontend/package.json` (`^20.19.0 || ^22.13.0 || >=24.0.0`), enforced via `engine-strict=true` in `.npmrc`, added root `.nvmrc` (`24`), and updated `README.md`.
- **Area:** Deployment / Compatibility / Build
- **Location:** `backend/package.json`, `frontend/package.json`
- **Description:** Neither package declares `"engines"`. Under the WSL default system runtime (`Node v18.19.1`), both `npm test` (backend) and `npm run build` (frontend) crash immediately at import time:
  - Backend: `TypeError: Cannot read properties of undefined (reading 'get')` in `webidl-conversions/lib/index.js:299` (Mongoose 9 requires Node ≥ 20).
  - Frontend: `SyntaxError: The requested module 'node:util' does not provide an export named 'styleText'` in `rolldown` (Vite 8 requires Node ≥ 20.12 / 22+).
- **Evidence:** Confirmed by running both commands under Node `v18.19.1` (fail) vs Node `v24.20.0` (167/167 backend tests pass, frontend build succeeds in 1.40s).
- **Fix:** Add `"engines": { "node": ">=22.0.0" }` (or `>=20.19.0`, matching installed dependency engines) to both `package.json` files and add `.nvmrc` at repo root. Document required Node version in `README.md`.

---

## MEDIUM Priority Bugs

### BUG-03 — Switching Language Triggers Re-fetches and Wipes Active User State
- **Severity:** MEDIUM
- **Area:** Frontend / State Management / Localization
- **Locations:**
  - `frontend/src/pages/Home.jsx:130-179` (`useEffect` depends on `[isEnglish]`) — resets search results back to page 1 unfiltered while leaving `activeQuickTab` visually highlighted!
  - `frontend/src/pages/PropertyDetails.jsx:51-88` (`useEffect` depends on `[id, t, user?.phone]`) — re-fetches property, **wipes typed inquiry message**, resets gallery image index to `0`, and clears `sent` success banner!
  - `frontend/src/components/FinancialDashboard.jsx:188-229` (`useEffect` depends on `[queryString, summaryDates, tr]`) — triggers full-screen spinner, resets table to page 1, and refetches immediately on every date input change (even before clicking Apply).
  - `frontend/src/pages/AgentDashboard.jsx:215-266` (`loadData` depends on `[tr]`) — unnecessarily re-fetches both properties and inquiries when switching language.
- **Fix:** Remove `t`, `tr`, and `isEnglish` from data-fetching `useEffect` dependency arrays; read localized error strings via a `ref` (as `Profile.jsx:31-36` and `MyInquiries.jsx:44-49` already do properly!).

### BUG-04 — Orphaned `Inquiry` Records Remain After Property Deletion
- **Severity:** MEDIUM
- **Area:** Backend / Database Integrity
- **Location:** `backend/routes/propertyRoutes.js:943-1023`
- **Description:** Deleting a property removes references from `User.favorites` (`User.updateMany` `$pull`) and queues `CloudinaryCleanup`, but leaves all `Inquiry` documents referencing that `property` ID intact (dangling references).
- **Impact:** In `MyInquiries`, `AgentDashboard`, and `AdminDashboard`, deleted properties show `"Property unavailable"` / `"deleted"` with no snapshot of the property title or price.
- **Fix:** Decide on policy: either soft-delete properties (`isDeleted: true`), block deletion if active inquiries exist, or store a small property snapshot (`propertyTitle`, `propertyDistrict`) on `Inquiry` at creation time.

### BUG-05 — Land Properties Can Store Non-Zero `bedrooms` / `bathrooms` *(FIXED — Phase 1)*
- **Severity:** MEDIUM
- **Status:** **FIXED (2026-12-24, Phase 1)** — `Property` `pre("validate")` and `validatePropertyInput` coerce land `bedrooms`/`bathrooms` to `0`; `AgentDashboard.jsx` clears the fields on category change and submits `0` for land. Covered by `backend/tests/property-create.test.js` and `backend/tests/phase1-security.test.js`.
- **Area:** Business Logic / Database / Frontend
- **Locations:** `backend/models/Property.js:154-173`, `backend/routes/propertyRoutes.js:318-355`, `frontend/src/pages/AgentDashboard.jsx:400-410`
- **Description:** If a user enters bedrooms/bathrooms while `house` is selected, then switches category to `land`, `AgentDashboard` hides those inputs without clearing them and sends them to the backend. Neither `validatePropertyInput` nor `Property` schema zeroes or rejects non-zero bedrooms/bathrooms for `land`.
- **Fix:** Clear `bedrooms`/`bathrooms` when switching to `land` in `AgentDashboard.jsx`, and coerce them to `0` (or reject non-zero values) in `propertyRoutes.js` and `Property.js` `pre("validate")`.

### BUG-06 — Hardcoded Somali-Only Text in `AdminDashboard.jsx` (Breaks English Mode)
- **Severity:** MEDIUM
- **Area:** Localization
- **Location:** `frontend/src/pages/AdminDashboard.jsx` (lines `158, 187, 206, 213, 250, 267, 276, 286, 297, 310, 318, 333, 338-340, 360-367, 384-396, 427-445, 593`)
- **Description:** Page title (`"Qaybta Maamulka Guud (Admin)"`), chart category/type labels (`"Guryo (House)"`, `"Kiro (Rent)"`, etc.), error messages, success toasts, and `window.confirm()` dialogs are hardcoded in Somali even when English (`en`) is active. Additionally, 17 translation keys under `adminAgentApproval.*` in `translations.js` sit completely unused.
- **Fix:** Replace inline strings with `t(...)` keys from `translations.js` (and similarly migrate hardcoded English strings in `Login.jsx:142, 240, 297`, `Register.jsx:161, 326, 360`, `AgentApproval.jsx:153, 244`, `AgentDashboard.jsx:1152`).

### BUG-07 — `PropertyDetails.jsx` Wrong Price Label, Missing Bathrooms, Missing `/month`, Broken International WhatsApp
- **Severity:** MEDIUM
- **Area:** Frontend / Public Interface
- **Locations:**
  - `frontend/src/pages/PropertyDetails.jsx:340`: Price box header displays `{t("details.purpose")}` ("Listing Type") instead of a "Price" label.
  - `frontend/src/pages/PropertyDetails.jsx:342-344`: Rental prices omit `/ month` suffix (shown on `PropertyCard.jsx:148-152`, missing on details page).
  - `frontend/src/pages/PropertyDetails.jsx:350-385`: `bathrooms` specification is never displayed (even though `PropertyCard.jsx:168-171` displays it).
  - `frontend/src/pages/PropertyDetails.jsx:155-166`: `formatWhatsAppNumber` blindly prepends `252` to any number not starting with `252`, breaking non-Somali numbers (e.g., `+44...` → `25244...`).
- **Fix:** Add `details.price` translation key, show `/ month` for rentals, add bathrooms card for house/apartment, and respect leading `+` country codes in `formatWhatsAppNumber`.

### BUG-08 — Duplicate Brand Name in Somali Hero Heading & Filtered Count Shown as Platform Total
- **Severity:** MEDIUM
- **Area:** Frontend / Home Page
- **Locations:**
  - `frontend/src/pages/Home.jsx:286-291`: Somali hero reads `"Ka Hel Hantiraad Hoygaaga ama Dhulkaaga Hantiraad"` (`Hantiraad` appears twice).
  - `frontend/src/pages/Home.jsx:421`: Stats banner displays `{totalCount}+ {t("home.properties")}`, which changes to the *filtered* count (e.g., `0+` or `1+`) whenever the user applies a search filter!
- **Fix:** Remove the duplicate word in the Somali hero copy, and cache the initial unfiltered total count separately from pagination `totalCount`.

### BUG-09 — Financial Transaction Search Only Filters Current Page (10 Items)
- **Severity:** MEDIUM
- **Area:** Frontend / Financial Management
- **Location:** `frontend/src/components/FinancialDashboard.jsx:250-270`
- **Description:** The transaction ledger search box filters `transactions` in memory — only the 10 records on the current page — instead of searching across all transactions in MongoDB.
- **Fix:** Add a `search` query parameter to `GET /api/financial/transactions` (matching `description`, `reference`, or valid `_id`) with debounced frontend querying.

### BUG-10 — Admin Cannot Preview Full Property Details or Manage Availability / Rejected Agents
- **Severity:** MEDIUM
- **Area:** Admin Dashboard / Business Workflow
- **Locations:** `frontend/src/pages/AdminDashboard.jsx:880-1040, 1290-1430`, `backend/routes/authRoutes.js:368-372`
- **Description:**
  1. In Property Management, admins only see a small thumbnail, title, district, category, price, and agent — they **cannot inspect the description, bedrooms, bathrooms, area, landmark, or gallery images** before approving/rejecting.
  2. Availability (`available`/`rented`/`sold`) is neither shown nor filterable in the Admin property table.
  3. In Agent Applications, only `pending` agents are rendered (`approved`/`rejected` agents cannot be inspected or reconsidered), and backend `PATCH /api/auth/users/:id/agent-approval` rejects changes once status leaves `pending`.
- **Fix:** Add a read-only Property Preview Modal in `AdminDashboard.jsx`, show an Availability column + filter, and add tabs/filters (plus an optional re-review policy) for rejected/approved agents.

### BUG-11 — Admin Using `/agent` Dashboard Receives Incorrect "Pending Approval" Message
- **Severity:** MEDIUM
- **Area:** Frontend / Agent Dashboard
- **Location:** `frontend/src/pages/AgentDashboard.jsx:590-608`
- **Description:** Admins can access `/agent` (`App.jsx:62`, `authorize("agent", "admin")`). When an admin creates or edits a property there, the backend auto-approves (`propertyRoutes.js:665`) or preserves status (`propertyRoutes.js:895-898`), yet the UI always tells them the property is `"waiting for admin approval"`.
- **Fix:** Check `user?.role === "admin"` (or render the backend's returned `response.data.message`) in the notification.

---

## LOW Priority Bugs

### BUG-12 — `Home.jsx` Does Not Expose Backend `keyword` Search or `sort` Options
- **Location:** `frontend/src/pages/Home.jsx:21-27, 299-384` vs `backend/routes/propertyRoutes.js:372-380, 495-504`
- **Description:** Backend supports `keyword` and `sort` (`newest`, `oldest`, `price-low`, `price-high`), none of which are rendered in the UI.

### BUG-13 — `GET /api/inquiries/my-inquiries` Omits Agent Contact Info
- **Location:** `backend/routes/inquiryRoutes.js:123-126`
- **Description:** Populates `property` only, not `agent` (`name phone email`), so customers viewing `MyInquiries.jsx` cannot call or message the agent from their inquiry list.

### BUG-14 — Legacy Images Without Cloudinary `publicId` Cannot Be Deleted During Edit
- **Location:** `backend/routes/propertyRoutes.js:785-792`, `frontend/src/pages/AgentDashboard.jsx:1149-1166`
- **Description:** Properties whose `imagePublicIds` array is empty unconditionally retain all legacy URLs on edit, preventing agents/admins from replacing outdated legacy images.

### BUG-15 — Default Vite `<title>frontend</title>` & Static `lang="en"` *(FIXED — Phase 0)*
- **Status:** **FIXED (2026-12-24)** — Updated `frontend/index.html` (`<html lang="so">`, `<title>HantiRaad — Real Estate Marketplace</title>`) and added `document.documentElement.lang = language` sync in `frontend/src/context/LanguageContext.jsx`.
- **Location:** `frontend/index.html:2, 7`, `frontend/src/context/LanguageContext.jsx`
- **Description:** Browser tab displays `frontend`, and `<html lang="en">` never updates to `so` even though Somali is the default language.

### BUG-16 — `Login.jsx` Client Password Min Length (6) Mismatches Registration (8) *(FIXED — Phase 1)*
- **Status:** **FIXED (2026-12-24, Phase 1)** — `Login.jsx` and both Somali/English `login.passwordMin` translations now require 8 characters, matching registration and backend validation; frontend also enforces the 72-byte bcrypt limit on registration/password change.
- **Location:** `frontend/src/pages/Login.jsx:44` vs `Register.jsx:60`, `authRoutes.js:103`
- **Description:** Minor inconsistency (keeping `6` only makes sense if pre-existing legacy accounts have 6-char passwords).

### BUG-17 — `CloudinaryCleanup` Worker Retries Permanently Failing Jobs Forever
- **Location:** `backend/services/cloudinaryCleanupWorker.js:15-19, 99-105`
- **Description:** There is no `maxAttempts` / dead-letter status; a permanently broken job retries every 60 minutes indefinitely.

### BUG-18 — Silent Calendar Date Rollover in Financial Routes *(FIXED — Phase 1)*
- **Status:** **FIXED (2026-12-24, Phase 1)** — Replaced permissive `new Date(...)` parsing with shared `parseStrictIsoDate` for list/summary/export filters and `POST` payment dates; invalid calendar dates now return `400`. Covered by `backend/tests/phase1-security.test.js`.
- **Location:** `backend/routes/financialRoutes.js:33-47, 253`
- **Description:** `new Date("2026-02-31")` silently becomes `2026-03-03` instead of returning `400 Invalid payment date`.

### BUG-19 — Inconsistent Brand Casing (`HantiRaad` vs `Hantiraad`)
- **Location:** `Footer.jsx:44`, `DashboardLayout.jsx:86`, `AgentApproval.jsx:153, 244`, `Home.jsx:289` vs `Navbar.jsx:52`, `Login.jsx:120`
- **Description:** Mixed capitalization across headers, footer, and copy.

### BUG-20 — Native `window.confirm()` Used in `AdminDashboard` & `FinancialDashboard`
- **Location:** `AdminDashboard.jsx:297, 333, 502`, `FinancialDashboard.jsx:340`
- **Description:** Native browser dialogs break visual consistency and localization styling compared to the accessible confirmation modal already built in `AgentDashboard.jsx:2150-2211`.

---

## Phase 1 Review Polish — 2026-12-24

### P1-F01 — Startup `/auth/me` Sync Could Overwrite Newer Login/Logout *(FIXED — Phase 1 review polish)*
- **Severity:** MEDIUM (review WARNING)
- **Status:** **FIXED (2026-12-24, review polish)** — `AuthContext` now tracks a session generation plus captured token/generation; `runStartupSessionSync` in `frontend/src/utils/authSession.js` ignores stale startup responses/errors and cannot overwrite a newer login or reverse a newer logout. Public `/login` and `/register` use `AuthFormRoute` loading guard while stored-session verification is pending (fresh users with no stored token are not blocked). Normal network-error/`5xx` behavior preserved.
- **Evidence:** `frontend/src/context/AuthContext.jsx:39-133`, `frontend/src/utils/authSession.js:25-57`, `frontend/src/App.jsx:40-49, 153-175`; 6 tests in `frontend/tests/auth-session.test.js`.

### P1-F02 — Stale `401` / Deactivated-`403` Axios Responses Cleared Newer Sessions *(FIXED — Phase 1 review polish)*
- **Severity:** MEDIUM (review WARNING)
- **Status:** **FIXED (2026-12-24, review polish)** — Request interceptor associates each request with its sent token; response interceptor only clears stored auth/dispatches unauthorized when the failed request token matches the current stored token. Auth-flow exclusions, ordinary `403`, network-error, and `5xx` behavior preserved; duplicate events prevented.
- **Evidence:** `frontend/src/api/axios.js:28-87`, `frontend/src/utils/authSession.js:1-23`; 6 tests in `frontend/tests/axios-auth.test.js`.

### P1-F03 — Legacy Inactive Account Reactivation Could Revive Old Tokens *(FIXED — Phase 1 review polish)*
- **Severity:** LOW (review WARNING)
- **Status:** **FIXED (2026-12-24, review polish)** — `tokenVersion` increments on every actual `isActive` status transition (active→inactive and legacy inactive→active); repeated activation of an already-active account does not increment. Self-deactivation/last-admin protections unchanged.
- **Evidence:** `backend/routes/authRoutes.js:481-486`, `backend/middleware/authMiddleware.js:40-48`; regression tests in `backend/tests/phase1-security.test.js` for legacy inactive reactivation, fresh login, and idempotent active re-activation.

### P1-F04 — Legacy Invalid Phone Data Blocked Unrelated User Saves *(FIXED — Phase 1 review polish; pre-production migration recommended)*
- **Severity:** LOW (review WARNING)
- **Status:** **FIXED (2026-12-24, review polish)** — `User.phone` schema validator validates all new documents and explicitly modified phone values strictly, but skips revalidation for existing documents whose phone was not modified, allowing unrelated profile/password/admin saves for legacy invalid-phone records. Route validation still rejects invalid new/modified input. No production data was modified; safe pre-production audit/migration recommendation documented in `docs/audit/PHASE_1_POLISH_REPORT.md` Section 6.
- **Evidence:** `backend/models/User.js:22-45`; regression test in `backend/tests/phase1-security.test.js` covering legacy record unrelated saves and strict rejection of invalid new/changed phones.

---

## Informational / Code Hygiene Items

- **INFO-01:** Untracked backup files in repository: `backend/routes/propertyRoutes.js.backup` (31 KB) and `frontend/src/pages/AgentDashboard.jsx.backup` (43 KB). *(Intentionally preserved during Phase 0 — do not delete user backups.)*
- **INFO-02:** *(FIXED — Phase 0, 2026-12-24)* Removed confirmed-unreferenced Vite template assets: `frontend/src/App.css`, `frontend/src/assets/hero.png`, `react.svg`, `vite.svg`, `frontend/public/icons.svg`.
- **INFO-03:** Commented-out dead code `getAvailabilityLabel` (`AgentDashboard.jsx:824-832`) and unused `mountedRef` (`AdminDashboard.jsx:90, 169-174`).
- **INFO-04:** 19 unused translation keys in `frontend/src/translations/translations.js` (`home.title`, `agentApproval.profile`, and all 17 `adminAgentApproval.*` keys).
