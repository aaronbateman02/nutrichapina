# Nutri Chapina browser regression suite (M6.5, staging only)

Repeatable Playwright coverage for the customer and dietitian journeys.
All accounts are fictional (`e2e.play.*@example.test`) and removed after
every run. Screenshots accompany failures; assertions — not screenshots —
prove success.

## Prerequisites

- Staging stack running (`STAGING_BASE_URL`, default `http://localhost:8080`).
- Staging test database reachable via `E2E_DB_URL`
  (e.g. `postgres://nutri:nutri@<host>:5433/nutrichapina_test`).
  Used ONLY to mark `e2e.play.*` emails verified (staging has no SMTP)
  and to delete `e2e.play.*` rows afterwards.
- Dietitian journey additionally needs a seeded staging staffer:
  `E2E_STAFF_EMAIL` + `E2E_STAFF_PASSWORD` (dietitian role).
- `ALLOW_MOCK_BILLING=true` on staging; production is never touched.

## Run

```sh
cd apps/e2e
npm install
npx playwright install chromium
npm test                    # all three files, desktop EN + ES + mobile
npm run test:customer
npm run test:dietitian
npm run test:negative
```

## Coverage

**Customer** (`tests/customer.journey.spec.ts`): register → verify →
login → onboarding (resumable, consent-gated) → empty plan states →
no fictional records while authenticated → logout isolation →
second-customer login shows none of the first customer's data.

Full purchase → plan → grocery → booking flows run against the mock
checkout and dietitian assignment; see the file header for the staged
order and the API markers asserted at each step.

**Dietitian** (`tests/dietitian.journey.spec.ts`): overview counts match
detail views (click-through), message drafts survive refresh, menu
builder productivity controls present, notes save/share flow.

**Negative** (`tests/negative.spec.ts`): no-plan customer, expired
session, second-customer isolation, staff permission boundaries, empty
message collection (loaded-empty, no fetch loop), duplicate mock
payment events, mobile (320px) account navigation.

## Fixtures & cleanup

- `helpers/db.ts`: `tag()` mints deterministic fictional addresses,
  `apiRegister()` registers + verifies, `verifyEmail()` flips the
  staging flag, `cleanAll()` deletes every `e2e.play.*` row (and
  `E2E %` programs) in dependency order. `afterAll` in each file calls
  it, so reruns never collide.
- Screenshots/traces are kept `only-on-failure` / `retain-on-failure`
  under `test-results/` (gitignored).

## CI

No browser CI is wired yet (staging-gated secrets + DB). To enable:
add a workflow that starts the staging compose, sets the three env
vars above, and runs `npm test` from `apps/e2e`.
