# M6.5 evidence — product integrity, UX refinement & end-to-end quality (staging, 2026-12-01)

Authorization: M6.5 directive (M1–M6 provisionally accepted). Staging only.
Prod untouched. All walkthrough data fictional. Branch:
`feature/m6-5-product-integrity` (14 commits, SHAs below).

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

## Outstanding limitations

- Playwright suite committed but not executed (needs staging + browsers).
- Notes drafts (pre-submit edits) are not preserved across repaints;
  only messaging replies have draft protection.
- Availability "open window" exception still renders as a generic note;
  rule editing is delete + re-add.
- Consultation booking concurrency/double-complete/duplicate-webhook
  rely on automation (T32–T39), unchanged.
- No live retailer, pricing, billing, or health-data handling.
