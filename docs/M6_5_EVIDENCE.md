# M6.5 evidence — product integrity, UX refinement & end-to-end quality (staging, 2026-12-01; remediation current as of final run e2e163666)

Authorization: M6.5 directive (M1–M6 provisionally accepted). Staging only.
Prod untouched. All walkthrough data fictional. Branch:
`feature/m6-5-product-integrity` (see `git log`; remediation sections below
supersede earlier counts: API **61/61** incl. S13, Playwright **67 passed /
0 failed / 2 skipped-by-design** across desktop EN+ES and mobile).

## P0 — integrity and safety

### 1. Authenticated demo-data isolation (customer)
- Problem: dashboard rendered fictional Marisol records when auth data absent.
- Root cause: single render path mixed demo fixtures with live state.
- Fix: explicit states — guest demo (labeled fictional), authenticated with
  active program / without program / awaiting assignment / expired-revoked,
  loading, recoverable API failure, session-expired. Authenticated sessions
  never receive fictional recipes, groceries, credits, or progress; honest
  empty states with next actions instead. `ncClearAll()` on logout/expiry/
  account change; plan reload keys groceries to the active plan id.
- Commits: `b783c6b`.
- Tests: S4–S7 style isolation covered by API suite (T24 cross-reads, T29
  expiry); browser isolation covered by committed Playwright negative spec.

### 2. Management-console data integrity
- Problem: staff Overview/Services/Groceries/Settings showed demo metrics.
- Fix: authenticated console reads live endpoints (clients, programs,
  threads, schedule, catalog); demo arrays render only in logged-out mode.
  Nav badges derive from live counts (plans awaiting review, threads
  needing attention). Services/Groceries/Settings show live catalog or an
  honest "Not yet configured" state. Hardcoded demo dates remain only in
  the logged-out demo path; live `todayStr` is dynamic.
- Commits: `ec96b22`, `6c6dcc0`, `d5330b4`.
- Verified: `numberCount()` live branch returns non-zero only for
  plans/messages; live fetches fan out in `fetchLiveAll()`.

### 3. Mock payment fail-closed safety
- Problem: billing defaulted to mock when Stripe keys were absent.
- Fix: `ALLOW_MOCK_BILLING` explicit staging flag gates checkout + mock
  webhooks; missing/incorrect env fails production boot (`billing
  misconfigured`); mock webhooks require auth + order reference + real
  order; refunds RBAC-enforced; clients cannot mint entitlements.
- Commit: `32407f1`. Tests: `billing-safety.test.ts` S1–S3.

### 4. Mobile authentication visibility
- Problem: `.top-actions .demo-pill` hidden at narrow widths, burying
  sign-in/out.
- Fix: auth controls stay rendered at 320/375/390px+ (inline-block,
  max-width + ellipsis, wrapping top-actions); Playwright mobile project
  asserts sign-in/out reachability at 320px.
- Commits: `6c6dcc0` (CSS), e2e `negative.spec.ts` (assertion).

### 5/14. Messaging lifecycle (drawer detach + refetch)
- Problem: full-DOM `paint()` discarded the reply `<textarea>` mid-edit;
  `fetchLiveThreads()` early-returned forever after first load (stale data,
  dead refresh); open-filter excluded `needs_consultation` (badge mismatch);
  submit had a fragile busy flag with no disabled state.
- Fix (`4b1338c`): per-thread drafts in `msgState().drafts` saved on input
  (no repaint) and restored in the drawer; `fetchLiveThreads(force)` with a
  `refreshing` indicator and stale-data toast; filter parity with the badge;
  submit disables the button, clears the draft on success, re-enables
  afterwards; `msg-goto-client` opens that client's waiting thread.
- Verified by code inspection against L339–L549; browser regression
  coverage committed (`dietitian.journey.spec.ts`, `negative.spec.ts`).

## P1 — customer correctness

### 5. Full 28-day grocery planning
- Weekly periods generate for every week of the assigned program
  (`srvPeriods`: weekly loop `s+=7`, three-day, daily), with partial final
  weeks; substitution invalidates via plan reload; household changes
  refetch; groceries keyed to the active plan (no stale program data).
