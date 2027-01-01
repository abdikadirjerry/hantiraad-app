> **Historical document:** This report records an earlier implementation or audit state. It is not a description of the current application scope or active APIs. See [Current release scope](../CURRENT_RELEASE_SCOPE.md) for the present feature boundary.

# Phase 2 — Functionality & UI/UX Audit Report

- **Project:** HantiRaad (bilingual Somali/English real-estate marketplace, Hargeisa)
- **Date:** 2026-12-24
- **Branch:** `feat/phase-1-security-auth`
- **HEAD:** `423c04868f18e74608c7960d74050f9963f84d14` (Phase 1 commit, verified ancestor-or-equal of HEAD)
- **Mode:** Read-only audit. No application source, tests, configuration, or dependencies were modified; no fixes were made.
- **Verdict:** No Critical findings. Backend business-rule and Phase 0/1 security protections are intact in static inspection. The main Phase 2 risks are language-switching consistency, state loss on language change, WhatsApp phone handling, and untranslated (hardcoded or backend-English) user-facing messages.

---

## 1. Executive summary

- **Severity totals:** Critical 0 · High 6 · Medium 9 · Low 8 (some findings are grouped; see §4).
- **What works:** Public visibility (approved + available only), land sale-only rule, agent ownership scoping, admin-approved/Agent-approval gates, property create/edit/delete/availability APIs, inquiry and favorite rules, financial admin gating, language persistence in `localStorage`, and localized validation on the main public pages are all correctly implemented and covered by the existing backend test suite.
- **What is broken or inconsistent:** the language switcher exists only in the public `Navbar`, so dashboard routes have no way to change language; switching language on Home silently discards active search results and on Property Details wipes a drafted inquiry; the WhatsApp number formatter corrupts non-Somali numbers; Admin Dashboard feedback is Somali-only even in English mode; and backend English error/success messages are shown verbatim to Somali users across the app.
- **Phase 0/1 regressions:** none identified by static inspection. Authorization middleware, ownership checks, approval gates, token/session handling, and input validation remain in place. Frontend unit tests pass (12/12, Node `v24.20.0`); backend tests were not re-run in this audit (see §7) and no build was produced, to keep the working tree untouched.

## 2. Scope and files inspected

**Method:** full source reads of the pages/components/routes/models listed below, targeted greps for hardcoded strings, `t()` keys, `window.confirm`, and backend-message passthroughs, plus one read-only frontend test run.

**Frontend (all):** `src/App.jsx`, `src/main.jsx`, pages `Home`, `PropertyDetails`, `Login`, `Register`, `Profile`, `MyInquiries`, `Favorites`, `AgentApproval`, `AdminDashboard` (1880 lines), `AgentDashboard` (2224 lines); components `Navbar`, `Footer`, `DashboardLayout`, `PropertyCard`, `FinancialDashboard` (1452 lines), `AdminCharts`, `LanguageSwitcher`; context `LanguageContext`, `AuthContext`, `FavoritesContext`; `translations/translations.js` (397 lines), `utils/validation.js`, `utils/authSession.js`, `api/axios.js`; tests `frontend/tests/auth-session.test.js`, `frontend/tests/axios-auth.test.js`, `frontend/package.json`.

**Backend:** `routes/propertyRoutes.js`, `routes/inquiryRoutes.js`, `routes/favoriteRoutes.js`, `routes/financialRoutes.js`, `routes/authRoutes.js` (approval/status parts), `middleware/authMiddleware.js`, `models/Property.js`, `models/Inquiry.js`, `models/User.js`, `utils/validators.js`, `server.js`; test files `property-listing`, `property-create`, `property-edit`, `property-moderation`, `inquiry`, `favorites`, `financial`, `auth-profile`, `admin-user-management`, `phase1-security`, `server-security`.

**Not inspected live:** no browser/manual UI session, no seeded database, no `.env` values (secrets intentionally not read). Responsive-layout findings are therefore static-code observations only.

---

## 3. How to read severity

- **Critical** — data loss, security/authorization bypass, or core flow unusable.
- **High** — core flow gives wrong data/results, or a whole locale/audience cannot use a feature.
- **Medium** — feature works but misleads, loses user input, or shows wrong-language text in common paths.
- **Low** — cosmetic, terminology, or minor UX inconsistency.
- **Confirmed bug** = reproduced by code-path tracing with exact inputs below. **Recommendation/cosmetic** = improvement opportunity, not demonstrated breakage.

