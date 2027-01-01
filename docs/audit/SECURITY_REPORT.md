> **Historical document:** This report records an earlier implementation or audit state. It is not a description of the current application scope or active APIs. See [Current release scope](../CURRENT_RELEASE_SCOPE.md) for the present feature boundary.

# HantiRaad — Application Security Audit Report (OWASP)

**Audit Date:** 2026-12-24  
**Scope:** Backend API, Authentication, Authorization, Input/File Handling, Configuration, Frontend Storage & Data Exposure, Git History  
**Secret Handling:** Zero secret values, tokens, passwords, or `.env` contents were read or printed in this report.

> **Phase 1 Remediation Update (2026-12-24):** `SEC-04`, `SEC-09`, `SEC-10`, `SEC-11`, `SEC-12`, `SEC-13`, `SEC-14`, `SEC-15`, `SEC-16` (timing/admin expiry), and `SEC-18` are fixed on branch `feat/phase-1-security-auth`; `SEC-03` cookie migration is evaluated/deferred with interim admin token expiry reduction; `SEC-07`/`SEC-08` remain deferred/documented pending email infrastructure. Full details and verification results: [PHASE_1_IMPLEMENTATION_REPORT.md](PHASE_1_IMPLEMENTATION_REPORT.md).
>
> **Phase 1 Review Polish Update (2026-12-24):** Independent-review findings `P1-F01` (startup session sync race), `P1-F02` (stale Axios unauthorized response), `P1-F03` (legacy inactive reactivation token revival), and `P1-F04` (legacy invalid phone blocking unrelated saves) were corrected with dependency-free frontend regression tests and backend regression tests; see [PHASE_1_POLISH_REPORT.md](PHASE_1_POLISH_REPORT.md).

---

## 1. Findings Summary

| Severity | Count | IDs |
| --- | --- | --- |
| **CRITICAL** | 0 | — |
| **HIGH** | 2 | SEC-01, SEC-02 |
| **MEDIUM** | 7 | SEC-03 – SEC-09 |
| **LOW** | 7 | SEC-10 – SEC-16 |
| **INFO** | 5 | SEC-17 – SEC-21 |

### Remediation Status (as of Phase 1 — 2026-12-24)

| Status | Finding IDs |
| --- | --- |
| **FIXED — Phase 0** | SEC-01, SEC-02, SEC-05, SEC-17 |
| **FIXED — Phase 1** | SEC-04, SEC-09, SEC-10, SEC-11, SEC-12, SEC-13, SEC-14, SEC-15, SEC-16 (timing/deactivation revocation/admin expiry; global `tokenVersion` retained by design), SEC-18 |
| **EVALUATED / DEFERRED — Phase 1** | SEC-03 (cookie migration deferred with interim admin expiry); SEC-07 (needs email infrastructure) |
| **ACCEPTED TRADE-OFF / DOCUMENTED** | SEC-08 (registration `409` kept for API compatibility; rate-limited) |
| **UNRESOLVED / FUTURE PHASES** | SEC-06 (Phase 3 pagination); SEC-07 (email recovery/verification); SEC-19, SEC-20, SEC-21 (hardening/legacy info items) |

---

## 2. HIGH Severity Findings

### SEC-01 — CSV Formula Injection (CWE-1236) in Financial Export
- **Severity:** HIGH
- **OWASP Category:** A03:2021 – Injection
- **Location:** `backend/routes/financialRoutes.js:806-845`
- **Evidence:**
  ```js
  const escapeCsv = (value) => {
    const safeValue = String(value ?? "").replace(/"/g, '""');
    return `"${safeValue}"`;
  };
  ```
