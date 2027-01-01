> **Historical document:** This report records an earlier implementation or audit state. It is not a description of the current application scope or active APIs. See [Current release scope](../CURRENT_RELEASE_SCOPE.md) for the present feature boundary.

# HantiRaad — Comprehensive Full-Stack Codebase Audit Report

**Audit Date:** 2026-12-24  
**Repository:** `hantiraad` (`HEAD`: `7b23ed3`)  
**Audit Type:** Full-Stack Engineering, Security (OWASP), API, Database, Frontend, Business Logic, Performance & QA Audit (Read-Only)  
**Target Market:** Hargeisa, Somaliland | **Currency:** USD | **Languages:** Somali (`so`) & English (`en`)

---

## 1. Executive Summary

HantiRaad is a **well-structured, security-conscious MERN stack graduation/MVP application** that exceeds typical baseline quality in several areas: isolated automated backend testing (167 passing tests on Node v24.20.0), atomic MongoDB refund locking with transactions, server-side JWT `tokenVersion` revocation, magic-byte image validation, queued Cloudinary asset cleanup with retries, Helmet headers, CORS allowlisting, rate limiting, and `mongoose.set("sanitizeFilter", true)`.

However, the audit uncovered **several confirmed bugs, security hardening gaps, runtime compatibility hazards, architectural monoliths, and localization/UX defects** that should be resolved before production deployment.

### Key Metrics at a Glance