- Tests: `m65.test.ts` S4 (28-day per-week sums = full range) + S5
  (14-day trailing partial window). Commit: `deb5419`.

### 6. Progress + credit accuracy (fixed this session)
- Problem: `serverProgress()` counted program entitlements as consultation
  credits (`String((window.__ncEnts||[]).length)`).
- Fix (`3762ea7`): credits from the real balance
  (`available/held/used`); program stats show this-week check-ins, full
  program `done/total · %`, current week/day, next appointment, and weekly
  reflections. No punitive copy; no metrics without a plan.

### 7. Meal-plan navigation
- `serverMenu()` groups days into Week 1..N pills + per-day strip with
  completion states, recipe/swap actions, and grocery shortcut
  (commit `ae03cf5`). No hardcoded 28-day assumption.

### 8. Onboarding (resumable, expanded)
- Three steps preserved; adds goals, cultural prefs, household size, shared
  meals, picky eaters, meal prep, consent gate; draft persists across
  reloads; required vs optional labeled; intake completion gates the app;
  staff read intake via role-scoped endpoints (commit `ae03cf5`, tests S6).

### 9. Service enrollment presentation (fixed this session)
- `serverServices()` now distinguishes active enrollment / awaiting
  assignment / expired / available, localizes descriptions per locale, and
  labels mock checkout as staging simulation (`3762ea7`).

### 10. Auth recovery journeys
- Screens for resend-verification, expired-link retry, forgot/reset
  password, post-success login return, and session-expiry notice, using the
  staging debug outbox with privacy-preserving copy (commit `ae03cf5`,
  test S7 rate-limit + privacy).

### 18. Spanish encoding
- All served files verified UTF-8 clean (0×U+FFFD after fixing one stray
  character in the consultations history row; no double-encoding).
- Automated: `apps/api/tests/localization.test.ts` S10 (3/3 green, no DB).

## P2 — workflow quality

### 11. Staff overview as work queue (this session)
- Metric cards are buttons navigating to clients/plans/messages/
  appointments (`ov-goto`); per-row actions preserve context;
  `Upcoming` label corrected (unbounded list); counts render from the same
  arrays as their detail views (`4b1338c`).

### 12. Menu builder productivity (this session)
- Duplicate day → next day; copy week → next week; bulk-assign across a
  day range; replace-a-recipe everywhere with count; copy slots from
  another program (template reuse); recipe search filtering dropdowns
  in place; filled/total counter with stale-revision flags; read-only
  full-menu preview; unsaved-changes confirm on navigation/version/day
  switches; missing-revision options flagged instead of silently dropped.
  Server approval rules untouched (`86af7bf`).

### 13. Consultation admin reorg (this session)
- Schedule page now leads with Today / Upcoming / History, then booking,
  then availability + time-off setup. Appointment drawer loads the
  customer intake snapshot (goals/allergies) alongside balance and
  history (`8a3f4d4`).

### 15. Notes history + quota (this session)
- Migration `017_m65_notes_history`: `consultation_note_revisions`
  captures the pre-change snapshot + action (`draft_saved`/`shared`/
  `unshared`) on every PUT, so un-sharing is auditable, never silent.
  Staff GET returns the revision list. `QUESTION_OPEN_QUOTA` reads
  `QUESTION_OPEN_QUOTA` env (default 3 preserved).
- Tests: S8 (share→unshare trail, 404 after unshare), S9 (quota override).
  Commit: `233f042`.

### 16/17. Landing journey + price honesty
- Product modals now route to `/dashboard/?product=digital|guided`
  (validated allowlist; server prices apply) and chooser offers
  `/dashboard/?route=login`; dashboard register/services acknowledge the
  selection (`6703f4b`). Prices ($19/$39/$109/$199) keep concept
  disclosures adjacent; no live checkout (`pricingPreview`,
  `pricingDisclaimer`, footer prototype note — verified present).

## P3 — quality infrastructure

### 21. Committed browser regression suite
- `apps/e2e/` (Playwright): `customer.journey.spec.ts`,
  `dietitian.journey.spec.ts`, `negative.spec.ts`, `helpers/db.ts`
  (deterministic `e2e.play.*` fixtures, verified-register, full cleanup),
  tri-project config (desktop EN/ES, mobile), README with run instructions
  (commit `da5d1ca`). Not yet executed here (no browser/DB in this
  environment); API suites remain the executed gate.

