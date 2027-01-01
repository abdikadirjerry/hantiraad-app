> **Historical document:** This report records an earlier implementation or audit state. It is not a description of the current application scope or active APIs. See [Current release scope](../CURRENT_RELEASE_SCOPE.md) for the present feature boundary.

# HantiRaad — Strict Independent Review of Phase 0 Changes

**Review Date:** 2026-12-24  
**Branch Reviewed:** `fix/phase-0-critical-fixes` (uncommitted working tree vs `7b23ed3`)  
**Mode:** Review-Only (zero files modified outside this report; nothing committed)  
**Overall Verdict:** **CONDITIONAL PASS — Safe to commit after addressing 2 small WARNING fixes (recommended before deploying to production), or commit as-is with follow-up polish.** *(No `FAIL` / blocking regressions introduced.)*

---

## 1. Review Summary Matrix

| # | Area | Verdict | Key Finding |
| --- | --- | --- | --- |
| 1 | CSV Formula Injection (`SEC-01`) | **WARNING** | Standard vectors (`=`, `+`, `-`, `@`, `\t`, `\r`, spaces + trigger) are neutralized, **but** regex misses `\n`, `\v`, `\f`, and `\u00a0` (NBSP) prefixes. |
| 2 | `parseTrustProxy` (`SEC-02`) | **WARNING** | Safe default (`false`) and rejects permissive `true`, **but** regex accepts invalid IPs/CIDRs (`999.999.999.999/99`, `cafe`, `:::::`, `127.0.0.1/33`, `1, 2`) and rejects valid `::ffff:127.0.0.1` and uppercase `LOOPBACK`. |
| 3 | `/api/health` Placement & Limiter | **PASS** | Mounted before `apiLimiter`; checks in-memory `readyState` (no DB query). Minor note: unthrottled endpoint should be covered by reverse-proxy limits in production. |
| 4 | Financial Dashboard Date Filters (`BUG-01`) | **WARNING** | Summary, Transactions, and CSV Export now share `appliedDates` consistently, **but** `setAppliedDates(nextDates)` runs before API validation succeeds, so an invalid date range (`from > to`) can persist into `appliedDates`. Pre-existing: `type`/`status` selects still affect `exportCsv()` before clicking **Filter**. |
| 5 | Node.js `engines`, `.npmrc`, `.nvmrc` (`BUG-02`) | **PASS** | Accurately matches installed dependencies (`mongoose@9`, `mongodb-memory-server@12`, `vite@8`, `rolldown@1`, `eslint@10`). Minor note: backend allows Node `23.x` while frontend rejects `23.x`. |
| 6 | Ownership Before Multer (`SEC-05`) | **PASS** | `authorizePropertyModification` runs before `upload.array("images", MAX_IMAGES)` on `PUT /api/properties/:id`. Minor test gap (owner + invalid MIME, non-owner + oversized file). |
| 7 | Deleted Template Files (`INFO-02`) | **PASS** | All 5 deleted files confirmed genuinely unreferenced; `favicon.svg` retained. |
| 8 | `express-mongo-sanitize` Removal (`SEC-17`) | **PASS** | Confirmed unused (never imported); `mongoose.set("sanitizeFilter", true)` remains active in `backend/config/db.js:8`. Pre-existing `sanitizeFilter: false` in `financialRoutes.js` remains tracked as `SEC-12`. |
| 9 | User `.backup` Files (`INFO-01`) | **PASS** | Both untracked `.backup` files remain intact with original Dec 22 timestamps and byte sizes. |
| 10 | New Test Quality & Edge Cases | **WARNING** | `server-security.test.js` deletes `process.env.TRUST_PROXY` *before* `require("../server")` loads `dotenv`, so a local `.env` with `TRUST_PROXY` breaks that test. Missing edge-case assertions noted below. |
| 11 | `README.md` & `backend/.env.example` | **WARNING** | Accurate for `TRUST_PROXY=0`/`1`/`loopback` and Node versions, **but** omits `engine-strict=true` install behavior, multi-hop/CIDR examples, and that `TRUST_PROXY=true` throws on startup. |

---

## 2. Detailed Findings (with Verified Evidence)