- **Explanation:** User-controlled strings (`payer.name`, `payee.name`, `reference`, `description`) are exported into a UTF-8 CSV opened by administrators in Excel/LibreOffice/Google Sheets without neutralizing leading formula trigger characters (`=`, `+`, `-`, `@`, `\t`, `\r`). Note that a normal customer or agent can register with a malicious `name` (e.g., `=cmd|'/C calc'!A0` or `=HYPERLINK(...)`), which is then populated directly into the admin's exported CSV.
- **Impact:** Arbitrary spreadsheet formula execution / phishing link injection / potential data exfiltration or OS command prompt on the administrator's workstation when opening the exported CSV.
- **Remediation:** Prefix any cell string starting with `/^[=+\-@\t\r]/` with a single quote (`'`) before quoting:
  ```js
  const escapeCsv = (value) => {
    let text = String(value ?? "");
    if (/^[=+\-@\t\r]/.test(text)) {
      text = `'${text}`;
    }
    return `"${text.replace(/"/g, '""')}"`;
  };
  ```
  Also add an automated test in `backend/tests/financial.test.js` covering `/api/financial/export`.

---

### SEC-02 — Missing `trust proxy` Configuration Breaks Rate Limiting Behind Proxies
- **Severity:** HIGH
- **OWASP Category:** A05:2021 – Security Misconfiguration / A07:2021 – Identification and Authentication Failures
- **Location:** `backend/server.js:23-65`, `backend/routes/authRoutes.js:13-32`
- **Evidence:** `app.set("trust proxy", ...)` is not configured anywhere in `backend/server.js`.
- **Explanation:** When deployed behind any standard PaaS or reverse proxy (Render, Railway, Fly.io, Heroku, Nginx, Cloudflare), Express sees `req.ip` as the proxy's internal IP for **all** clients. `express-rate-limit` (`apiLimiter`: 150/15m, `loginLimiter`: 10/15m, `registerLimiter`: 5/hr) will treat every user worldwide as a single client.
- **Impact:**
  1. **Denial of Service:** 5 registrations in 1 hour or 10 failed logins in 15 minutes from *anyone* locks out *every legitimate user* globally.
  2. **Rate-limit bypass/confusion** depending on proxy setup.
- **Remediation:** Configure `app.set("trust proxy", Number(process.env.TRUST_PROXY) || 1)` (only when deployed behind a known reverse proxy; make it env-driven, e.g., `TRUST_PROXY=1` in production and `false`/`0` locally).

---

## 3. MEDIUM Severity Findings

### SEC-03 — JWT Stored in `localStorage` (XSS Token Theft Exposure) *(EVALUATED — COOKIE MIGRATION DEFERRED, Phase 1)*
- **Severity:** MEDIUM
- **Status:** **EVALUATED / DEFERRED (2026-12-24, Phase 1)** — Full `HttpOnly` cookie + CSRF + refresh-rotation migration was intentionally not done partially. Interim mitigation: admin JWT expiry reduced from `7d` to `1d`; tokenVersion revocation and frontend session sync/401 handling added. Remaining limitation documented in Phase 1 report.
- **OWASP Category:** A02:2021 – Cryptographic Failures / A07:2021 – Auth Failures
- **Location:** `frontend/src/context/AuthContext.jsx:6, 18, 29, 36`, `frontend/src/api/axios.js:10`
- **Explanation:** The 7-day Bearer JWT is persisted in `localStorage.getItem("user")`, which is readable by any JavaScript running on the origin. React escapes rendered strings by default (and no `dangerouslySetInnerHTML`/`innerHTML` was found), mitigating immediate XSS, but any future XSS or compromised third-party dependency can immediately exfiltrate long-lived admin/agent JWTs.
- **Remediation:** Move JWTs to `HttpOnly; Secure; SameSite=Lax` cookies (paired with CSRF protection) and shorten access token lifetime (e.g., 15–60 min access token + rotating refresh token). At minimum, reduce JWT expiry from `7d` to `1d` for admin accounts.

---

### SEC-04 — Missing Rate Limiting on Inquiry Creation & Password Change *(FIXED — Phase 1)*
- **Severity:** MEDIUM
- **Status:** **FIXED (2026-12-24, Phase 1)** — Added per-customer `POST /api/inquiries` limiter (10/15 min) after auth and per-user failed password-change limiter (5 failed/15 min, `skipSuccessfulRequests`). Covered by `backend/tests/phase1-security.test.js`.
- **OWASP Category:** A04:2021 – Insecure Design / A07:2021 – Auth Failures
- **Location:** `backend/routes/inquiryRoutes.js:28`, `backend/routes/authRoutes.js:246`
- **Explanation:**
  - `POST /api/inquiries` has no endpoint-specific rate limiter or duplicate-inquiry guard. A single authenticated customer can send up to 150 inquiries per 15 minutes (600/hour), flooding agents' dashboards.
  - `PATCH /api/auth/me/password` has no dedicated failed-attempt limiter against brute-forcing `currentPassword`.
- **Remediation:** Add dedicated `express-rate-limit` limiters (e.g., `POST /api/inquiries`: 10/15 min per user; `PATCH /api/auth/me/password`: 5 failed attempts/15 min per user).

---

### SEC-05 — Multer Buffers Up to 25 MB in RAM Before Request Validation (Memory DoS)
- **Severity:** MEDIUM
- **OWASP Category:** A04:2021 – Insecure Design
- **Location:** `backend/config/cloudinary.js:12-20`, `backend/routes/propertyRoutes.js:583-587, 695-699`
- **Explanation:** `upload.array("images", 5)` uses `multer.memoryStorage()` (up to 5 × 5 MB = 25 MB per request) and executes before ownership checks on `PUT /:id`! An unauthorized agent (non-owner) can upload 25 MB of image buffers to another agent's property ID, forcing the server to buffer them in RAM before returning `403` at line 717!
- **Impact:** Memory pressure / OOM crash under concurrent malicious upload requests.
- **Remediation:** On `PUT /:id`, verify `ObjectId`, load property, and verify ownership **before** running `upload.array(...)`. Consider capping concurrency or using temporary disk storage / direct signed Cloudinary uploads.

---

### SEC-06 — Unbounded List Endpoints Allow Resource Exhaustion
- **Severity:** MEDIUM
- **OWASP Category:** API4:2023 – Unrestricted Resource Consumption
- **Location:**
  - `backend/routes/authRoutes.js:321` (`GET /api/auth/users`)
  - `backend/routes/propertyRoutes.js:562` (`GET /api/properties/agent/my-properties`)
  - `backend/routes/propertyRoutes.js:1083` (`GET /api/properties/admin/all`)
  - `backend/routes/inquiryRoutes.js:101` (`GET /api/inquiries/agent`)
  - `backend/routes/inquiryRoutes.js:119` (`GET /api/inquiries/my-inquiries`)
- **Explanation:** None of these endpoints implement `page`/`limit` pagination. As records grow, a single request fetches and serializes the entire collection.
- **Remediation:** Enforce paginated responses (default `limit: 20`, max `limit: 100`) on all list endpoints.

---

### SEC-07 — Missing Account Lifecycle Security Features (No Password Reset or Email Verification) *(DEFERRED — Phase 1)*
- **Severity:** MEDIUM
- **Status:** **DEFERRED / DOCUMENTED (2026-12-24, Phase 1)** — No email provider/SMTP infrastructure exists; deliberately did not invent incomplete reset/verification flows. `User.isVerified` remains unused until email delivery is configured.
- **OWASP Category:** A07:2021 – Identification and Authentication Failures
- **Location:** `backend/routes/authRoutes.js`, `backend/models/User.js:46-49`
- **Explanation:**
  - No forgot-password / password-reset flow exists. Users who forget their password cannot recover their account securely.
  - `User.isVerified` exists in the schema (`User.js:46`) but is never set or checked anywhere. Anyone can register with another person's email address (if unregistered).
- **Remediation:** Implement signed, single-use, short-lived password reset tokens delivered via email (stored hashed in DB) and email verification, or remove unused `isVerified` until implemented.

---

### SEC-08 — Account Enumeration on Registration *(ACCEPTED TRADE-OFF / DOCUMENTED — Phase 1)*
- **Severity:** MEDIUM
- **Status:** **ACCEPTED TRADE-OFF / DOCUMENTED (2026-12-24, Phase 1)** — Kept `409` for API compatibility and existing UX/tests; registration limiter (5/hour per client IP) narrows abuse. Generic response + out-of-band notification deferred until email verification exists.
- **OWASP Category:** A07:2021 – Identification and Authentication Failures
- **Location:** `backend/routes/authRoutes.js:113-118, 138-142`
- **Explanation:** `POST /api/auth/register` returns HTTP `409` with `"An account with this email already exists."`, allowing attackers to enumerate registered emails (especially combined with no CAPTCHA/email verification).
- **Remediation:** If email verification is introduced, return a generic `202` message and notify the existing email owner out-of-band. Without email verification, pair registration with stricter rate limiting / CAPTCHA and note the trade-off.

---

### SEC-09 — No Frontend Session Verification or 401 Interceptor *(FIXED — Phase 1)*
- **Severity:** MEDIUM
- **Status:** **FIXED (2026-12-24, Phase 1; hardened in review polish `P1-F01`/`P1-F02`)** — Axios response interceptor clears auth on `401` (excluding login/register flow) and deactivated-account `403`, ignores network/`5xx` failures; it only clears when the failed request's associated token matches the current stored token, so stale responses cannot clear a newer session. `AuthContext` syncs via `GET /api/auth/me` on startup with loading/unauthenticated/authenticated states and a session-generation/token guard so stale startup responses cannot overwrite a newer login/logout; `/login`/`/register` wait via `AuthFormRoute` while stored-session verification is pending; route guards render loading screen during sync.
- **OWASP Category:** A07:2021 – Identification and Authentication Failures
- **Location:** `frontend/src/api/axios.js:7-23`, `frontend/src/context/AuthContext.jsx:15-49`
- **Explanation:**
  - `AuthContext` loads `user` from `localStorage` and never calls `GET /api/auth/me` on app mount. If an admin deactivates an account, rejects/approves an agent, or changes roles, the browser keeps stale role/status UI until manual logout.
  - `axios.js` has no response interceptor for `401` responses to automatically clear expired/revoked sessions and redirect to `/login`.
- **Remediation:** Add an Axios response interceptor handling `401` (clearing stored auth state and redirecting to `/login`, excluding `/auth/login` failures) and validate the stored token via `GET /api/auth/me` on app startup.

---

## 4. LOW Severity Findings

### SEC-10 — Weak Phone Validation in Auth Routes (Allows Arbitrary Letters) *(FIXED — Phase 1)*
- **Status:** **FIXED (2026-12-24, Phase 1; legacy-save compatibility in review polish `P1-F04`)** — Extracted strict shared `isValidPhone` in `backend/utils/validators.js`; reused in auth routes, inquiry routes, `User` schema, and frontend validation. `User.phone` schema validation applies strictly to all new documents and explicitly modified phones, while existing documents with unmodified legacy phone values can still be saved by unrelated profile/password/admin operations. Existing legacy invalid phone values require a read-only audit and reviewed pre-production migration (procedure in `PHASE_1_POLISH_REPORT.md` Section 6); no production data was changed in this phase.
- **Location:** `backend/routes/authRoutes.js:63-69` (now `backend/utils/validators.js`, `backend/routes/authRoutes.js`, `backend/models/User.js`)
- **Evidence:** `phone.replace(/\D/g, "").length >= 7 && phone.trim().length <= 20` accepts `"abc1234567xyz!"`.
- **Comparison:** `inquiryRoutes.js:14-25` properly validates `/^[+0-9()\s-]+$/` and `digits.length <= 15`.
- **Remediation:** Extract a shared `isValidPhone` helper using strict format validation and reuse it everywhere.

### SEC-11 — Password Length Limit (128) vs bcrypt Silent Truncation (72 Bytes) *(FIXED — Phase 1)*
- **Status:** **FIXED (2026-12-24, Phase 1)** — Added strict UTF-8 72-byte check (`isWithinBcryptByteLimit`) on registration and password change (plus frontend validation); legacy password hashes unaffected.
- **Location:** `backend/routes/authRoutes.js:103, 121, 257, 289` (now `backend/utils/validators.js`, `backend/routes/authRoutes.js`)
- **Explanation:** `bcryptjs` ignores input bytes past byte 72. Passwords of 73–128 characters appear accepted in full, though characters past byte 72 do not add entropy.
- **Remediation:** Cap password length at 72 bytes (UTF-8) or pre-hash with SHA-256 (base64) before bcrypt, or document/note this clearly.

### SEC-12 — `parseInt` Lenient Parsing & `sanitizeFilter: false` in Financial Routes *(FIXED — Phase 1)*
- **Status:** **FIXED (2026-12-24, Phase 1)** — Replaced lenient parsing with shared `parseStrictInt` (and strict ISO date parsing); removed all `sanitizeFilter: false` overrides while keeping `mongoose.trusted` only for explicit date-range operators; verified with stricter pagination/date tests.
- **Location:** `backend/routes/financialRoutes.js:280-281, 298, 311, 795`
- **Explanation:** `Number.parseInt("1abc", 10)` evaluates to `1` instead of rejecting invalid pagination. `sanitizeFilter: false` is used on `find`/`countDocuments` because `mongoose.trusted(filter.paymentDate)` is nested inside a spread object; while current query builders strictly whitelist `type`, `status`, and parsed `Date` objects (not currently exploitable), disabling `sanitizeFilter` removes a defense-in-depth guardrail for future edits.
- **Remediation:** Use strict integer parsing (`/^\d+$/`) and keep `sanitizeFilter: true` by passing `mongoose.trusted` cleanly or verifying Mongoose 9 operator trust behavior without disabling the option.

### SEC-13 — CORS Origin Rejection Logged as Server Error Stack Trace *(FIXED — Phase 1)*
- **Status:** **FIXED (2026-12-24, Phase 1)** — CORS rejection sets `status = 403`; central handler now logs only unexpected `5xx` errors. Regression test asserts disallowed origin returns `403` with no `console.error`.
- **Location:** `backend/server.js:35-44, 95-96, 134-138`
- **Explanation:** Disallowed origins trigger `new Error("Origin not allowed by CORS.")`, hitting `console.error("SERVER ERROR:", error)` with full stack traces (log noise/flooding risk).
- **Remediation:** Pass `callback(null, false)` or attach `error.status = 403` and skip stack-trace logging for expected 4xx errors.

### SEC-14 — Raw Internal `cleanupFailures` Returned in API Response *(FIXED — Phase 1)*
- **Status:** **FIXED (2026-12-24, Phase 1)** — Removed `cleanupFailures` from `PUT /api/properties/:id` response body while retaining `cloudinaryCleanup` status and `cleanupJobId`; edit test asserts omission.
- **Location:** `backend/routes/propertyRoutes.js:915`
- **Explanation:** `PUT /api/properties/:id` includes `cleanupFailures` (containing raw Cloudinary failure strings and internal `publicId`s) in the HTTP response body.
- **Remediation:** Log detailed failures server-side and return only a boolean/status string (e.g., `"queued"` / `"pending_retry"`).

### SEC-15 — No URL Format / Scheme Validation on `Property.images` *(FIXED — Phase 1)*
- **Status:** **FIXED (2026-12-24, Phase 1)** — `Property.images` schema now validates every URL with shared `isValidImageUrl` (absolute `https://` only). Also centralized strict `isValidObjectId` across routes. Existing non-HTTPS legacy data (if any) will need migration before edit/save.
- **Location:** `backend/models/Property.js:88-99`
- **Explanation:** Schema only enforces `trim: true` and `length <= 5`, without validating `https://` scheme or Cloudinary host prefix.
- **Remediation:** Add a URL validator requiring `https://` (or trusted domain whitelist) on `Property.images`.