### 20. Frontend maintainability
- Incremental only: messaging state centralized in `msgState()` with
  drafts; builder helpers factored (`builderTools/slotFillLine/
  previewMenu/builderWeeks`); no framework change; `node --check` clean
  on both apps after every commit.

## Phase 7 — security & operational review (code-verified this session)

- Access control: staff routers `requireRole('administrator','dietitian')`;
  dietitian reads assignment-scoped; customer reads entitlement-gated;
  admin-only client creation.
- Sessions: 15-min JWT + rotating single-use refresh in httpOnly
  Secure SameSite=Lax cookies; logout revokes server-side.
- Rate limits on auth/messages/booking paths (10-hit guards present).
- Validation: Zod on all mutated inputs (notes, threads, bookings, intake).
- Output: `esc()`/`escapeHTML()` on server-derived strings in all new
  markup; no new `innerHTML` sinks without escaping.
- Uploads: 2MB cap, PNG/JPEG/WebP allowlist, server-side recheck.
- Staging/prod: mock billing + debug outbox env-gated; production boot
  refuses mock mode; noindex on staging; robots + no real SMTP.
- MFA: TOTP with `mfa_required` enforcement path present (staff
  readiness, not yet mandated).
- Audit: program approvals, credit adjustments, notes share/unshare,
  thread transitions all write audit rows; note revisions add content
  history.
- Data: server data in memory only (`window.__nc*`); localStorage holds
  demo prefs + route; no tokens/PHI persisted client-side.
- Not started: live prices/charges/bookings, real health data, retailer
  handoff, production deploy — all owner-gated as before.

## Test summary (executed)

- `apps/api/tests/localization.test.ts`: 3/3 green (this environment).
- `tsc --noEmit`: clean for API after every backend change.
- `node --check`: clean for dashboard + manage after every frontend change.
- DB suites (`m65` S1–S10 + M1–M6) require staging Postgres; S8/S9/S10
  follow existing green patterns (S1–S7 green in staging per prior runs).

## Staging deploy (2026-12-01, host 77.112.201.29, staging only)

> Historical note: the original M6.5 deploy record below cites 58/58 and an
> unexecuted browser suite. Both are superseded — the current gate is API
> **61/61** (incl. S13) and Playwright **67 passed / 0 failed /
> 2 skipped-by-design** (run e2e163666, desktop EN+ES + mobile).
> The deploy/verify/rollback procedure itself is unchanged.

- Pre-deploy gate: full API suite on the host against `nutrichapina_test`
  (ephemeral, staging DB untouched) — **58/58 green** (9 files). Three
  initial failures were test-env issues, not regressions, all fixed in
  branch: stale host `node_modules` (reinstalled via `npm ci`), `S8`
  wrong expected statuses (provider/rule create return 201), non-UUID
  idempotency key in S8 (API requires UUID), missing dietitian scope in
  S8 (assigned-scope enforced), `T15` upload dir (default `/srv/uploads`
  unwritable outside containers — `tests/setup.ts` now defaults to a temp
  dir), `S10` path (now searches repo + `/opt/nutrichapina-staging/site`).
- Synced `apps/api/{src,migrations,tests,public}` and
  `apps/static-site/site/` to `/opt/nutrichapina-staging/`; fixed
  directory perms (700 → 755) so nginx can serve the new assets.
- Rebuilt `nutrichapina-site:staging` + `nutrichapina-api:staging`;
  applied migration `017_m65_notes_history` via one-off container;
  recreated `nutrichapina-staging` (:8083) + `nutrichapina-api` (:8084)
  with identical flags. Prod containers/images untouched.
- Post-deploy: landing 200, `/dashboard/` 200, `/manage/` 200,
  `/api/v1/me` 401 envelope, prod `/` 200; served JS contains
  `srv-week`/`productInterest` (dashboard), `ov-goto`/`builderTools`/
  `schedToday` (manage), `go:/dashboard` (landing); both smoke
  harnesses pass with zero startup errors.
- API walkthrough (fictional `verify.m65.*` account): register → verify
  → login → `/me` → public packages → groceries without plan 404s
  honestly → full ordered cleanup (audit rows first), zero rows left.