## 4. Findings by audit area

### Area 1 — Language switching

**Persistence and default are correct (verified).** `frontend/src/context/LanguageContext.jsx:8-37` reads `hantiraad-language` from `localStorage`, accepts only `so`/`en`, defaults to Somali, saves on change, and sets `document.documentElement.lang` (lines 23-25). Navigation within the SPA preserves language via context. Dynamic `t()` renders update immediately because `t` is recreated per language (lines 39-48).

#### L1 — HIGH (confirmed) — Language switcher missing on all dashboard routes
- **Where:** `frontend/src/components/Navbar.jsx:146-148` is the only `<LanguageSwitcher/>` mount. `frontend/src/components/DashboardLayout.jsx:203-221` header has no switcher. Routes without `PublicLayout`/Navbar: `frontend/src/App.jsx:187-194` (`/my-inquiries`), `:207-214` (`/agent`), `:216-224` (`/agent-approval`, standalone header at `AgentApproval.jsx:128-147`), `:226-232` (`/admin`).
- **Steps:** Log in as agent/admin/customer → open `/admin`, `/agent`, `/my-inquiries`, or `/agent-approval` → look for a language control.
- **Expected:** a SO/EN switcher reachable from every route, as on public pages.
- **Actual:** none. The user must leave the dashboard (go Home/Profile) to change language, losing place.
- **Fix:** mount `LanguageSwitcher` in `DashboardLayout` header (and `AgentApproval` header) for all roles.

#### L2 — HIGH (confirmed) — Home: switching language silently resets results to unfiltered page 1 while filter UI still shows old values
- **Where:** `frontend/src/pages/Home.jsx:129-178` initial-load effect depends on `[isEnglish]` and always requests unfiltered `page=1` (lines 133-136), without resetting `filters`/`activeQuickTab`. `fetchProperties` also recreates on `isEnglish` (line 125).
- **Steps:** On Home, search with district/price filters (or a quick tab) → results are filtered → switch SO↔EN in Navbar.
- **Expected:** same filtered results, relabeled; or an explicit reset of the filter controls.
- **Actual:** list reloads unfiltered page 1, but the search inputs and active quick-tab highlight still show the old filter — UI and data disagree, and pagination position is lost.
- **Fix:** remove `isEnglish` from the initial-load dependency (fetch once on mount / on filter+page change only), or re-run the *current* filter/page on language change and reset controls explicitly.

#### L3 — HIGH (confirmed) — Property Details: switching language wipes a drafted inquiry and resets gallery/sent state
- **Where:** `frontend/src/pages/PropertyDetails.jsx:39-74` effect depends on `t` (new identity per language, `LanguageContext.jsx:39-48`) and resets `property`, `selectedIndex`, `sent`, `message`, `phone`, `inquiryError` (lines 44-50) before refetching.
- **Steps:** Open a property → type phone + message (do not send) → switch language.
- **Expected:** draft preserved; only labels change.
- **Actual:** full refetch; drafted message/phone and success state are cleared, loading screen shown.
- **Fix:** depend on `[id]` only (read `t`/language via refs for error text), and do not reset form state on refetch.

#### L4 — MEDIUM (confirmed) — Two parallel translation systems; already-rendered message state never relocalizes
- **Where:** dictionary `t()` (`Navbar`, `Home`, `Login`, `Register`, `PropertyDetails`, `PropertyCard`, `AgentApproval`) vs inline `tr(so,en)` helpers — `AdminDashboard.jsx:51`, `AgentDashboard.jsx:126-129`, `Profile.jsx:27-43`, `MyInquiries.jsx:24-25`, `Favorites.jsx:19`, `DashboardLayout.jsx:32-41`, `Footer.jsx:9-32`, `FinancialDashboard.jsx:85-87` (language passed as prop from `AdminDashboard.jsx:1459`).
- **Steps:** Trigger any toast/error (e.g. failed save) → switch language without reloading.
- **Expected:** visible messages follow the new language.
- **Actual:** strings already stored in state (`actionMessage`, `notification`, `pageError`, `serverError`, …) keep the old language until the next action. Agent dashboard also refetches all data on language switch because `loadData` depends on `tr` (`AgentDashboard.jsx:216-269`).
- **Fix:** migrate inline helpers into `translations.js` sections and store message *keys* (with params), translating at render time.