### 2.1 CSV Formula Injection (`backend/routes/financialRoutes.js:806-815`) — **WARNING**
- **Current code:**
  ```js
  if (/^(?:[\t\r]|[ ]*[=+\-@])/.test(safeValue)) {
    safeValue = `'${safeValue}`;
  }
  ```
- **What passes:** `=1+1`, `+1+1`, `-1+1`, `@SUM(A1)`, `\t=1+1`, `\r=1+1`, `"   =1+1"`, embedded quotes (`""`), and benign inner hyphens (`"Normal rent payment - January"`).
- **Verified gaps** (executed via read-only test script):
  - `"\n=1+1"` → **NOT MATCHED**
  - `"\v=1+1"` (`\u000b`) → **NOT MATCHED**
  - `"\f=1+1"` → **NOT MATCHED**
  - `"\u00a0=1+1"` (non-breaking space) → **NOT MATCHED**
- **Risk:** Low in practice for Mongoose-saved fields (`reference`, `description`, `User.name` all have `trim: true`), which strips leading ASCII whitespace/control chars on save — **but** raw/imported MongoDB documents or legacy records bypass Mongoose `trim: true`.
- **Recommended fix:** Broaden regex to `/^(?:[\t\r\n]|[\s\u0000-\u001f]*[=+\-@])/` (handles leading LF, VT, FF, NBSP, spaces, and control characters).

---

### 2.2 `parseTrustProxy` Validation (`backend/server.js:29-85`) — **WARNING**
- **What passes:** Safe default `false`; rejects `TRUST_PROXY=true`; bounds hop counts `1–10`; accepts `"loopback"`, `"127.0.0.1"`, `"::1"`, `"10.0.0.0/8"`.
- **Verified defects** (executed directly against `backend/server.js`):
  - `"999.999.999.999/99"` → **ACCEPTED** (no octet `0–255` or CIDR `0–32` check)
  - `"127.0.0.1/33"` → **ACCEPTED** (invalid IPv4 CIDR prefix length)
  - `"cafe"` → **ACCEPTED** (IPv6 regex `/^[0-9a-fA-F:]+(?:\/\d{1,3})?$/` requires zero colons, so bare hex words pass!)
  - `":::::"` → **ACCEPTED** (invalid IPv6 syntax)
  - `"1, 2"` → **ACCEPTED as `["1", "2"]`** (each single hex digit matched the IPv6 regex!)
  - `"::ffff:127.0.0.1"` → **REJECTED** (valid IPv4-mapped IPv6 address fails regex)
  - `"LOOPBACK"` → **REJECTED** (keyword lookup is case-sensitive, whereas `"FALSE"`/`"TRUE"` are case-insensitive)
- **Additional minor issue (`backend/server.js:84-85`):** `parseTrustProxy(process.env.TRUST_PROXY)` runs at module import time, so an invalid env value throws an uncaught stack trace instead of passing through `startServer()`'s clean `SERVER STARTUP FAILED` handler (fail-fast still works, just noisier output).
- **Recommended fix:** Replace regexes with Node's built-in `net.isIP(address)` + strict CIDR mask bounds (`0–32` for IPv4, `0–128` for IPv6) + lowercase keyword comparison (`token.toLowerCase()`).

---

### 2.3 `/api/health` Placement & Rate Limiter (`backend/server.js:116-138`) — **PASS**
- Mounted **before** `app.use("/api", apiLimiter)`.
- Uses only `mongoose.connection.readyState === 1` (O(1) in-memory check, zero database queries).
- Confirmed by test: returns `503` without `ratelimit` / `ratelimit-policy` headers when DB is disconnected.
- **Minor observation:** In production, rely on your reverse proxy/WAF to prevent extreme flooding of `/api/health`, or attach a generous dedicated limiter (e.g., 60/min) if exposed directly. Also `GET /api/health` DB-connected `200` path is not directly unit-tested yet.

---

### 2.4 Financial Dashboard Date Filters (`frontend/src/components/FinancialDashboard.jsx:100-245, 436-520, 700-745`) — **WARNING**
- **What passes:**
  - `dateInputs` (`from`, `to`) are cleanly decoupled from `appliedDates`.
  - `loadSummary`, `loadTransactions`, `loadDashboard`, and `exportCsv` all use `appliedDates` (`from`, `to`).
  - Mount `useEffect` uses `trRef` and `[]` deps — no longer triggers full loading spinners on date edits or language switching.
  - **Reset** button triggers a single clean fetch (fixes the previous double-fetch).
  - Pagination buttons call `loadTransactions(page)` which preserves `appliedDates` via closure.
- **Confirmed edge cases:**
  1. **Optimistic `appliedDates` mutation (`FinancialDashboard.jsx:489-491`):** `setAppliedDates(nextDates)` executes **before** `await loadDashboard(1, nextDates, filters)` succeeds. If the user enters `from > to` and clicks **Apply**, the server returns `400`, yet `appliedDates` has already been updated to the invalid range (so subsequent **Refresh** / **Export CSV** re-send the invalid range until corrected or reset).
  2. **Pre-existing unapplied `type`/`status` filter behavior (`FinancialDashboard.jsx:439-443`):** Changing the `type` or `status` dropdown immediately affects `exportCsv()` before clicking the **Filter** button (pre-existing, not introduced by Phase 0; worth fixing alongside `BUG-09` in Phase 2/3).
  3. **No frontend automated tests** exist yet to verify component behavior interactively.

---

### 2.5 Node.js `engines`, `.npmrc`, and `.nvmrc` — **PASS**
- `backend/package.json:6-8`: `"engines": { "node": ">=20.19.0" }` (matches `mongoose@9.13.1` & `mongodb-memory-server@12.1.0`).
- `frontend/package.json:6-8`: `"engines": { "node": "^20.19.0 || ^22.13.0 || >=24.0.0" }` (matches `eslint@10.16.0`, `vite@8.4.0`, `rolldown@1.3.4`).
- `backend/.npmrc` and `frontend/.npmrc`: `engine-strict=true`.
- `.nvmrc`: `24`.
- **Minor inconsistency:** `backend` allows Node `23.x` (`>=20.19.0`), while `frontend` rejects Node `23.x`. Aligning both to `^20.19.0 || ^22.13.0 || >=24.0.0` (LTS + current) avoids surprises for contributors using Node 23.
- Note: `engine-strict=true` enforces version checks on `npm install` (it does not block `node server.js` directly if someone bypasses `npm install` with an old runtime).

---

### 2.6 Authorization Before Multer (`backend/routes/propertyRoutes.js:695-735`) — **PASS**
- `PUT /api/properties/:id` middleware order is now:
  `protect` → `authorize("agent", "admin")` → `authorizePropertyModification` → `upload.array("images", MAX_IMAGES)` → route handler.
- Correctly returns `400` (invalid ObjectId), `404` (missing property), and `403` (non-owner agent) **before** Multer allocates memory buffers.
- Properly passes `req.propertyToEdit` and preserves admin edit override (`!isOwner && req.user.role !== "admin"`).
- **Minor test gap:** Add assertions that (a) an authorized owner uploading an invalid MIME file still receives Multer's `400 "Only JPEG, PNG and WebP images are allowed."` and (b) a non-owner uploading an oversized (`>5 MB`) file receives `403` rather than `400 LIMIT_FILE_SIZE`.
- Note: `POST /api/properties` already runs `protect` and `authorize("agent", "admin")` before Multer; it has no existing resource to check ownership against.

---

### 2.7 Deleted Files & Backup Verification — **PASS**
- **Deleted files (5):** `frontend/src/App.css`, `frontend/src/assets/hero.png`, `frontend/src/assets/react.svg`, `frontend/src/assets/vite.svg`, `frontend/public/icons.svg` — all confirmed zero references across the repository (`favicon.svg` retained).
- **Backup files preserved untouched:**
  - `backend/routes/propertyRoutes.js.backup` — `31,058 bytes`, `Dec 22 18:43` (identical to pre-Phase-0).
  - `frontend/src/pages/AgentDashboard.jsx.backup` — `43,042 bytes`, `Dec 22 02:10` (identical to pre-Phase-0).

---

### 2.8 `express-mongo-sanitize` Removal — **PASS**
- Removed cleanly from `backend/package.json` and `backend/package-lock.json` (13 lines removed, lockfile consistent).
- Zero imports existed anywhere in the codebase; `mongoose.set("sanitizeFilter", true)` in `backend/config/db.js:8` remains intact.
- Pre-existing `.setOptions({ sanitizeFilter: false })` calls in `backend/routes/financialRoutes.js` remain documented under `SEC-12` for Phase 1.

---

### 2.9 New Tests & Missing Edge Cases — **WARNING**
1. **`backend/tests/server-security.test.js:7-9` (Env Isolation Bug):**
   - Deletes `process.env.TRUST_PROXY` *before* `require("../server")`, which calls `require("dotenv").config()`. If `TRUST_PROXY` is set to a non-default value in a developer's local `backend/.env` (notice `◇ injected env (7) from .env` appeared during our review run!), `test("Express app defaults trust proxy to false")` will **fail** due to developer `.env` leakage.
   - Missing tests for invalid IPv4 octets (`999.999.999.999/99`), invalid CIDR (`127.0.0.1/33`), bare hex strings (`cafe`, `:::::`), `1, 2`, uppercase `LOOPBACK`, IPv4-mapped IPv6 (`::ffff:127.0.0.1`), and DB-connected `200` on `GET /api/health`.
2. **`backend/tests/financial.test.js:389-457`:**
   - Great coverage of `=`, `+`, `-`, `@`, `\t`, `\r`, leading spaces + `@`, embedded quotes, benign inner hyphen, date filtering, and auth/RBAC.
   - Missing: `\n=1+1`, `\v=1+1`, `\f=1+1`, `\u00a0=1+1`, and empty CSV export (headers only).
3. **`backend/tests/property-edit.test.js:224-260`:**
   - Great coverage of non-owner `403`, missing `404`, and invalid ID `400` before Multer.
   - Missing: owner + invalid MIME (`400` from Multer) and non-owner + oversized `>5 MB` file (`403`, not `LIMIT_FILE_SIZE`).
4. **Frontend:** No automated tests yet for `FinancialDashboard.jsx` date-filter consistency or `LanguageContext.jsx` `document.documentElement.lang` sync.

---

### 2.10 Documentation Check (`README.md`, `backend/.env.example`) — **WARNING**
- **Accurate:** `backend/.env.example` clearly documents `TRUST_PROXY=0`, `1` for single proxy, `loopback`, and never `"true"`. `README.md` accurately lists supported Node versions and `TRUST_PROXY=0`.
- **Minor omissions:**
  - `README.md` does not note that `engine-strict=true` causes `npm install` to **fail** on unsupported Node versions.
  - `README.md` does not mention multi-hop proxy counts (e.g., Cloudflare + reverse proxy = `2`) or that `TRUST_PROXY=true` throws an error on startup.

---

### 2.11 Extra Scope / Unnecessary Changes Check — **PASS**
- `git diff --stat 7b23ed3`: 18 tracked files touched (+361 / -308, mostly deleted Vite boilerplate CSS + new tests). Every change directly maps to one of the 6 approved Phase 0 tasks. Zero Phase 1+ refactors slipped in.
- Branch `fix/phase-0-critical-fixes` remains uncommitted on top of `7b23ed3`.

---

## 3. Verdict: Is Phase 0 Safe to Commit?

**YES — Conditional Pass (no `FAIL` items, no regressions).**

However, **before deploying to production** (and optionally as a tiny cleanup commit right after or before committing Phase 0), address these **2 small, high-value warnings**:
1. Tighten `isValidProxyToken` in `backend/server.js:35-43` using `net.isIP()` + CIDR range validation + case-insensitive keyword matching (and add those edge-case tests + fix env leakage in `server-security.test.js`).
2. Broaden `escapeCsv` regex in `backend/routes/financialRoutes.js:810` to `/^(?:[\t\r\n]|[\s\u0000-\u001f]*[=+\-@])/` and move `setAppliedDates(nextDates)` in `FinancialDashboard.jsx:489` to after `loadDashboard` succeeds.

*(No files were modified during this review. Waiting for your approval to either polish those warnings, commit Phase 0 as-is, or proceed to Phase 1.)*
