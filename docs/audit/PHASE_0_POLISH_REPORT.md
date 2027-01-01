> **Historical document:** This report records an earlier implementation or audit state. It is not a description of the current application scope or active APIs. See [Current release scope](../CURRENT_RELEASE_SCOPE.md) for the present feature boundary.

# HantiRaad — Phase 0 Polish Report

**Date:** 2026-12-24  
**Branch:** `fix/phase-0-critical-fixes` (uncommitted working tree vs `7b23ed3`)  
**Scope:** Recommended Phase 0 polish items from `docs/audit/PHASE_0_REVIEW_REPORT.md` ONLY. Zero Phase 1+ changes, zero commits, both `.backup` files preserved untouched.

---

## 1. Issues Fixed

| # | Area | Status | Summary of Fix |
| --- | --- | --- | --- |
| 1 | CSV Formula Injection (`backend/routes/financialRoutes.js:806-815`) | **FIXED** | Broadened `escapeCsv` prefix check to `/^(?:[\u0000-\u001f]|[\s\u0000-\u001f]*[=+\-@])/` so leading control chars (`\t`, `\r`, `\n`, `\v`, `\f`, `\u0000`–`\u001f`), whitespace (including NBSP `\u00a0`), and formula triggers (`=`, `+`, `-`, `@`) are neutralized with `'` before RFC-4180 double-quote escaping. Printable values without leading triggers remain untouched. |
| 2 | `TRUST_PROXY` Validation (`backend/server.js:3, 25-118`) | **FIXED** | Replaced regex validation with Node's `net.isIP()` + strict CIDR prefix range validation (`0–32` IPv4, `0–128` IPv6, rejects double slashes / non-numeric / empty prefixes). Supports IPv4, IPv6, and IPv4-mapped IPv6 (`::ffff:127.0.0.1`). Normalizes `loopback`/`linklocal`/`uniquelocal` case-insensitively. Rejects trailing/empty comma-separated tokens, malformed tokens, bare hex strings (`cafe`), `:::::`, `1, 2`, out-of-range octets/CIDRs, out-of-range hop counts (`11`, `-1`), and permissive `true`. Preserves safe default `false`. |
| 3 | Test Env Isolation (`backend/tests/server-security.test.js`) | **FIXED** | Captures and restores original `NODE_ENV`, `JWT_SECRET`, and `TRUST_PROXY` in `after()`. Pre-sets `process.env.TRUST_PROXY = ""` before `require("../server")` so `dotenv.config()` cannot inject local `.env` values. Verified even when invoked with `TRUST_PROXY=true` in the parent shell. |
| 4 | Financial Date & Filter State (`frontend/src/components/FinancialDashboard.jsx`) | **FIXED** | Added `appliedFilters` alongside `appliedDates`. `applyDateRange` validates `from <= to` client-side and only updates `appliedDates` after `loadDashboard` succeeds (preserving previous `appliedDates` on error). `applyTransactionFilters` only updates `appliedFilters` after `loadTransactions` succeeds. `exportCsv`, `loadDashboard`, and `loadTransactions` all read `appliedDates` + `appliedFilters` so unapplied dropdowns/dates never leak into CSV exports. `resetFilters` executes one `Promise.all` fetch and clears all input/applied states only on success. |
| 5 | Documentation (`README.md`, `backend/.env.example`) | **FIXED** | Documented `engine-strict=true` installation failure behavior on unsupported Node versions, all valid `TRUST_PROXY` formats, multi-hop example (`2` for Cloudflare → Nginx/PaaS), why `TRUST_PROXY=true` is rejected, and safe local default `TRUST_PROXY=0`. |

---

## 2. Files Changed (Phase 0 Polish)

- `backend/routes/financialRoutes.js` — hardened `escapeCsv`
- `backend/server.js` — replaced regex validator with `net.isIP()` + CIDR bounds + case-insensitive keyword normalization + strict comma token checking
- `backend/tests/financial.test.js` — added raw untrimmed CSV edge-case assertions (`\n=1+1`, `\v=1+1`, `\f=1+1`, `\u00a0=1+1`, `\u0000=1+1`, `\t =1+1`, `\nleading-newline`, clean printable check) + empty CSV headers-only test
- `backend/tests/server-security.test.js` — full env isolation + expanded valid/invalid `parseTrustProxy` tests
- `frontend/src/components/FinancialDashboard.jsx` — `appliedFilters` + deferred `appliedDates`/`appliedFilters` updates on API success + client-side `from > to` guard
- `backend/.env.example` — expanded `TRUST_PROXY` documentation
- `README.md` — documented `engine-strict=true`, valid `TRUST_PROXY` values, multi-hop example, and `TRUST_PROXY=true` rejection
- `docs/audit/PHASE_0_POLISH_REPORT.md` — this report

### Preserved Untouched
- `backend/routes/propertyRoutes.js.backup` — `31,058 bytes`, `Dec 22 18:43`
- `frontend/src/pages/AgentDashboard.jsx.backup` — `43,042 bytes`, `Dec 22 02:10`

---

## 3. Verification Results (Node `v24.20.0`, WSL)

| Check | Command | Result |
| --- | --- | --- |
| Full backend test suite | `npm test` | **180 / 180 PASS, 0 FAIL** (`62.25s`, 10 suites) |
| Isolated `server-security` test (with hostile shell env) | `TRUST_PROXY=true node --test tests/server-security.test.js` | **8 / 8 PASS, 0 FAIL** (`1.18s`) |
| Frontend ESLint | `npm run lint` | **PASS** (exit code `0`, 0 errors/warnings) |
| Frontend production build | `npm run build` | **PASS** (`vite v8.4.0`, 2,875 modules, `1.14s`) |

*(New/updated test counts: `financial.test.js` now 23 tests; `server-security.test.js` now 8 tests; total backend tests increased from 167 baseline → 176 Phase 0 → **180** post-polish.)*

---

## 4. Remaining Warnings (Non-Blocking / Out of Phase 0 Scope)

1. **No Frontend Automated Test Runner:** `FinancialDashboard.jsx` changes were verified via static trace, ESLint, and Vite production build; interactive browser/component tests remain deferred to Phase 4 (Vitest + React Testing Library).
2. **`backend` vs `frontend` Node `23.x` Range:** `backend/package.json` allows `>=20.19.0` while `frontend/package.json` uses `^20.19.0 || ^22.13.0 || >=24.0.0` (matches each package's actual dependency engines). Optional alignment later.
3. **`PUT /api/properties/:id` Test Gap:** Existing test verifies non-owner `403`, missing `404`, and invalid ID `400` before Multer; owner + invalid MIME and non-owner + oversized `>5 MB` tests can be added during Phase 4 QA expansion.
4. **Module-Load `TRUST_PROXY` Throw:** Invalid `TRUST_PROXY` fails fast at module import time with a stack trace rather than inside `startServer()`. Fail-fast safety is intact.
5. **Pre-existing Audit Items:** All Phase 1–4 items remain intentionally untouched (`SEC-03`, `SEC-04`, `SEC-06`–`SEC-16`, `BUG-03`–`BUG-14`, `BUG-16`–`BUG-20`).

---

## 5. Final Recommendation

**READY TO COMMIT.**

All review warnings from `PHASE_0_REVIEW_REPORT.md` that belong to Phase 0 are resolved, verified with live automated tests (`180 / 180` backend tests, ESLint, Vite build), and cleanly scoped to `fix/phase-0-critical-fixes`. Waiting for your approval to commit Phase 0 (and whether to proceed to Phase 1 afterward).
