# M4 evidence — complete customer journey (staging, 2026-11-28)

Authorization: owner directive 2026-11-28 (M3 mock accepted, no real Stripe work).
Staging only. Prod untouched. All walkthrough data fictional and removed after.

## Migrations
- 013_m4_customer: `client_intake` (goals/likes/dislikes/**allergies[]**/cultural/household
  notes), `client_pantry` (ingredient-linked, qty ≥ 0), `meal_completions`
  (unique per client/plan/day/slot), `habit_reflections` (mood + free text, unscored).

## API (all covered by T23–T29, 29/29 green full suite)
- Intake: `GET/PUT /me/intake` (validation, allergy normalization, audit).
- Swaps: `POST /me/plans/:id/meals/swap` — published-only, allergy-screened with
  named `blocked_allergens`, ownership-checked, plan event recorded.
- Groceries: `GET /me/groceries?from_day&to_day` — household dinner scaling,
  pantry subtraction with unit conversions (flagged `unconverted` when no mapping,
  never silently wrong), category grouping; `GET/PUT /me/pantry` (replace-all,
  unknown ids rejected).
- Tracking: `POST/DELETE /me/completions` (idempotent), `GET /me/progress`,
  `POST /me/reflections` (weekly upsert, mood enum).
- Discovery: `GET /me/recipes` (published titles for the swap picker; detail stays
  assignment-gated), `GET /public/packages` (published catalog, no auth).
- Staff slices (assigned-scope enforced): `GET /staff/clients/:id/{intake,plans,progress}`.
- **Access model (new): program_access entitlement gates plan + recipe reads.**
  Staff assignment grants open-ended access (`source_order_id` NULL — that column
  is FK-bound to orders; purchase grants carry the order id). Expired
  (`valid_to` past) or revoked access reads 404 without deleting history (T29).
- Suite hardening: Vitest runs `--pool=forks --minWorkers=1 --maxWorkers=1`
  (`package.json`) because parallel files sharing one test DB flaked via
  competing `DROP SCHEMA`s. Login limit env-overridable for tests
  (`AUTH_LOGIN_RATE_MAX`); production default unchanged.

## Dashboards (both deployed to staging)
- Customer: login/register views, 3-step onboarding (goals → household/kitchen →
  foods/allergies, progressive saves), services with package cards + mock checkout
  + simulate-payment, 28-day plan with per-meal check-in + swap picker,
  server groceries with cadence periods + pantry toggles + copy, progress with
  counts + weekly reflections, server preferences (household + intake editors),
  sign out. Demo (logged-out) mode byte-for-byte untouched.
- Console: client drawer gained intake/enrollments/tracking sections; program
  builder assigns to customers (used live in E2E).
- Smoke harnesses: `startup.smoke.cjs` in both apps; drawer layout asserted
  programmatically earlier; key API + UI markers grepped post-deploy.

## Live browser E2E (real Chromium, staging, fictional accounts)
Register (UI) → SQL-verify (no SMTP in staging) → login (UI) → onboarding
3 steps (UI) → intake persisted (DB-verified) → services (4 packages render) →
mock purchase + simulate payment (UI) → entitlement active → dietitian assigns
7-day program (API) → plan renders 21 meals → recipe modal (ingredients, steps,
nutrition) → swap lunch to 2nd recipe (UI, persisted) → groceries aggregated with
household scaling → pantry toggle zeroes a line → meal check-in → progress shows
count + saved reflection → logout (session revoked) → reload restores session,
plan and progress → Spanish pass (nav, plan, recipe modal with ES steps) →
/manage as dietitian (sees only 2 assigned clients) → client record shows intake,
enrollment (21 meals), tracking → assign program to 2nd customer via UI
(DB-verified). Console had zero JS errors throughout (only the expected
anonymous 401 probe).
- Isolation + expiry/cancel: API-tested (T24 cross-reads 404/403, T29).
- Screenshots: NOT captured — desktop window never visible to the capture tool.
  DOM-state assertions above stand in; recapture on request with the app open.

## Cleanup
`ops/e2e-m4-cleanup.sql` removed every walkthrough row (users, plans, meals,
completions, pantry, intake, orders, entitlements, ledger, recipes, ingredients,
programs, audit): all counts zero after. Pre-existing staging records intact.

## Staging seeds (documented, never migrations)
- `ops/seed-packages.sql`: 4 published test packages mirroring owner homepage
  rates ($19 / $39-mo / $109 / $199). Applied once; catalog edits belong to the
  future admin editor.
- E2E fixtures were API/SQL-created and fully cleaned (see above).

## Known limitations / M5 deps
- Consultations page still demo (booking arrives in M5); credits display only.
- No retailer handoff (manual export copy only, stated in UI).
- Demo (logged-out) mode intentionally unchanged and fictional.
- Expired/canceled policy = entitlement-gated reads (configured test policy);
  owner may refine grace/renewal rules under D05 later.
- Guided-service messaging/notes are M6; agentic proposals M8.