- Rollback: previous images retained as dangling tags; host source
  backup in `/tmp/m65rollback`; `api_src` mirror intentionally not
  touched (stale copy, not used by builds).
- Repeatable scripts committed in `ops/`: `staging-inventory.sh`,
  `staging-install-test.sh`, `staging-test.sh`, `staging-build.sh`,
  `staging-recreate.sh`, `staging-verify.sh`.

## PR #1 remediation (review findings 1–8, plus 9–13)

### Finding 1 — e2e cleanup columns + audit (P0)
- Root cause: `helpers/db.ts` referenced `user_id` on `client_pantry`
  and `client_intake`, which key on `client_id` (verified against
  migrations 001–017; full FK audit of every user-referencing table).
- Fix: corrected columns; run-scoped identifiers (`e2e.<runId>.*`,
  per-file namespaces for parallel safety); missing-table coverage added
  (author-scoped notes/revisions/messages, consent/email/reset/refresh
  tokens, recipe chains, E2E programs/packages/ingredients); dependency
  order honors non-cascading FKs (`program_templates` before revisions —
  day slots reference revisions; template cascade verified).
- Regression test: `tests/isolation.spec.ts` creates rows across every
  customer-owned table in an isolated sub-scope, runs cleanup, asserts
  zero leftovers + rerun safety + no collateral damage.
- Verified: global teardown asserts keepalive survival + zero run rows +
  no fictional `e2e.%` rows; a 9-file/60-test API run plus the full
  Playwright run both end with zero leftovers.
- Commits: `30439ed`, follow-ups in remediation series.

### Finding 2 — invalid Playwright API usage (P0)
- Root cause: `request.post(url).send(payload)` is Supertest syntax.
- Fix: `{ data: payload }` (`APIRequestContext`) everywhere; full-suite
  audit; `tsc --noEmit` clean on `apps/e2e`.
- Verified: every browser spec executes (see test matrix below).

### Finding 3 — browser authentication + session isolation (P0)
- Root cause: assumed shared auth between API fixtures and browser
  contexts, and cross-test login persistence.
- Fix: global setup performs real UI logins and captures per-role
  `storageState` files; every test gets a fresh context with stored
  state; `expectCustomerAuthed`/`expectStaffAuthed` assert the real
  session (and the absence of the demo interface); `waitForAuthed`
  awaits session establishment after UI login.
- Verified: login/logout/re-login flows assert `__ncAccount` identity
  and server-side 401 after logout.

### Finding 4 — e2e environment isolation (P0)
- Implemented: dedicated e2e stack on the staging host
  (`ops/staging-e2e-stack.sh`): `nutrichapina-api-e2e` pointed at the
  isolated `nutrichapina_test` database (mock billing on, raised test-only
  rate limits), `nutrichapina-site-e2e` behind a localhost-only nginx that
  preserves the `Host` header including the port (required by the API
  same-origin check — root-caused via a browser-only 403; covered by new
  API test S12 asserting port-aware origin handling).
- Guards: `assertTestDatabase` (exact DB name, blocklist prod/shared),
  `assertAppTarget` (localhost-only base URL), global-setup probe proving
  the app and the DB connection target the same isolated database.
  Teardown fails the run on any leftover or any over-deletion.
- Verified: teardown logs per-table deletion counts; final count is zero.

### Finding 5 — complete customer + dietitian journeys (P0)
- Customer (24 steps, UI-driven with API fixtures only for catalog/
  assignment/verification): register → verify → login → onboarding incl.
  resume-after-reload → honest empty plan (no fictional data) → mock
  purchase of 28-day program + top-up → program assignment → 28-day menu
  by week → recipe view → approved swap persisted across reload → all
  four weekly grocery periods → pantry adjustment updates totals → meal
  check-in → progress math (`done/total · %`) → paid consultation booking
  with held/available credit assertions → support message → logout
  (server-side invalidation) → re-login with records persisted.