| Metric | Result |
| --- | --- |
| **Overall Health** | **Good / Production-Candidate After Targeted Fixes** (7.5 / 10) |
| **Backend API Endpoints Discovered** | **32** (31 consumed by frontend + 1 `/api/health`) |
| **API Endpoint Integration Status** | **31 Working & Integrated**, **0 Broken URLs/Methods**, **1 Health Check**, **Several Missing Pagination/Validation Hardening** |
| **Security Findings** | **0 Critical**, **2 High**, **7 Medium**, **7 Low**, **5 Informational** (see [SECURITY_REPORT.md](file:///home/abdikadir_jerry/repos/hantiraad/docs/audit/SECURITY_REPORT.md)) |
| **Functional Bugs & Issues** | **2 High**, **9 Medium**, **9 Low** (see [BUGS_AND_ISSUES.md](file:///home/abdikadir_jerry/repos/hantiraad/docs/audit/BUGS_AND_ISSUES.md)) |
| **Backend Tests (Node v24.20.0)** | **167 / 167 PASS** (9 test suites, 79.1s, isolated `MongoMemoryServer` / `MongoMemoryReplSet`) |
| **Backend Tests (Node v18.19.1 — WSL default)** | **0 / 9 Suites FAIL** at import time (Mongoose 9 / `webidl-conversions` requires Node ≥ 20) |
| **Frontend ESLint** | **PASS** (0 errors, 0 warnings) |
| **Frontend Production Build (Node v24.20.0)** | **PASS** (`vite build`, 1.40s) |
| **Frontend Production Build (Node v18.19.1)** | **FAIL** (`rolldown` requires `node:util` `styleText`, Node ≥ 20.12 / 22+) |
| **Translation Key Parity (`so` vs `en`)** | **162 SO / 162 EN** (0 missing pairs, 0 undefined `t()` keys, **19 unused keys**, extensive inline `tr()` & hardcoded strings) |
| **Unused Dependencies** | 1 (`express-mongo-sanitize` in `backend/package.json`) |
| **Tracked Secret Exposure in Git** | **None** (`.env` / `.env.local` properly ignored; only `.env.example` tracked) |

### Verified Technology Stack

| Layer | Expected | Actual Implementation (Verified) |
| --- | --- | --- |
| Frontend | React | React `^19.3.1`, React Router `^7.18.7`, Vite `^8.4.0`, Tailwind CSS `^4.3.5`, Axios `^1.21.1`, Recharts `^3.11.3`, Lucide React `^1.84.0` |
| Backend | Node.js + Express.js | Express `^5.3.0` (CommonJS), `helmet` `^8.3.0`, `cors` `^2.8.6`, `express-rate-limit` `^8.7.5`, `dotenv` `^18.0.10` |
| Database | MongoDB + Mongoose | Mongoose `^9.13.1` with `sanitizeFilter: true` |
| Authentication | Verify | Stateless JWT (`jsonwebtoken` `^9.0.3`, HS256, 7d expiry) stored in `localStorage` + `bcryptjs` `^3.0.3` (12 salt rounds) + DB-backed `tokenVersion` revocation |
| Image Uploads | Verify | `multer` `^2.5.0` (`memoryStorage`, 5 MB/file, max 5 files) + magic-byte signature validation + Cloudinary `^2.11.0` upload stream + `CloudinaryCleanup` MongoDB retry queue worker |
| Testing | Verify | Node.js built-in test runner (`node --test --test-concurrency=1`), Supertest `^7.3.2`, `mongodb-memory-server` `^12.1.0` |
| Bonus Module | Beyond SRS MVP | Admin Financial Management module (`/api/financial/*`, `FinancialTransaction` model, `FinancialDashboard.jsx`) |

---

## 2. Project Architecture & Code Quality Assessment

**Rating: 7 / 10 (Clean layout & strong fundamentals, hampered by monolithic files and duplicated helpers)**

### Strengths
1. **Clean Separation of Concerns:** Dedicated `backend/` and `frontend/` applications with logical subdirectories (`config/`, `middleware/`, `models/`, `routes/`, `services/`, `scripts/`, `tests/` and `api/`, `components/`, `context/`, `pages/`, `translations/`).
2. **Defense-in-Depth Infrastructure:** Centralized Express error handler (`backend/server.js:94-154`), graceful shutdown handling (`backend/server.js:173-189`), `CloudinaryCleanup` background job worker with atomic claiming and exponential backoff (`backend/services/cloudinaryCleanupWorker.js:15-160`).
3. **React Code Splitting:** All pages and heavy dashboard charts (`AdminCharts`, `FinancialDashboard`) are lazy-loaded via `React.lazy` + `Suspense` (`frontend/src/App.jsx:12-21`, `frontend/src/pages/AdminDashboard.jsx:33-37`).
4. **Race-Condition Awareness:** Submission/action lock refs (`submitLockRef`, `deleteLocksRef`, `processingLocksRef`, `requestIdRef`) prevent duplicate mutations and stale UI overwrites across pages.

### Architectural Weaknesses
1. **Missing Controller/Service Layer (Backend):** Business logic, validation, Cloudinary streaming, CSV generation, and Mongoose queries live directly inside Express route handlers.
   - `backend/routes/propertyRoutes.js` — **1,152 lines**
   - `backend/routes/financialRoutes.js` — **857 lines**
   - `backend/routes/authRoutes.js` — **466 lines**
2. **Monolithic Frontend Pages:**
   - `frontend/src/pages/AgentDashboard.jsx` — **2,215 lines**
   - `frontend/src/pages/AdminDashboard.jsx` — **1,881 lines**
   - `frontend/src/components/FinancialDashboard.jsx` — **1,374 lines**
   - `frontend/src/pages/Profile.jsx` — **728 lines**
3. **Duplicated Logic:**
   - Phone validation exists in 3+ places with **different rules** (`authRoutes.js:63-69`, `inquiryRoutes.js:14-25`, `Register.jsx:51-57`, `Profile.jsx:143`, `PropertyDetails.jsx:20-32`).
   - ObjectId validation duplicated across `authRoutes.js`, `propertyRoutes.js`, `inquiryRoutes.js`, `favoriteRoutes.js`, `financialRoutes.js`.
   - `DEFAULT_IMAGE` Unsplash URL duplicated in `PropertyCard.jsx:9-10`, `PropertyDetails.jsx:17-18`, `AgentDashboard.jsx:47-48`, `MyInquiries.jsx:21-22`.
   - Logout flow duplicated across `Navbar.jsx:25-34`, `DashboardLayout.jsx:43-52`, `AgentApproval.jsx:114-123`.
4. **Untracked Backup Files & Dead Template Code:**
   - Untracked: `backend/routes/propertyRoutes.js.backup` (31,058 bytes), `frontend/src/pages/AgentDashboard.jsx.backup` (43,042 bytes).
   - Dead/unused template files: `frontend/src/App.css` (2,891 bytes), `frontend/src/assets/hero.png`, `react.svg`, `vite.svg`, `frontend/public/icons.svg`.
   - Commented-out dead code: `getAvailabilityLabel` in `frontend/src/pages/AgentDashboard.jsx:824-832`.
   - Unused ref: `mountedRef` in `frontend/src/pages/AdminDashboard.jsx:90, 169-174`.
   - Unused dependency: `express-mongo-sanitize` (`^2.2.0`) in `backend/package.json:25` (incompatible with Express 5 read-only `req.query`).
   - Unused DB field: `User.isVerified` in `backend/models/User.js:46-49`.
5. **Missing Node Version Contract:** Neither `backend/package.json` nor `frontend/package.json` declares an `"engines"` field, nor is there a `.nvmrc` / `.node-version` file.
6. **Inconsistent Brand Casing:** `HantiRaad` (`Navbar.jsx:52`, `Home.jsx:445`, `Login.jsx:120`) vs `Hantiraad` (`Footer.jsx:44`, `DashboardLayout.jsx:86`, `AgentApproval.jsx:153`, `Home.jsx:289`).

---

## 3. API Audit Summary

Full endpoint-by-endpoint matrix is documented in [API_INVENTORY.md](file:///home/abdikadir_jerry/repos/hantiraad/docs/audit/API_INVENTORY.md).

- **Total Endpoints:** 32 across 6 files (`server.js` + 5 route modules).
- **Method/URL Alignment:** 100% match between frontend Axios calls and backend routes.
- **Key Gaps:**
  - **Missing Pagination:** `GET /api/auth/users`, `GET /api/properties/agent/my-properties`, `GET /api/properties/admin/all`, `GET /api/inquiries/agent`, `GET /api/inquiries/my-inquiries`.
  - **Unused Server Features:** `GET /api/properties` supports `keyword` and `sort` (`newest`, `oldest`, `price-low`, `price-high`), neither exposed in `Home.jsx`.
  - **Financial Filter Disconnect:** `FinancialDashboard.jsx` sends `summaryDates` (`from`/`to`) only to `/api/financial/summary`, never to `/api/financial/transactions` or `/api/financial/export`.
  - **Inconsistent Response Envelopes:** Some endpoints return raw arrays (`GET /api/properties`, `GET /api/auth/users`, `GET /api/inquiries/*`), while others return objects (`{ success, count, favorites }`, `{ transactions, pagination }`, `{ message, property }`).
  - **Raw Internal Failure Leak:** `PUT /api/properties/:id` (`propertyRoutes.js:915`) returns raw `cleanupFailures` array (Cloudinary error messages).

---

## 4. Security Audit Summary (OWASP)

Full findings with severity, evidence, impact, and remediation are in [SECURITY_REPORT.md](file:///home/abdikadir_jerry/repos/hantiraad/docs/audit/SECURITY_REPORT.md).

| Severity | Count | Key Findings |
| --- | --- | --- |
| **CRITICAL** | 0 | — |
| **HIGH** | 2 | **SEC-01:** CSV Formula Injection (CWE-1236) in `GET /api/financial/export`; **SEC-02:** Missing `trust proxy` breaks IP rate limiting behind reverse proxies |
| **MEDIUM** | 7 | JWT in `localStorage` (XSS exposure); No inquiry submission rate limiting; Missing `multer` DoS ordering (buffers 25 MB before body validation); `GET /api/auth/users` / admin endpoints missing pagination (resource exhaustion); No account lockout/password reset/email verification; `POST /api/register` account enumeration; No server-side `GET /api/auth/me` sync & 401 Axios interceptor |
| **LOW** | 7 | Weak phone regex in `authRoutes`; bcrypt 72-byte truncation vs 128-char limit; `sanitizeFilter: false` + `parseInt("1abc")` in financial routes; CORS rejection logged as stack trace; Raw `cleanupFailures` returned to client; No URL scheme validation on `Property.images`; Global `tokenVersion` logout across all devices |
| **INFO** | 5 | Unused `express-mongo-sanitize`; Unverified `payer`/`payee` ObjectId references in financial transactions; Hardcoded external Unsplash/placehold.co URLs; `DEFAULT_API` localhost fallback; Legacy `agentApprovalStatus: null` compatibility bypass |

### Positive Security Controls Verified
- Passwords hashed with `bcryptjs` cost 12 (`authRoutes.js:121, 289`) and `select: false` on `User` model (`User.js:28`).
- JWT pinned to `HS256` on sign and verify (`authRoutes.js:41`, `authMiddleware.js:22-24`).
- `JWT_SECRET` length ≥ 32 enforced at startup (`server.js:158-160`).
- Public registration explicitly prevents creating `admin` accounts (`authRoutes.js:124`).
- Profile update (`PUT /me`) enforces strict allowlist `["name", "phone"]` (`authRoutes.js:193-204`).
- Ownership checks prevent IDOR on property edit/delete/availability and inquiry status updates.
- Pending/rejected agents blocked from agent routes (`authMiddleware.js:84-99`).
- Last active admin cannot be deactivated, and admins cannot self-deactivate (`authRoutes.js:423-441`).
- Refund verification uses MongoDB transactions + atomic version counter increment (`financialRoutes.js:390-505`).
- Magic-byte signature checks verify JPEG, PNG, and WebP uploads (`propertyRoutes.js:46-75`).
- `.env` files are ignored and absent from git history.

---

## 5. Database & Mongoose Audit

| Model | File | Indexes | Strengths | Issues / Gaps |
| --- | --- | --- | --- | --- |
| `User` | `backend/models/User.js` | Unique `email` | Strong field bounds, `select: false` password, `tokenVersion` | Unused `isVerified`; no schema-level email/phone format regex; `favorites` array unbounded (no max cap or duplicate-index concern handled via `$addToSet`) |
| `Property` | `backend/models/Property.js` | `agent`, `status`, `availability`, `{status, availability, createdAt}`, `{status, availability, propertyCategory, listingType, price}`, `{agent, createdAt}` | `pre("validate")` enforces land ≠ rent and land ≠ rented, clears `rejectionReason` when not rejected, image count ≤ 5 | Does NOT enforce `bedrooms === 0 && bathrooms === 0` for `land`; no URL scheme validation on `images`; no check keeping `images.length === imagePublicIds.length`; no text index for keyword search (uses unanchored `$regex`) |
| `Inquiry` | `backend/models/Inquiry.js` | `{agent, createdAt}`, `{user, createdAt}`, `{createdAt}` | Proper refs & status enum (`pending`, `contacted`, `closed`) | Missing `property` index (needed for cleanup/stats); **orphaned inquiries** remain when a property is deleted (`propertyRoutes.js:943-1023` cleans `User.favorites` only, not `Inquiry`) |
| `FinancialTransaction` | `backend/models/FinancialTransaction.js` | `type`, `status`, `{status, paymentDate}`, `{type, status, paymentDate}`, `{recordedBy, createdAt}` | Immutable `currency: "USD"` and `recordedBy`; 2-decimal validator; `refundVerificationVersion` `select: false`; `pre("validate")` checks refund linkage | Missing index on `{originalTransaction: 1, type: 1, status: 1}` for refund aggregation; `payer`/`payee` existence not validated on create; `paymentDate` allows invalid calendar rollover dates like `2026-02-31` |
| `CloudinaryCleanup` | `backend/models/CloudinaryCleanup.js` | `propertyId`, `nextAttemptAt`, `{nextAttemptAt, lockedUntil}` | Non-empty ID validation, `deleteOnlyIfPropertyMissing` guard, atomic locking | No max retry cap / dead-letter alert status (retries every 60 min indefinitely if a Cloudinary credential or ID permanently fails) |

---

## 6. Business Logic Audit (Requirements vs Implementation)

| # | Business Rule | Status | Evidence & Notes |
| --- | --- | --- | --- |
| 1 | Categories: House, Apartment, Land | **PASS** | Enforced in `Property.js:40-46`, `propertyRoutes.js:13`, and frontend selects. |
| 2 | House & Apartment: Rent/Sale; Land: Sale ONLY | **PARTIAL** | Enforced in `Property.js:154-166`, `propertyRoutes.js:274-276`, and `AgentDashboard.jsx:400-405`. **Gap:** `bedrooms`/`bathrooms` are not cleared when switching to `land` or enforced to `0` on backend. |
| 3 | Currency: USD | **PASS** | Frontend formats in USD; `FinancialTransaction.currency` immutable `"USD"`. (`Property` lacks an explicit `currency` field — implicit USD only.) |
| 4 | Admin approval required before public visibility | **PASS** | Agent-created/edited properties become `pending`; `GET /api/properties` and `GET /api/properties/:id` strictly require `status: "approved"` and `availability: "available"`. (Admin-created properties auto-approve per `propertyRoutes.js:665` — confirm if desired.) |
| 5 | Role-based permissions & ownership | **PASS** | Enforced consistently on backend middleware and route handlers. Note: Customers only (`role: "user"`) can save favorites or submit inquiries. |
| 6 | Property availability (`available`, `rented`, `sold`) | **PARTIAL** | Properly separated from moderation. **Gap:** Admin dashboard does not display/filter availability; agents can change availability even on pending/rejected listings. |
| 7 | Inquiry lifecycle (`pending` → `contacted` → `closed`) | **PARTIAL** | Enforced in `inquiryRoutes.js:144-169` (`closed` cannot reopen). **Gap:** Backend allows skipping `contacted` (`pending` → `closed`), whereas UI enforces step-by-step. Also `GET /my-inquiries` does not populate agent contact info. |
| 8 | User roles & account status | **PARTIAL** | Active/inactive enforced on login and `protect`. **Gap:** Rejected agent applications cannot be re-reviewed/re-approved; no `GET /api/auth/me` sync on app load. |
| 9 | Image upload limits (max 5, JPG/PNG/WebP, 5 MB) | **PASS** | Enforced in `cloudinary.js:10-20`, `propertyRoutes.js`, `Property.js`, and `AgentDashboard.jsx`. **Gap:** Legacy images without `imagePublicIds` cannot be removed via UI or API. |
| 10 | Somali & English localization | **PARTIAL** | `translations.js` has 100% key parity (162/162), **but** `AdminDashboard.jsx` has hardcoded Somali strings (toast messages, chart labels, page title), `Login.jsx`/`Register.jsx`/`AgentApproval.jsx`/`AgentDashboard.jsx` have hardcoded English snippets, `document.documentElement.lang` never updates from `"en"`, and switching language triggers destructive re-fetches in `Home.jsx`, `PropertyDetails.jsx`, `FinancialDashboard.jsx`, and `AgentDashboard.jsx`. |
| 11 | City scope (Hargeisa) | **INFO** | `Property` model has `district` and `landmark` without a `city` field (implicit Hargeisa). |

---

## 7. Frontend Functionality Audit

- **Public Interface (`Home.jsx`, `PropertyDetails.jsx`, `PropertyCard.jsx`):** Clean Midnight Prestige UI, responsive grids, lazy images, accessible focus states. Bugs confirmed:
  - Switching language resets filters/page on `Home.jsx:137` and wipes inquiry drafts on `PropertyDetails.jsx:88`.
  - `Home.jsx:289` renders "Hantiraad" twice in the Somali hero heading.
  - `Home.jsx:389` displays filtered `totalCount+` as the global platform total.
  - `PropertyDetails.jsx:340` labels the price box with `details.purpose` instead of "Price" and omits `/ month` for rentals.
  - `PropertyDetails.jsx:364-371` omits `bathrooms` count.
  - `PropertyDetails.jsx:183-189` `formatWhatsAppNumber` blindly prefixes `252` onto international phone numbers.
  - `frontend/index.html:7` still has `<title>frontend</title>`.
- **Authentication (`Login.jsx`, `Register.jsx`, `AuthContext.jsx`, `axios.js`):**
  - No 401 response interceptor in `axios.js` and no `/auth/me` session verification on app mount.
  - `Login.jsx:44` allows 6-char password minimum while registration enforces 8.
- **Agent Dashboard (`AgentDashboard.jsx`):** Full CRUD, drag/drop-style upload, image previews with proper `URL.revokeObjectURL`, accessible delete modal. Bugs: Admin using `/agent` sees "waiting for admin approval" message; switching category from house → land leaves `bedrooms`/`bathrooms` populated; switching language triggers re-fetch; legacy images cannot be removed.
- **Admin Dashboard (`AdminDashboard.jsx` & `FinancialDashboard.jsx`):** Comprehensive overview, moderation, agent applications, users, inquiries, and finance. Bugs:
  - `FinancialDashboard.jsx` date range inputs do not filter transactions or CSV export.
  - `FinancialDashboard.jsx` search only filters the current page of 10 transactions.
  - `FinancialDashboard.jsx` `useEffect` triggers loading screen immediately when changing date inputs (before clicking Apply) and on language change.
  - `AdminDashboard.jsx` lacks a property detail preview modal and availability column/filter.
  - Hardcoded Somali-only messages and chart labels in `AdminDashboard.jsx`.
  - Native `window.confirm()` used instead of accessible confirmation modals.
- **Customer Pages (`Favorites.jsx`, `MyInquiries.jsx`, `Profile.jsx`):** Well-built loading/empty/error states and accessible ARIA labels. Note: `MyInquiries.jsx` cannot display agent name/phone because `GET /api/inquiries/my-inquiries` does not populate `agent`.

---

## 8. Performance & Scalability Assessment

| Area | Observation | Impact | Recommendation |
| --- | --- | --- | --- |
| **Unbounded Queries** | `GET /api/auth/users`, `GET /api/properties/agent/my-properties`, `GET /api/properties/admin/all`, `GET /api/inquiries/agent`, `GET /api/inquiries/my-inquiries` return all rows | High at scale | Add `page`/`limit` pagination + server-side filtering/search |
| **Keyword Search** | Unanchored `$regex` with `"i"` across 4 fields (`title`, `description`, `district`, `landmark`) causes full collection scans | Medium | Add MongoDB compound text index or Atlas Search |
| **Missing Indexes** | `Inquiry.property` and `FinancialTransaction.{originalTransaction, type, status}` lack indexes | Medium | Add targeted Mongoose indexes |
| **Recharts Bundle** | `PieChart-*.js` is **446.58 kB** (gzip **125.75 kB**); main `index-*.js` is **353.11 kB** (gzip **115.17 kB**) | Low–Med | Already lazy-loaded away from public pages; acceptable for admin |
| **Cloudinary Delivery** | Raw `secure_url` stored & rendered without Cloudinary `f_auto,q_auto,w_*` transformations | Medium | Generate responsive/optimized Cloudinary URLs (`w_600` cards, `w_1200` details) |
| **Memory Uploads** | `multer.memoryStorage()` buffers up to 25 MB per request before body validation | Medium | Stream or validate text fields/auth first; cap concurrency |
| **Excessive Re-fetches** | Language switch triggers full API reloads on 4 pages | Low–Med | Remove `t` / `tr` / `isEnglish` from data-fetching `useEffect` deps |
| **CSV Export** | `.limit(10000)` loads up to 10,000 populated docs into RAM at once | Medium | Stream CSV with a Mongoose cursor |
| **Logging** | Plain `console.log`/`console.error` with no structured logger or request IDs | Low–Med | Add structured logging (e.g., `pino`) |
| **Health Endpoint Rate Limit** | `/api/health` is mounted *before* `apiLimiter`? **No** — `app.use("/api", apiLimiter)` at `server.js:65` wraps `/api/health` at line 68 | Low | Mount `/api/health` before `apiLimiter` so uptime monitors are not throttled |

---

## 9. Testing & Build Verification Results

### Executed Commands & Verified Outcomes

| Check | Runtime | Result | Details |
| --- | --- | --- | --- |
| `npm test` (backend) | **Node v24.20.0 (WSL)** | **PASS** | **167 / 167 tests passed, 0 failed**, duration `79.1s`. Suites: `admin-user-management` (10), `auth-profile` (27), `favorites` (21), `financial` (19), `inquiry` (22), `property-create` (12), `property-edit` (23), `property-listing` (20), `property-moderation` (13). |
| `npm test` (backend) | Node v18.19.1 (WSL system default) | **FAIL** | All 9 suites failed at import: `TypeError: Cannot read properties of undefined (reading 'get')` in `webidl-conversions/lib/index.js:299`. |
| `npm run lint` (frontend) | Node v24.20.0 (WSL) & Windows Node v24.19.0 | **PASS** | ESLint exited with code `0` (no errors or warnings). |
| `npm run build` (frontend) | **Node v24.20.0 (WSL)** | **PASS** | Vite `v8.4.0` transformed 2,875 modules in `1.40s`. |
| `npm run build` (frontend) | Node v18.19.1 (WSL system default) | **FAIL** | `SyntaxError: The requested module 'node:util' does not provide an export named 'styleText'` in `rolldown`. |
| Git history secret check | WSL Git | **PASS** | Only `backend/.env.example` and `frontend/.env.example` appear in history. |
| Static translation & dep audit | Node v24.19.0 (sandbox) | **DONE** | 162/162 keys, 19 unused keys, 1 unused backend dep (`express-mongo-sanitize`), 5 unreferenced Vite template assets. |

### What Could Not Be Verified (and Why)
1. **Live Production/Atlas Database & Data Integrity:** Intentionally NOT connected per audit rules. Existing records, indexes in production MongoDB, and migration completion status of `backend/scripts/migrate-property-availability.js` could not be inspected.
2. **Live Cloudinary Account & Asset Deletion:** Tests mock Cloudinary streams/deletes. Real Cloudinary folder permissions, CORS, and quota were not tested.
3. **Interactive Browser / E2E Testing & Visual Responsive Inspection:** No Playwright/Cypress tests exist in the repo, and no live backend/MongoDB server was started to avoid connecting to real `.env` credentials or mutating data. UI defects were verified via static code trace.
4. **Online Dependency Vulnerability Scan (`npm audit`):** Not run because sandbox blocks external network access and audit rules forbid package changes; lockfile CVEs were not verified against live npm advisories.
5. **`backend/.env` and `frontend/.env.local` Contents:** Intentionally NOT read to comply with secret-protection rules. Actual production `JWT_SECRET` strength, `CLIENT_URLS`, and `NODE_ENV` values were not inspected.

---

## 10. Top 10 Most Important Fixes

1. **Sanitize CSV export against Formula Injection (`CWE-1236`)** — `backend/routes/financialRoutes.js:806-809` (**HIGH**).
2. **Configure `trust proxy` conditionally for reverse-proxy deployments** — `backend/server.js` (**HIGH**).
3. **Fix Financial Dashboard date range filter disconnect & search scope** — `frontend/src/components/FinancialDashboard.jsx:148-158, 422-428` (**HIGH**).
4. **Add Node.js `"engines"` constraint (`>=22` or `>=20.19`) to both `package.json` files** (**MEDIUM**).
5. **Add Axios 401 interceptor + startup `GET /api/auth/me` session verification** — `frontend/src/api/axios.js` & `AuthContext.jsx` (**MEDIUM**).
6. **Stop language-switching from wiping user state / triggering re-fetches** — `Home.jsx:137`, `PropertyDetails.jsx:88`, `FinancialDashboard.jsx:229`, `AgentDashboard.jsx:255` (**MEDIUM**).
7. **Add rate limiting on `POST /api/inquiries` + cascade/handle orphaned inquiries on property delete** — `inquiryRoutes.js:28`, `propertyRoutes.js:943` (**MEDIUM**).
8. **Add pagination to unbounded admin/agent/customer list endpoints** (`GET /auth/users`, `GET /properties/admin/all`, `GET /properties/agent/my-properties`, `GET /inquiries/*`) (**MEDIUM**).
9. **Fix `PropertyDetails.jsx` missing bathrooms, wrong price label, rental `/month`, international WhatsApp formatting & `Home.jsx` duplicate Somali brand name** (**MEDIUM**).
10. **Clean up hardcoded Somali/English strings (especially `AdminDashboard.jsx`), fix `<title>frontend</title>`, remove untracked `.backup` files, unused `express-mongo-sanitize`, and dead template assets** (**MEDIUM–LOW**).

---

## 11. Deliverable Index

1. [AUDIT_REPORT.md](file:///home/abdikadir_jerry/repos/hantiraad/docs/audit/AUDIT_REPORT.md) — Executive summary & cross-cutting findings (this document).
2. [API_INVENTORY.md](file:///home/abdikadir_jerry/repos/hantiraad/docs/audit/API_INVENTORY.md) — Complete 32-endpoint specification and coverage matrix.
3. [SECURITY_REPORT.md](file:///home/abdikadir_jerry/repos/hantiraad/docs/audit/SECURITY_REPORT.md) — Detailed OWASP security findings with severity, evidence, and remediations.
4. [BUGS_AND_ISSUES.md](file:///home/abdikadir_jerry/repos/hantiraad/docs/audit/BUGS_AND_ISSUES.md) — Prioritized functional, UI, DB, and localization bug registry.
5. [IMPLEMENTATION_ROADMAP.md](file:///home/abdikadir_jerry/repos/hantiraad/docs/audit/IMPLEMENTATION_ROADMAP.md) — Phased remediation roadmap ordered by priority and dependencies.