#### L5 — LOW (confirmed) — Missing translation key renders the raw key; currently unused/dead keys mask coverage
- **Where:** `LanguageContext.jsx:45` returns the key itself when missing. Verified by grep: every static `t("…")` key used resolves in both languages, and the dynamic `t(\`agentApproval.${badge}\`)` keys exist (`AgentApproval.jsx:181-189`). However `home.title` and the whole `adminAgentApproval` section (`translations.js:179-198`, `:374-393`) are defined but never used — `Home.jsx:288-293` hardcodes its heading inline instead, and Admin uses inline `tr`.
- **Risk:** a future typo silently ships key names (e.g. `details.foo`) to users; dead sections give false coverage.
- **Fix:** add a parity/usage check (see §6); delete or use dead keys; keep `PropertyCard.jsx:35` from borrowing `agentApproval.rejectedBadge` — give `propertyCard` its own `rejected` key (works today, fragile coupling).

### Area 2 — Property Details page

#### P1 — HIGH (confirmed) — WhatsApp link corrupts non-Somali and short phone numbers
- **Where:** `PropertyDetails.jsx:138-150` `formatWhatsAppNumber`: strips non-digits, replaces a leading `0` with `252`, otherwise **prepends `252` to any number not starting with `252`**; no length/validity check. Link built at `:198`, rendered when `whatsappPhone` is truthy (`:405-422`) — empty agent phone correctly hides it.
- **Steps:** Agent phone `+1 555 123 4567` (valid per backend 7–15-digit rule) → open property → tap WhatsApp.
- **Expected:** `wa.me/15551234567…` (or button hidden if unusable).
- **Actual:** digits `15551234567` are prefixed to `25215551234567` — message goes to a wrong/non-existent Somali-prefixed number. A short/invalid digit string (e.g. `12`) likewise yields a plausible-looking but invalid `wa.me/25212` link.
- **Fix:** normalize only known Somali local formats (`06…`/`+252…`); pass through other international numbers unchanged; hide the button unless the result is 7–15 digits. Add unit tests for `06…`, `+252…`, `+1…`, empty, short inputs.

#### P2 — MEDIUM (confirmed) — Unavailability branch is dead code; pending/rejected/sold/deleted are indistinguishable
- **Where:** backend `GET /properties/:id` returns a property only when `status:"approved"` **and** `availability:"available"`, else 404 (`backend/routes/propertyRoutes.js:546-556`). Frontend branches `isUnavailable`/`customerOnly`/login (`PropertyDetails.jsx:200-206`, `:533-554`) can therefore never see an unavailable property — loaded data is always approved+available; stale forms can still submit after a property sells, and then fail with the backend English message via `:108-111`.
- **Steps:** Open a sold/pending/rejected/deleted property URL (or a stale favorite/search link).
- **Expected:** a specific “no longer available” state (and owners could preview their own pending listing, if desired).
- **Actual:** generic not-found screen showing the raw English backend message “Property not found.” (`:163-188`). This matches the public-visibility rule, so treat as UX/clarity issue, not a visibility leak.
- **Fix:** map 404 to the localized `details.notFoundDescription` (already defined) instead of echoing backend text; remove or repurpose dead branches; optionally add an owner-preview endpoint later (Phase 3 candidate).

#### P3 — MEDIUM (confirmed) — Agent phone is displayed but not tappable (`tel:` absent)
- **Where:** `PropertyDetails.jsx:397-400` renders phone as plain `<span>` text; grep confirms no `tel:` link anywhere in the file. Requirement states customers contact agents by phone.
- **Steps:** Mobile user on Property Details → try to tap the agent number to call.
- **Expected:** `tel:` anchor (ideally alongside WhatsApp).
- **Actual:** number is copy-only text.
- **Fix:** wrap the number in `<a href={\`tel:${phone}\`}>` when present.

#### P4 — MEDIUM (confirmed, grouped with T1) — Inquiry/load errors show backend English in Somali UI
- **Where:** `PropertyDetails.jsx:60` (load) and `:109-111` (submit) prefer `error.response.data.message`. E.g. rate-limit/invalid-property backend strings (`inquiryRoutes.js:22,51,60,77`) appear verbatim under a Somali UI. Client validation itself is properly localized (`:86-94`) and the submit button disables on invalid phone/message (`:518-531`), which is correct.

