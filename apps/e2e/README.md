# Nutri Chapina browser regression suite (M6.5, isolated test env only)

Repeatable Playwright coverage for the customer and dietitian journeys.
All accounts are fictional (`e2e.<runId>.*@example.test`, run-scoped) and
removed after every run with a verified-zero-leftover check. Screenshots
accompany failures; assertions — not screenshots — prove success.

## Safety model (read before running)

The suite FAILS CLOSED unless every guard passes:

- `STAGING_BASE_URL` must be the isolated e2e stack
  (default `http://127.0.0.1:8093`; `E2E_ALLOW_BASE=1` overrides explicitly).
  Never point it at production or the shared staging host.
- `E2E_DB_URL` must target the dedicated test database
  (`E2E_DB_NAME`, default `nutrichapina_test`); any other database name
  aborts before any destructive statement.
- Global setup proves the app and the DB connection target the SAME
  isolated database (register-through-app → row visible via direct
  connection), or the run aborts.
- Cleanup is namespaced per run (`e2e.<runId>.*`) plus per-file
  sub-namespaces for parallel safety; a keepalive row outside the cleanup
  pattern proves no over-deletion; reruns are idempotent.

## Environment

| Variable | Purpose | Default |
|---|---|---|
| `STAGING_BASE_URL` | isolated e2e stack entry | `http://127.0.0.1:8093` |
| `E2E_DB_URL` | isolated test database connection (required) | — |
| `E2E_DB_NAME` | expected database; mismatch aborts | `nutrichapina_test` |
| `E2E_RUN_ID` | run traceability (generated if absent) | `e2e<ts>` |
| `E2E_ALLOW_BASE` | bypass the localhost-only baseURL guard | unset (guard on) |
| `ALLOW_MOCK_BILLING` | staging mock checkout (test env only) | — |
| `AUTH_REGISTER_RATE_MAX` | raise reg limit for parallel tests | server default `10` |
| `AUTH_LOGIN_RATE_MAX` | raise login limit for parallel tests | server default `20` |

The e2e stack (`ops/staging-e2e-stack.sh up`) provides: `nutrichapina-api-e2e`
(pointed at `nutrichapina_test`, mock billing on, raised rate limits) +
`nutrichapina-site-e2e` (behind a localhost-only nginx that preserves the
`Host` header including the port, as the API same-origin check requires).

## Run

```sh
cd apps/e2e
npm ci
npx playwright test            # full suite: desktop EN + ES + mobile
npx playwright test tests/customer.journey.spec.ts
npx playwright test tests/dietitian.journey.spec.ts
npx playwright test tests/negative.spec.ts
npx playwright test tests/isolation.spec.ts
npx playwright test tests/onboarding-privacy.spec.ts
npx playwright test tests/auth-startup.spec.ts
```

Or on the staging host: `bash ops/staging-e2e-stack.sh up && bash ops/staging-e2e-run.sh`
(`ops/staging-pipeline.sh` runs API suite → build → deploy → verify → e2e).

## Coverage

**Customer** (`tests/customer.journey.spec.ts`, 24 steps): register (UI) →
verify → login (UI, awaited session) → onboarding incl. resume-after-reload
→ honest empty plan (never fictional) → mock purchase of 28-day program →
mock purchase of credit top-up → program assignment → assigned 28-day menu
→ recipe modal → approved swap (persisted across reload) → all four weekly
grocery periods → pantry toggle updates totals → meal check-in → progress
math (`done/total · %`) → paid consultation booking with held=1/available
check → product-support message → logout (session revoked server-side) →
re-login with records persisted.

**Dietitian** (`tests/dietitian.journey.spec.ts`): login via UI + LIVE pill
assertion → clickable overview metrics → client record with intake →
recipe review → 7-day menu build (duplicate/bulk/replace/template/search/
preview/completeness/unsaved-guard, all exercised) → submit → approve →
publish → assign to customer → customer sees the plan → appointment
lifecycle (today/upcoming/history) → complete visit → private notes draft
→ share summary → customer reads summary, never private notes → support
reply with draft-survives-refresh → exactly-one-reply check → credit
adjustment reflected in ledger.