### SEC-16 — Single Global `tokenVersion` Revocation & Minor Login Timing Difference *(FIXED — Phase 1; global revocation retained by design)*
- **Status:** **FIXED (2026-12-24, Phase 1; legacy reactivation edge fixed in review polish `P1-F03`)** — Login always runs a dummy bcrypt comparison for unknown emails; every actual account status transition (deactivation and reactivation, including legacy inactive accounts with `tokenVersion: 0`) increments `tokenVersion`, permanently revoking old sessions; idempotent activation of an already-active account does not revoke sessions; admin JWT expiry reduced to `1d`. Global `tokenVersion` (all-device logout on logout/password change) intentionally retained as secure/coarse trade-off; per-session IDs remain future work.
- **Location:** `backend/routes/authRoutes.js:161-167, 306-312`
- **Explanation:** Logging out on one device logs out all other active devices/tabs for that user (secure but occasionally surprising UX). Also `POST /login` skips `bcrypt.compare` when an email is not found, creating a measurable timing difference vs wrong-password attempts.
- **Remediation:** Run a dummy `bcrypt.compare` when `!user` for constant-time behavior. Keep `tokenVersion` for password changes/global sign-out, or add session IDs if multi-device logout granularity is needed.

---

## 5. Informational Observations

- **SEC-17 — Unused `express-mongo-sanitize` Dependency:** Listed in `backend/package.json:25` (`^2.2.0`), never imported. Likely omitted because Express 5 makes `req.query` read-only. Remove unused package (or document reliance on Mongoose 9 `sanitizeFilter: true`).
- **SEC-18 — Unverified `payer` / `payee` ObjectIds in Financial Transactions:** *(FIXED — Phase 1, 2026-12-24)* `POST /api/financial/transactions` now verifies both `payer` and `payee` exist in `User` and returns `404` when missing; covered by `backend/tests/phase1-security.test.js`.
- **SEC-19 — External Fallback Image URLs:** `unsplash.com` and `placehold.co` URLs are hardcoded in frontend components (`PropertyCard.jsx:10`, `PropertyDetails.jsx:18`, `Home.jsx:272`, `AdminDashboard.jsx:903,910`, `AgentDashboard.jsx:48`, `MyInquiries.jsx:22`). Bundling local fallback assets removes external runtime dependencies and improves CSP readiness.
- **SEC-20 — Missing CSP Tightening for Production API/Frontend:** `helmet()` runs defaults on the Express API (`server.js:31`), which is appropriate for JSON APIs. Ensure the static frontend host (Vercel/Netlify/Nginx) also serves `Content-Security-Policy`, `X-Content-Type-Options`, `Referrer-Policy`, and `Strict-Transport-Security`.
- **SEC-21 — Legacy `agentApprovalStatus: null` Compatibility:** `backend/middleware/authMiddleware.js:85-89` intentionally allows existing `agent` accounts with `null`/`undefined` `agentApprovalStatus` to bypass approval gating. Confirm all production agent records have explicit approval statuses and eventually remove this legacy bypass.