#### P5 — LOW (confirmed) — Details completeness/clarity nits
- Bathroom count is shown on cards (`PropertyCard.jsx:173-177`) but **not** on Details, which shows only rooms/area (`PropertyDetails.jsx:337-346`). Price box is labeled with the same “purpose” key as listing type (`:317-319` vs `:350`), so “Ujeedada” appears twice with different meanings. Alt-text fallback is English-only: “Property image” (`:240`; also `PropertyCard.jsx:76`, `AgentDashboard.jsx:1702,1829` fallback `"Property"`).

**Correct here:** gallery prev/next/thumbnails with wrap-around and counters (`:123-131`, `:244-296`), missing-image fallback to a default image (`:118-121`, `:133-136`), language-aware WhatsApp greeting (`:192-196`, modulo P1), only customers can submit inquiries and only for approved+available (`:200-203`, backend `inquiryRoutes.js:30,72-79`), success feedback (`:433-440`), responsive stacking layout (static check).

### Area 3 — Homepage

#### H1 — HIGH (confirmed) — Language-switch result reset
See L2 (`Home.jsx:129-178`). Same root cause; listed here because it breaks the core browse/search flow.

#### H2 — MEDIUM (confirmed) — “Houses for Sale” quick tab excludes sale apartments; land tab relies on implicit sale-only data
- **Where:** `Home.jsx:212-229`: `sale_house` sets `listingType=sale` + `propertyCategory=house`; `land` sets only `propertyCategory=land` (no `listingType`, harmless today because backend enforces land=sale, `propertyRoutes.js:279-281`).
- **Steps:** Agent lists an approved apartment for sale → Home quick tabs.
- **Expected:** reachable via a sale tab, or tab labeled clearly as houses-only with apartments discoverable.
- **Actual:** sale apartments appear only under “All” or via the hero category filter. Label (`home.saleProperties` = “Houses for Sale”/“Guryo Iib ah”) makes houses-only arguably intentional — **recommendation**, not a data bug: rename/clarify or add an all-sale tab.

#### H3 — LOW (recommendation) — Backend keyword/sort capabilities have no UI
Backend supports `keyword`, `sort` (newest/oldest/price) (`propertyRoutes.js:379,385-388,426-451,506-515`) and tests cover them, but Home exposes only district/listing/category/price. Not a bug; candidate Phase 3 enhancement.

**Correct here:** public list is approved+available only (`propertyRoutes.js:390-393`); district/plisting/category/price filters validate client- and server-side (`Home.jsx:180-210`); pagination uses `X-Total-*` headers with correct bounds (`:239-249`, `:572-605`); loading skeletons, empty state with reset, and localized generic load error (`:110-114`, `:538-562`); reset button has `title`+`aria-label` (`:499-509`); hero min-price and pagination labels are bilingual inline (`:355-356`, `:584-602`) albeit outside the dictionary (see T2). Static check: `focus-visible:outline-brand-gold` (`:386`) should be verified in a real browser/Tailwind v4 build — **not confirmed broken**.

### Area 4 — Admin Dashboard

#### A1 — HIGH (confirmed) — Most Admin feedback/confirmations are Somali-only, shown even in English mode
- **Where:** `AdminDashboard.jsx:666` title always `"Qaybta Maamulka Guud (Admin)"`; Somali-only literals at `:144`, `:179`, `:205`, `:254-255`, `:281`, `:288`, `:299` (delete confirm), `:310`, `:334`, `:341-342` (user-status confirm, mixed EN words), `:365-366`, `:401`, `:405`. Only agent-approval confirmations/success use `tr` (`:499-509`, `:533-541`).
- **Steps:** Set language EN → Admin → approve/reject/delete a property, toggle a user, or dismiss agent application.
- **Expected:** English messages in English mode.
- **Actual:** property/user toasts and native confirms remain Somali (agent-approval path is correctly bilingual — proof of inconsistency). Category/listing chart names are also always combined “Guryo (House)” etc. (`:428-458`, rendered by `AdminCharts.jsx:22,40`).
- **Fix:** route all Admin strings through `tr`/dictionary; keep chart labels language-specific.