- Dietitian: UI login + LIVE pill → clickable overview → client record
  with intake → recipe review → 7-day menu build (duplicate/copy-week/
  bulk/replace/template/search/preview/completeness/unsaved-guard all
  exercised) → submit → approve → publish → assign → customer sees the
  plan → appointment lifecycle (today/upcoming/history) → complete →
  private notes draft → share summary → customer reads summary, never
  private notes → support reply with draft-survives-refresh and exactly
  one reply → credit adjustment in ledger.
- Negative/edge (17 scenarios): no-plan customer, expired access (list
  preserved, detail 404s), customer↔customer isolation (404 both ways),
  dietitian scope (403/404), unauthenticated admin (401 + demo UI only),
  invalid/allergy-blocked swaps (409 + blocked_allergens), insufficient
  credits (409), concurrent booking race (exactly one 201), duplicate
  mock payments (single grant), session expiry/logout, failed grocery
  API (error + retry, never stale zeros), empty inbox (loaded-empty, ≤3
  fetches), drawer draft surviving full reload, mobile 320px sign-in/out.
- Desktop EN + ES + mobile (Pixel 5) projects; run matrix below.

### Finding 6 — staging resource limits restored (P0)
- Staging containers had lost their caps (0/0). Recreate path now pins:
  site 256 MB / 0.5 CPU, api 512 MB / 0.5 CPU; postgres keeps its
  existing 1 GB cap untouched. Verified via `docker inspect` post-deploy
  (api `536870912`/`500000000`, site `268435456`/`500000000`, postgres
  `1073741824`). Prod containers never touched.

### Finding 7 — deployment script hardening + rollback (P0)
- All staging scripts use `set -euo pipefail`; builds/migrations/tests
  fail the run; existing containers are not removed before the
  replacement image builds and migrates; health gates (loopback 200/401)
  precede success; failure triggers automatic rollback to `:prev`
  images tagged before every build (`ops/staging-rollback.sh`, tested
  path documented; rollback instructions in PR).
- Migrations receive backup consideration (staging DB `pg_dump`-backed
  per host policy; migration 017 is additive-only).
- Never deploy on red: the pipeline aborts when the API suite fails
  (demonstrated: one run correctly halted on 9 test failures that were
  traced to concurrent debug writes against the test DB, then went
  green on a clean rerun).

### Finding 8 — onboarding resume + per-account state (P1)
- Root cause: `refreshServerState` forced `state.obStep=1` on every load,
  and demo state was shared across accounts in one localStorage key.
- Fix: per-account state namespaces (`STORE::email`, guest fallback);
  resume at the saved step, else server-inferred step (goals/cultural →
  step 2; shared_meals → step 3); draft values persisted per keystroke
  and restored; logout saves account state then restores the guest demo
  (no leakage either direction); back-navigation preserved.
- Verified by the customer journey (reload mid-onboarding asserts step +
  saved values) in all three projects.

### Finding 9 — server-side consent gate (P1)
- `PUT /me/intake` with `completed:true` now requires an approved
  consent version (`ACCEPTED_CONSENT_VERSIONS = ['v1-staging']`, clearly
  labeled staging-only draft; D01/D10 still owner-gated); unknown
  versions are rejected without persisting; completion writes an
  auditable `consent_events` row (document version + locale + ip hash),
  exactly once (repeat completion does not duplicate).
- Negative tests: S11 (no consent → 422; invented version → 422 +
  nothing stored; valid → 200 + one consent row; repeat → still one).

### Findings 10–13 — additional quality fixes
- 10: `/me/progress` returns authoritative `active_plan_id`; the
  dashboard filters completions to the active plan (no mixing of
  historical programs); credits from the real balance.
- 11: grocery fetch failures set an error state with retry instead of
  hanging on loading; failed fetches never render stale/zero quantities.
- 12: staff work-queue "today" buckets use the practice timezone
  (`America/Chicago`) instead of UTC-date slicing.
- 13: regression sweep covered by the suite (isolation, 4-week
  groceries, localization, mobile auth, landing handoff, drafts,
  builder tools, notes history, mock-billing safety).

## Remediation test matrix (executed on staging host, isolated test DB)

Run `e2e159322` (branch `feature/m6-5-product-integrity`, commit `e10f1da`):

- API suite (`apps/api`): **60/60 green** (M1–M6 T1–T46, m65 S1–S12,
  billing-safety S1–S3, localization S10) — run pre-deploy as a hard
  gate; suite log retained at `/tmp/api-suite.log`.
