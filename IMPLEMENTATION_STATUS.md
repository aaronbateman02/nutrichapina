# Implementation status — Nutri Chapina full platform (plan dated 2026-11-25)

Source plan: `Nutri_Chapina_Full_Implementation_Plan.zip` (not vendored here; lives with the owner).
Live production: `https://nutrichapina.com/` on AWS EC2 `i-0bc615a44196ecb51` (77.112.201.29).

| Milestone | State | Evidence / notes |
|---|---|---|
| M0 audit, staging, preservation | DONE 2026-11-25 | Repo created + pushed; live snapshot vendored; backup tarball on host; `staging.nutrichapina.com` live (own container `:staging`, own network, own cert to 2027-02-23); route inventory + ADR-001 in docs |
| M1 auth, roles, schema | DONE (staging) 2026-11-25 | API + Postgres + migrations + 8/8 tests + staging wiring; evidence `docs/M1_EVIDENCE.md`; no prod behavior change |
| M2 recipe library + menu publishing | DONE (staging) 2026-11-25 | API + migrations 004–008 + T11–T15; closeout adds validate/preview/request-changes/archive/duplicate/substitutions; evidence `docs/M2_EVIDENCE.md`; no prod behavior change |
| M3 Stripe checkout + entitlements | IN PROGRESS (mock) 2026-11-26 | Mock checkout + idempotent webhooks + manual refunds, T20–T22, 22/22 green; evidence `docs/M3_EVIDENCE.md`; no real money; needs test keys + D11 |
| M4 real customer journey | DONE (staging) 2026-11-28 | Onboarding, mock enrollment, 28-day plan, swaps, server groceries, tracking, console integration; T23–T29 + live browser E2E; evidence `docs/M4_EVIDENCE.md`; screenshots pending visible window |
| M5 booking + credits | DONE (staging) 2026-11-29 | Availability, atomic booking, lifecycle, ledger, intro; T30–T40 + live browser E2E; evidence `docs/M5_EVIDENCE.md`; screenshots pending visible window |
| M6 guided ops + messaging | DONE (staging) 2026-11-30 | Support/question threads (D08 submit-and-wait), consultation notes + shared summaries, T41–T46 + live browser E2E; evidence `docs/M6_EVIDENCE.md` |
| M6.5 integrity + UX + E2E | DONE (staging) 2026-12-01; PR #1 remediation green 2026-12-01; re-review green: API 61/61 (incl S13), Playwright 67 passed/0 failed/2 skipped-by-design (desktop EN+ES+mobile), cleanup verified (2314 rows/35 tables, zero leftovers), staging caps enforced, prod untouched. Branch `feature/m6-5-product-integrity`. P0: demo-data isolation, fail-closed mock billing, mobile auth, messaging lifecycle. P1: true progress credits, service states, landing-to-register handoff, encoding fix + S10 tests. P2: clickable overview, menu-builder productivity, consult reorg, notes history (migration 017) + quota config, S8–S9 tests. P3: Playwright suite committed (`apps/e2e/`). Evidence `docs/M6_5_EVIDENCE.md`. DB suites: **58/58 green on staging host**. Deployed to `staging.nutrichapina.com` 2026-12-01 (images rebuilt, migration 017 applied, smoke + walkthrough green); prod untouched |
| M7 grocery + retailer handoff | NOT STARTED | Blocked on D12; manual export only until then |
| M8 agentic proposals | NOT STARTED | After M2–M7 gates |

Rules: no live prices/charges/bookings without owner sign-off; demo nutrition estimates are
illustrative only and never seed approved data; EN/ES parity on every screen.