#### A2 — MEDIUM (confirmed) — All-or-nothing data load; no pagination on admin tables
- **Where:** `AdminDashboard.jsx:117-127` loads properties+users+inquiries with a single `Promise.all`; any one failure fails the whole dashboard into `pageError` (`:139-145`). Tables render full arrays (`:887`, `:1589`, `:1142`) with client-only filtering, unlike the paginated public/financial endpoints.
- **Expected:** independent section loading/failure; bounded rendering for large datasets.
- **Actual:** three independent domains share one failure point and unbounded DOM lists. **Recommendation** (correctness fine at current scale, risk grows with data).
- **Fix:** settle independently (`Promise.allSettled`) or paginate admin endpoints (Phase 3 candidate).

#### A3 — MEDIUM (confirmed) — Native `window.confirm` for destructive admin actions
- **Where:** `AdminDashboard.jsx:298-300` (delete property), `:339-343` (user status), `:499-509` (agent approval — bilingual text, still native UI); `FinancialDashboard.jsx:380-385` (verify transaction). Agent delete uses a proper custom modal (`AgentDashboard.jsx:2151-2221`) — inconsistent UX. Native confirm buttons follow browser/OS language, not the app language, and cannot be styled/focus-managed like the rejection modal (`AdminDashboard.jsx:1730-1877`, which is exemplary: focus trap-ish handling, Escape, backdrop, validation 5–1000 matching backend `propertyRoutes.js:1134-1145`).

**Correct here:** route guard admin-only (`App.jsx:226-232`) plus backend `authorize("admin")` on `/properties/admin/all`, `/:id/status`, users, financial (`financialRoutes.js:16`); approval/rejection workflow disables approve-when-approved and reject-when-rejected (`:971-997`) and requires/stores a rejection reason shown to agents; user self-deactivation blocked in UI (`:1664`) and backend (last-admin protection, covered by `admin-user-management.test.js`); inquiry transitions pending→contacted→closed only (no reopen), matching backend (`inquiryRoutes.js:167-171`); metrics are computed from the same loaded arrays (`:413-483`) so counts are internally consistent; per-item processing locks prevent double-submits (`:96-114`). Financial tab correctly receives live `language` prop (`:1459`).

### Area 5 — Agent Dashboard

#### G1 — MEDIUM (confirmed) — English-only leftovers inside an otherwise bilingual UI
- **Where:** hero badge “HantiRaad Agent Portal” always English (`AgentDashboard.jsx:967`); “Legacy image” badge always English (`:1373-1376`); inquiry customer fallback literally `"Customer"` regardless of language (`:2041`); image alt fallback `"Property"` (`:1702`, `:1829`). Everything else checked uses `tr` consistently, including validation (`:283-374`) and availability (`:693-758`).
- **Fix:** localize via `tr`; use property title for alt (already done when present).

#### G2 — LOW (recommendation) — Rules stricter on client than server in places (safe direction)
Frontend requires land `areaSize` (`:327-332`) though backend only caps its length (`propertyRoutes.js:339-341`); price input has `min=1` but no max (`:1162-1172`) though backend caps at 100,000,000,000 — an over-max price therefore surfaces a backend English error toast (`:631-638`) instead of inline validation. Not a correctness/security bug; align client max/validation and localize the fallback.

**Correct here:** approval gate enforced end-to-end — frontend route guard (`App.jsx:89-97`) and backend `authorize` 403 `AGENT_APPROVAL_REQUIRED` for pending/rejected agents (`authMiddleware.js:84-99`), with legacy `null`-status agents still compatible; ownership scoping on my-properties/edit/delete/availability (backend `:574-576`, `:714-720`, `:979-985`, `:1070-1076`); edit returns agent properties to pending (UI warns at `:1525-1535`, success copy at `:603-609`); land forces sale, disables listing select, zeroes bed/bath (`:390-406`, `:1185`, `:574-583`; backend `:279-281,344-347`); image limits enforced client (≤5, JPG/PNG/WebP, ≤5MB — `:43-45`, `:434-488`) and server (signature check `:605-611`, retained-ID validation on edit); availability select hides “rented” for land (`:1768-1772`, backend `:1078-1082`); custom delete-confirmation modal with correct aria (`:2151-2221`); inquiry actions mirror backend transitions (`:2095-2129`); summary counts derive from loaded arrays (`:814-836`). No Phase 0/1 regression found.