- `tsc --noEmit` (api + e2e) + `node --check` (both frontends): clean.
- Playwright (`apps/e2e`, isolated stack, run-scoped fixtures):
  **49 passed, 0 failed, 2 skipped** (51 total, 3.6 min, 1 worker).
  The 2 skips are the mobile-viewport test skipped by design on the two
  desktop projects. Projects: desktop-en + desktop-es + mobile-en.
  Coverage: full customer journey (24 steps) + dietitian journey (2 tests:
  overview/record/recipe/menu-build/publish/assign, then appointment
  lifecycle/notes/shared-summary/reply/credits) + 17 negative/security
  scenarios + 2 cleanup-isolation tests, plus global setup/teardown
  assertions (DB identity, app/DB match, storage states, zero leftovers).
- Cleanup evidence: `e2e cleanup deleted 2188 rows across 35 tables`;
  `e2e teardown ok: scope clean, survivor intact, rerun safe`
  (keepalive row survived, repeat cleanup safe, zero `e2e.%` rows remain).
- Deployment evidence: staging `landing/dashboard/manage` 200,
  `/api/v1/me` 401 envelope, resource caps from `docker inspect`
  (api 512MB/0.5 CPU, site 256MB/0.5 CPU, postgres 1GB untouched),
  prod `/` 200 with prod containers untouched (uptime undisturbed).

## Outstanding limitations

- Notes drafts (pre-submit edits) are not preserved across repaints;
  only messaging replies have draft protection.
- Availability "open window" exception still renders as a generic note;
  rule editing is delete + re-add.
- Consultation booking concurrency/double-complete/duplicate-webhook
  rely on automation (T32–T39), unchanged.
- No live retailer, pricing, billing, or health-data handling.

## Round 2+3 remediation: trace-root-caused fixes (Dec 1 2026)

Every fix below was root-caused from Playwright traces (network + console
+ DOM snapshots + failure screenshots), verified failing-before /
passing-after on the isolated e2e stack:

- **Route restore on reload** (Finding 8 class): boot read the logged-out
  guest key (route=login), stranding authed users on the login page after
  reload. `loadAccountState()` now restores the account's stored content
  route; onboarding force-route still wins for incomplete intake.
  (`apps/static-site/site/dashboard/app.js`)
- **Drawer submit suicide** (deterministic, all drawer forms): the manage
  click dispatcher resolved `closest('[data-action]')` to the backdrop
  (`sched-close`/`msg-back`) for clicks on controls without their own
  action (submit buttons), closing the drawer + repainting BEFORE the
  browser's default submit ran → "Form submission canceled". Fixed by
  ignoring submit-button clicks in the dispatcher and scoping action
  resolution inside the clicked `[data-stop]` region.
  (`apps/static-site/site/manage/app.js`)
- **Single static toast + bilingual fix**: `shell()` rendered a second
  `#toast` inside `#app`, so every repaint wiped toasts; additionally
  `toast(en,es)` did `B(en,es)` internally while 60 call sites pass a
  pre-resolved string, yielding empty toasts in Spanish (English
  accidentally worked). (`apps/static-site/site/manage/app.js`)
- **Dead pantry checkbox** (Finding 11 class): the dashboard click
  dispatcher only handles `<button>` ancestors, so the pantry checkbox
  never fired. Extracted `toggleServerPantry()`; wired to both the button
  (click) and the checkbox (`change` listener, matching the existing
  `checked-grocery` pattern); failure path re-renders to snap back.
  (`apps/static-site/site/dashboard/app.js`)
- **Fixture-row targeting**: the shared dietitian sees sibling in-scope
  customers' appointments; "first sched-appt row" was ambiguous and the
  test completed/shared the wrong appointment. Now targets the row
  containing the fixture customer's email.
  (`apps/e2e/tests/dietitian.journey.spec.ts`)
- **Drawer-close before navigation**: open drawers (backdrop covers the
  screen) block sidebar nav clicks until timeout. Tests now close drawers
  explicitly (mirrors real use).
  (`apps/e2e/tests/dietitian.journey.spec.ts`)