---

## 6. Verified OWASP Top 10 Coverage Matrix

| OWASP Category | Status | Notes |
| --- | --- | --- |
| A01:2021 Broken Access Control | **Strong** | Role + ownership + agent approval enforced server-side; Phase 0 fixed Multer ordering (SEC-05) and Phase 1 added cross-agent availability coverage and `payer`/`payee` validation; remaining documented legacy bypass: SEC-21. |
| A02:2021 Cryptographic Failures | **Good** | `bcryptjs` cost 12, HS256 JWT, secret ≥32 chars enforced, 72-byte password limit; admin token expiry reduced to `1d`. SEC-03 (`localStorage`) migration deferred with limitations documented. |
| A03:2021 Injection | **Strong** | Mongoose `sanitizeFilter: true` without overrides, escaped `$regex`, CSV formula injection fixed (SEC-01) and regression-tested. |
| A04:2021 Insecure Design | **Good** | Refund locking & moderation retained; Phase 1 added inquiry/password-change limiters (SEC-04); Phase 0 moved ownership check before Multer (SEC-05). |
| A05:2021 Security Misconfiguration | **Strong** | Helmet, CORS, 10kb JSON limit, validated `trust proxy` (SEC-02); Phase 1 fixed CORS log noise (SEC-13) and removed raw cleanup failure leak (SEC-14). |
| A06:2021 Vulnerable Components | **Unverified** | Online `npm audit` could not run (no sandbox network). Dependencies are recent major versions (Express 5, Mongoose 9, Vite 8, React 19); unchanged in Phase 1. |
| A07:2021 Auth Failures | **Good** | Strong password hashing, strict phone/password validation, constant-time login compare, session sync + stale-response/token guards fixed (SEC-09/10/11/16, P1-F01/F02/F03); legacy phone data audit remains a pre-production migration item (P1-F04); SEC-07 (email recovery/verification) and documented SEC-08 enumeration trade-off remain deferred. |
| A08:2021 Software & Data Integrity | **Good** | Lockfiles present, magic-byte file verification, immutable `currency`/`recordedBy`. |
| A09:2021 Logging & Monitoring | **Weak–Fair** | Plain `console.log`/`console.error`, no audit trail for admin moderation/user status actions, no structured logger. |
| A10:2021 SSRF | **N/A / Low** | Backend does not fetch user-supplied URLs. |