### Area 6 — Translation completeness (cross-cutting)

#### T1 — HIGH (confirmed, systemic) — Backend English messages are displayed verbatim to Somali users
- **Where:** backend messages are English-only throughout (`propertyRoutes.js`, `inquiryRoutes.js`, `favoriteRoutes.js`, `financialRoutes.js`, `authMiddleware.js:60,72,78,96-97`). Frontend prefers `error.response?.data?.message` at ~30 sites, e.g. `Login.jsx:88`, `Register.jsx:103`, `PropertyDetails.jsx:60,110`, `PropertyCard.jsx:64`, `AdminDashboard.jsx:143,179,211,287,316,371,405,546`, `AgentDashboard.jsx:242,633,672,741,793`, `FinancialDashboard.jsx:82-83`, `Profile.jsx:93,183,305`, `MyInquiries.jsx:27-34`. Several success paths also prefer backend `data.message` English text over the localized fallback (`AdminDashboard.jsx:365,401,532`, `Profile.jsx:175,272`).
- **Steps:** Language = SO → trigger e.g. duplicate/invalid favorite, rate-limited inquiry (“Too many inquiries…”, `inquiryRoutes.js:22`), invalid price/category from the API, deactivated-account login.
- **Expected:** Somali explanation in Somali mode (English in English mode).
- **Actual:** raw English sentence, sometimes contradicting the localized fallback the code intended.
- **Fix (choose one, Phase 2 plan P-2):** (a) return stable error `code`s from the API and map them client-side via dictionary, or (b) localize messages server-side by `Accept-Language`/query param. Option (a) is smaller and testable. Keep fallback localized strings as final safety net.

#### T2 — MEDIUM (confirmed) — Hardcoded English leftovers on auth/common surfaces
- `App.jsx:35` loading screen “Loading HantiRaad...” (all routes, both languages).
- `Login.jsx:152` “HantiRaad secure account access”, `:259` aria-labels Show/Hide password, `:318-321` footer “Secure access to your HantiRaad account.”
- `Register.jsx:173-176` intro paragraph, `:329-331` password aria-labels, `:345-347` “Minimum 8 characters.”, `:372-375` agent-approval notice, `:414-416` footer “HantiRaad · Real Estate Marketplace.”
- `Navbar.jsx:44` aria-label “HantiRaad home”; `DashboardLayout.jsx:219` header “Hantiraad Real Estate System” (always English); `AgentApproval.jsx:156` “Hantiraad Agent Verification”, `:247` “All rights reserved.”
- `FinancialDashboard.jsx:682,1214,1402` aria-label “Close”; placeholders `:1285,1297,1309,1321,1335` (“Receipt / reference number”, “MongoDB user ID”, …) and bilingual-identical technical labels `:1291-1328`.
- `FavoritesContext.jsx:160,164,193,197` throws English `Error`s (“Property ID is missing.”, “Customer authentication required.”) which can surface via `PropertyCard.jsx:63-65` ahead of the localized fallback.
- Non-findings: numeric/example placeholders (`example@gmail.com`, `0634000000`, `450`, `0.00`) are language-neutral and fine.

#### T3 — MEDIUM (confirmed) — Dictionary covers only part of the app; terminology/settings drift
- `translations.js` defines 8 sections per language (`navbar`, `home`, `propertyCard`, `login`, `register`, `details`, `agentApproval`, `adminAgentApproval` — the last unused, per L5). Profile, Favorites, My Inquiries, both dashboards, financial dashboard, pagination, common errors/loading, and footer live outside it (inline `tr`/local objects). Parity between `so` and `en` *within* the dictionary is complete for defined keys (verified by inspection).
- Date formatting follows app language only in `MyInquiries.jsx:140-141` and `AgentDashboard.jsx:2088-2090`; Admin (`AdminDashboard.jsx:661`) and Financial (`FinancialDashboard.jsx:79`) use bare `toLocaleDateString()` (browser locale). Currency/number formatting is `en-US` everywhere — acceptable for USD, note only.
- Brand casing alternates “HantiRaad”/“Hantiraad” (`DashboardLayout.jsx:219`, `Footer.jsx:116`, `AgentApproval.jsx:156,247` vs `Navbar.jsx:52`); Somali bathroom term varies (“Suuli” `translations.js:60` vs “Suuliyada” `AgentDashboard.jsx:1297`). Cosmetic.

