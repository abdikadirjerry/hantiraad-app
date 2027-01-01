> **Historical document:** This report records an earlier implementation or audit state. It is not a description of the current application scope or active APIs. See [Current release scope](../CURRENT_RELEASE_SCOPE.md) for the present feature boundary.

# HantiRaad — Final Audit Remediation Roadmap

This roadmap records recommendations only. No implementation was started.

## P0 — Critical security/data-integrity fixes

No confirmed P0 issue was established by this static review.

## P1 — High-priority functionality/security fixes

No confirmed P1 code defect was established by this static review. First decide and document the financial ledger’s duplicate-entry policy.

| Item | Problem | Expected outcome | Dependencies | Risk | Suggested order | Acceptance criteria |
|---|---|---|---|---|---|---|
| P1-01 | Suspected duplicate financial records: creation has no visible idempotency or unique reference rule. Manual repeated submissions could inflate verified totals, though repeats may be valid. | Explicit accounting policy and controlled duplicate handling appropriate to that policy. | Product/accounting decision on reference semantics and legitimate repeats. | A uniqueness rule could reject valid records; deduplication must not remove legitimate entries. | Define policy, then design before implementation. | Documented duplicate policy; tests prove retries cannot create unintended duplicate entries while legitimate separate transactions remain representable. |

## P2 — Medium-priority improvements

| Item | Problem | Expected outcome | Dependencies | Risk | Suggested order | Acceptance criteria |
|---|---|---|---|---|---|---|
| P2-01 | Financial CSV export loads all matches and constructs the complete file in memory. | Predictable export resource use and clear behavior for large result sets. | Decide maximum export size or streaming strategy; preserve filters and formula neutralization. | Streaming may change error/header behavior; limits may surprise admins. | First code change after policy and current tests are runnable. | Large export stays within a defined memory/response bound; filters, UTF-8 output, and formula-injection protection remain covered by tests. |

## P3 — Performance and scalability

| Item | Problem | Expected outcome | Dependencies | Risk | Suggested order | Acceptance criteria |
|---|---|---|---|---|---|---|
| P3-01 | Admin dashboard collection requests appear unbounded; Phase 2 audit deferred admin pagination. | Bounded payloads and responsive admin views as data grows. | API pagination/filter contract and UI loading states. | Behavior change for existing dashboard consumers; ensure counts/filters stay accurate. | After P2 export work. | Admin collections expose validated page/limit and stable sorting; UI supports page navigation; query plans use appropriate indexes. |
| P3-02 | No measured performance benchmark is available. | Evidence-based capacity limits for public listing, admin dashboard, and financial export. | Safe staging dataset representative of expected volume. | Synthetic data may not model production distribution. | Before scale-dependent launch commitments. | Document benchmark dataset, response times, and resource measurements at agreed volumes. |

## P4 — Refactoring and long-term improvements

| Item | Problem | Expected outcome | Dependencies | Risk | Suggested order | Acceptance criteria |
|---|---|---|---|---|---|---|
| P4-01 | Large route modules combine HTTP handling, validation, business workflows, and persistence. | Easier review and targeted testing of financial/property business logic. | Existing behavior characterized by passing tests. | Broad refactors can introduce regressions and obscure security boundaries. | Incremental extraction after test suite is green. | Extracted service functions preserve API behavior and authorization; regression tests cover each moved workflow. |
| P4-02 | API error responses vary across route, central error, rate-limit, and unknown-route handlers. | Consistent client-visible error schema. | API compatibility review and frontend client handling. | Existing clients may depend on current shape. | After API contract documentation. | Documented schema; all handlers conform; frontend and API tests cover common and exceptional paths. |
| P4-03 | Visual/accessibility and end-to-end coverage were not established. | Reliable verification of role-based user journeys and accessible interaction. | Browser test tooling and agreed accessibility targets. | Test harness adds maintenance cost and can be flaky. | Plan alongside the next user-facing change. | Automated role journeys cover key flows; keyboard/focus and responsive checks documented; no claim of conformance without evidence. |

## Sequencing

1. Establish a valid Git baseline and run existing tests/lint/build from a supported native path.
2. Settle transaction duplicate semantics with the product/accounting owner.
3. Implement and test bounded financial export.
4. Add pagination to admin collection APIs and UI.
5. Schedule incremental refactoring and browser/accessibility coverage.