**Negative** (`tests/negative.spec.ts`): no-plan customer, expired program
access (list preserved, detail 404s), customer-to-customer isolation
(detail 404 both ways), dietitian assignment restrictions (403/404),
unauthenticated admin access (401 + demo UI only), invalid substitutions,
allergy-blocked swaps (409 + blocked_allergens), insufficient credits (409),
concurrent booking race (exactly one 201), duplicate mock payments
(single grant), session expiration/logout invalidation, failed grocery API
(error + retry, no stale zeros), empty inbox (loaded-empty, ≤3 fetches),
drawer draft survives full reload, mobile 320px sign-in/out.

**Isolation** (`tests/isolation.spec.ts`): creates rows across every
customer-owned table in an isolated sub-scope, runs cleanup, asserts zero
leftovers + rerun safety + no collateral damage.

**Onboarding privacy** (`tests/onboarding-privacy.spec.ts`): drafts persist
through the authenticated intake/household endpoints (never localStorage);
reload and logout/login resume from the server; localStorage is asserted
clean of intake values; legacy `obDraftVals` entries are purged on boot.

**Auth startup** (`tests/auth-startup.spec.ts`): slow session check shows a
neutral loading state with no demo content, resolving into honest
signed-out or signed-in UI; unreachable check shows an explicit error with
retry instead of silent guest mode.

## Fixtures & cleanup

- `helpers/db.ts`: `tag()` mints run/file-scoped fictional addresses;
  `apiRegister()` registers + verifies (idempotent on retry);
  `cleanAll()` deletes exactly the run scope in FK dependency order and
  returns per-table counts; `scopeRowCount()` verifies; `assertTestDatabase()`
  + `assertAppTarget()` fail closed. See CLEANUP_AUDIT below.
- `helpers/auth.ts`: `expectCustomerAuthed` / `expectStaffAuthed` assert the
  real session (never the demo interface); `waitForAuthed` awaits the
  session; `gotoRoute` handles mobile navigation; storage states are captured
  once in global setup via real UI login and reused per test in fresh
  contexts.
- `setup/seed.ts`: seeds `E2E <runId>` ingredient, two published recipes,
  published 28-day program, two published packages, dietitian provider +
  weekday availability (removed in teardown by id/name).
- Global teardown: keepalive survivor proves scoping, rerun proves
  idempotency, final zero-row check fails the run on leftovers.
- Screenshots/traces are kept `only-on-failure` / `retain-on-failure`
  under `test-results/` (gitignored); `state/` (storage states, creds) is
  gitignored and never committed.

## CLEANUP_AUDIT (verified against apps/api/migrations 001–017)

`client_pantry`/`client_intake` key on `client_id` (not `user_id`);
`user_id` tables: `client_profiles`, `household_preferences`, `user_roles`,
messages `sender_id`, providers, notes/revisions `author_id`. Cascade deletes
handle: tokens, profiles, household, consent, plans/meals, pantry, intake,
completions, reflections, notifications, stripe customers, revision
contents/images/items, program slots. Explicit ordered deletes handle:
messages, conversations, notes + revisions (+ by author), appointments,
credit holds/ledger/grants/entitlements/intro, client plans/meals, orders,
payment events, invoices, audit + consent events, tokens, profiles, roles,
availability, providers, recipe revisions (via recipe_id — revision rows carry
no author column), recipes, ingredients (`E2E scope` names), program
templates (`E2E scope` names, first — day slots reference revisions without
cascade), users last. No shared catalog rows are touched; E2E packages are
removed by id.

## CI

No hosted browser CI yet (staging-gated secrets + DB). To enable: provision
the isolated e2e stack on a staging host, set the env vars above, and run
`npm test` from `apps/e2e`. `ops/staging-pipeline.sh` is the reference flow.