#### T4 — MEDIUM (confirmed) — Profile password-change success message is sent but never displayed
- **Where:** `Profile.jsx:291-302` logs out and navigates to `/login` with `state.message`; `Login.jsx` never reads `location.state` (no `useLocation` in file; server-error area at `:158-166` only shows `serverError`).
- **Steps:** Profile → change password successfully.
- **Expected:** login page confirms “password changed, log in again”.
- **Actual:** bare login form; user gets no confirmation (the pre-navigation `passwordSuccess` at `Profile.jsx:271-277` is unmounted immediately).
- **Fix:** read `location.state.message` in Login and render it as a success alert (localized via key, not pre-rendered string — see L4).

---

## 5. Existing functionality that is already correct

- **Public visibility:** list and detail require `approved` + `available`; internal fields (`imagePublicIds`, `rejectionReason`) stripped publicly (`propertyRoutes.js:390-393,520-526,546-552`); favorites GET returns approved incl. sold/rented with badges, POST requires approved+available (`favoriteRoutes.js:29-56,80-90`) — consistent with `PropertyCard.jsx:25-38,194-205`.
- **Category/listing rules:** land sale-only and zeroed rooms enforced in API, model, and Agent UI; houses/apartments rent-or-sale.
- **Moderation/approval:** pending-by-default agent creation, admin bypass (`propertyRoutes.js:675`), rejection-reason lifecycle and clearing, agent-approval pending/rejected gating (`authMiddleware.js:84-99`; tests in `auth-profile.test.js:325-367`).
- **Ownership:** agents list/edit/delete/availability scoped to their own properties; inquiries scoped by agent/customer; favorites scoped to customer.
- **Inquiries:** customer-only creation, property must be approved+available, 10–1000 chars, phone fallback to account phone, rate limit 10/15 min (`inquiryRoutes.js:15-93`); status flow pending→contacted→closed, closed cannot reopen (`:144-171`).
- **Admin/financial safeguards:** admin-only gates, self/last-admin deactivation protection, token-version invalidation on deactivation/logout/password change (Phase 1, unchanged), financial refund ceiling + serialization, CSV-injection escaping (backend, unchanged).
- **Frontend validation parity:** login/register/profile/password rules mirror backend limits (8–128 chars, 72-byte bcrypt cap, phone 7–15 digits) in `utils/validation.js` consumers.
- **Language core:** persistence, default Somali, `html lang`, immediate re-render of `t()` surfaces, localized Home load/search errors.

## 6. Missing test coverage

Backend API coverage is strong (197 tests across 11 files: listing filters/sort/pagination, create/edit/delete + Cloudinary cleanup, moderation, inquiries, favorites, financial incl. concurrent refunds, auth/profile, admin user management, Phase 1 security). Frontend has only 12 unit tests (`auth-session`, `axios-auth`) — **no component/E2E tests**. Gaps directly tied to findings:

1. Language persistence + switch on every route incl. dashboards (L1); switch-state preservation on Home (L2) and Property Details draft (L3). *(No frontend test harness for components exists yet.)*
2. `formatWhatsAppNumber` matrix: `06…`, `+252…`, `+1…`, short/empty (P1) — pure function, cheap to add once frontend tests are runnable for utils.
3. Translation completeness: dictionary parity (`so` vs `en` key sets), every used `t()` key exists, no raw-key rendering (L5/T3).
4. Backend-message localization mapping if error codes are adopted (T1); UI tests for Login consuming `state.message` (T4).
5. Admin/Agent dashboard flows currently have zero UI tests: rejection-reason 5–1000 boundary (backend covered), land sale-only UI disable, image count/type/size rejections, availability land/rented exclusion (backend covered; UI not).
6. Regression guard: re-run full backend suite + frontend lint/build in CI after fixes (this audit ran frontend tests only: **12/12 pass**).

## 7. Verification performed in this audit