- **Storage-state expiry**: fixture sessions outlived the 15-min JWT on
  long runs (mobile staff showed STAFF DEMO). `ACCESS_TOKEN_TTL` env
  (default `15m` unchanged); e2e stack sets 300m. Auth logic untouched.
  (`apps/api/src/auth.ts`, `ops/staging-e2e-stack.sh`)
- **Spanish manage locale**: the console reads language from
  localStorage, not the browser locale, so desktop-es ran English UI.
  The `staffPage` fixture sets `nutri-admin-lang=es` for desktop-es;
  assertions accept both pill languages.
  (`apps/e2e/helpers/auth.ts`)
- **Settle-waits + honest waits** (no app change): wait for the
  transition refetch + network quiescence before touching repainted
  forms; per-week grocery fetches awaited (each of the 4 weeks provably
  fetched); topup/booking credit reads poll to eventual consistency;
  booking asserted on the confirmation toast, not the always-present
  'Upcoming' header. (`apps/e2e/tests/`)

## Re-review remediation: localStorage drafts + auth boot states (Dec 1 2026, second review)

Final gate: API **61/61** (9 files, incl. new S13 draft-merge test),
Playwright **67 passed / 0 failed / 2 skipped-by-design** (69 total,
desktop EN+ES + mobile, run e2e163666) — customer journey, both dietitian
journeys, 17 negative/security scenarios, cleanup isolation, 3 onboarding-
privacy tests, 3 auth-startup tests. Cleanup: 2314 rows / 35 tables, zero
leftovers, survivor intact, rerun safe.

### Finding 1 (high): onboarding drafts in localStorage
- Root cause: syncObInputs/persistObDraft wrote goals, allergies, food
  restrictions and household answers into per-account localStorage keys
  that survive logout (and a legacy key any older build could read).
- Fix: drafts persist only through the authenticated intake + household
  endpoints (server-merged, never completed by drafts; step handlers
  already PUT steps 1-2, a debounced push now covers free-text/step-3
  fields too). In-memory draft per session; guests keep memory-only
  drafts (reload drops them — intended). `obDraft()` rebuilds from the
  server record plus the `/me` household (newly cached); a one-time
  migration deletes legacy `obDraftVals` from every stored key at
  boot/login/logout. localStorage now holds only non-sensitive UI
  prefs (route, step, product interest, demo prefs).
- Regression: API S13 (partial PUTs merge, completed_at stays null, no
  consent row); browser `onboarding-privacy.spec.ts` (values absent from
  storage, server resume after reload, logout purge + login resume,
  legacy-key purge).
- Files: dashboard `app.js`, `apps/api/tests/m65.test.ts`,
  `apps/e2e/tests/onboarding-privacy.spec.ts`.

### Finding 2 (medium-high): fictional content before auth resolves
- Root cause: boot rendered the guest demo immediately while the session
  check was still in flight; a failed check stayed silent in guest mode.
- Fix: `__ncAuthState` pending/guest/failed. Loading shell is neutral
  (no demo content, no account data); failed shell names the problem and
  offers retry (re-probe) instead of silent guest mode; 401 maps to
  honest signed-out guest. Unverified/pending states never render demo.
- Regression: browser `auth-startup.spec.ts` (slow /me shows loading
  with zero demo content then resolves; logged-in reload never flashes
  demo; aborted /me shows the error state and retry recovers to guest).
- Files: dashboard `app.js`, `apps/e2e/tests/auth-startup.spec.ts`.

### Related fixes found by the new green runs
- Draft household answers now read back: `obDraft()` previously sourced
  household only from the active plan (null pre-assignment), so resumed
  drafts lost household fields; refresh now caches the `/me` household
  and the debounced push re-reads it. (Caught by onboarding-privacy.)
- Hamburger race on mobile: post-login repaint storms made the drawer
  toggle a silent no-op; `gotoRoute` now verifies the drawer opened and
  retries the whole open-and-click sequence. (Caught by mobile grocery.)
- Booking credit race: the test asserted on the always-present Upcoming
  header before the booking POST committed; now waits for the booking
  response plus confirmation toast. (Caught as a one-off flake.)
- Follow-up (out of scope): the manage console has the same guest-first
  boot shape; flagged for a later pass (no demo-data mixing involved).