- Git: branch `feat/phase-1-security-auth`, HEAD `423c04868f18e74608c7960d74050f9963f84d14`, Phase 1 commit confirmed ancestor (`git merge-base --is-ancestor` OK).
- Frontend tests (Node `v24.20.0`): **12 pass, 0 fail**.
- Backend test suite and production build were **not** run, to guarantee zero working-tree writes (build emits `dist/`); backend correctness above is by static inspection + existing test inventory. Recommend confirming both green before implementing fixes.
- No `.env` secrets read; no servers started; no database writes.

## 8. Prioritized implementation plan (for approval — not started)

1. **P-1 Language switching integrity (High):** add switcher to `DashboardLayout` + `AgentApproval`; remove `isEnglish`/`t` from Home initial-load and PropertyDetails fetch dependencies so filters/drafts survive switching (L1–L3). Add WhatsApp formatter fix + tests (P1).
2. **P-2 Error-message localization (High):** introduce stable API error codes (keep English `message` for logs/APIs) mapped through the dictionary client-side; stop preferring raw backend text in the ~30 frontend sites; localize thrown `FavoritesContext` errors (T1, P4).
3. **P-3 Admin/Agent string sweep (High/Medium):** move all Admin Somali-only literals, `window.confirm` texts, and T2 leftovers into dictionary/`tr` consistently; localize Login/Register/App loading/AgentApproval/FinancialDashboard strings; render Profile’s post-password-change message on Login (A1, A3, G1, T2, T4).
4. **P-4 Detail-page fixes (Medium):** `tel:` link, localized 404 copy instead of backend text, remove dead availability branches, show bathrooms, disambiguate duplicate “purpose” label (P2, P3, P5). Clarify Home sale quick-tab labeling (H2).
5. **P-5 Consolidation & hygiene (Low):** single translation source of truth (migrate inline `tr`), delete/use dead keys, add parity/usage test, unify brand casing/terms, locale-aware dates in Admin/Financial (L4, L5, T3).
6. **Verify:** backend suite (197), frontend tests, ESLint, Vite build; manual SO/EN pass over all six areas on desktop + mobile widths.

## 9. Explicitly deferred to Phase 3 / Phase 4

- **Phase 3 candidates:** server-side pagination/search for Admin tables (A2); Home keyword + sort UI (H3); owner preview of pending/rejected/sold properties (P2); custom styled confirm dialogs replacing `window.confirm` app-wide (A3); featured/recent curation beyond latest-first.
- **Phase 4 candidates:** favorites/save actions on Property Details; richer media (tour/video); agent storefronts/analytics; notifications (email/push) for inquiry/approval events; advanced financial reporting/export scheduling.
- **Not deferred (fix in Phase 2 implementation):** every High/Medium confirmed bug above (L1–L4, P1–P4, H1–H2, A1–A3, G1, T1–T4).

## 10. Final confirmations

- **Git status (final):**
  ```
  ?? backend/routes/propertyRoutes.js.backup
  ?? frontend/src/pages/AgentDashboard.jsx.backup
  ?? docs/audit/PHASE_2_AUDIT_REPORT.md
  ```
  (the first two lines pre-date this audit; the third is this report — the only file created).
- **No application source files were modified.** Only `docs/audit/PHASE_2_AUDIT_REPORT.md` was created. No tests, configuration, dependencies, or environment files were changed.
- **Both backup files remain untouched** (verified by SHA-256 before and after):
  - `backend/routes/propertyRoutes.js.backup` — `fabcbc2f4d489457957e90c4303492aaa5bf590a4aa0bd2a3bb257882fdc5dd8`
  - `frontend/src/pages/AgentDashboard.jsx.backup` — `d59a5c9cb4ed0fc56ce8d024f7d29b1a2259e80663c827f409b7fcc201a30aaf`
- **No commit or push was made.** Branch remains `feat/phase-1-security-auth` at `423c04868f18e74608c7960d74050f9963f84d14`. Nothing was staged, merged, deployed, reset, or cleaned.
- **STOP:** awaiting approval before implementing any fixes.

## Appendix — Phase 2 resolution status (added at implementation)

All High/Medium/Low findings L1–L5, P1–P5, H1–H2, A1/A3, G1, T1–T4 resolved in the Phase 2 implementation commit (see `docs/audit/PHASE_2_IMPLEMENTATION_REPORT.md`). H3 and A2 deferred to Phase 3 by scope. Original findings above are preserved unchanged.
