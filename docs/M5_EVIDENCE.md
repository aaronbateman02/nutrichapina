# M5 evidence — consultation scheduling + credit management (staging, 2026-11-29)

Authorization: owner directive (M4 provisionally accepted, M5 authorized).
Staging only. Prod untouched. All walkthrough data fictional and removed after.

## Migrations
- 014_m5_scheduling: `availability_rules` (weekly windows, slot/buffer minutes),
  `availability_exceptions` (blocked days / one-off open windows),
  appointment lifecycle columns (`hold_id`, `idempotency_key` UNIQUE,
  `rescheduled_from`, `cancel_reason`, `completed_at`), `notifications`
  (staging outbox rows, EN/ES templates in code). Provider tz/display columns.

## API (T30–T40, 40/40 green full suite m1–m5)
- Staff: provider ensure, rule/exception CRUD (ownership-scoped),
  appointment list/detail (assigned-scope, client context + balance + history),
  book-on-behalf, transition, reschedule, ledger view, credit adjust (audited).
- Customer: provider list, slot search, credits+intro status, my appointments,
  book (idempotency key), cancel/reschedule own upcoming, notifications.
- Core guarantees: advisory-xact atomic booking, slot revalidation inside the
  lock, single-claim intro (`UPDATE ... WHERE redeemed_at IS NULL`),
  settle-once ledger (`settle:<hold>` idempotency), release-never-forfeit
  cancel policy, `id::text` webhook ownership check (fixed `text = uuid`
  parse failure found by T39).
- tz: slot math enumerates provider-tz days (UTC-day iteration mislabels
  weekday near midnight — fixed, DST unit-tested Chicago CDT/CST).
- pg DATE arrives as Date objects — normalized to YYYY-MM-DD before compare.

## Dashboards (deployed to staging)
- Customer Consultations rebuilt server-side: credit box, intro badge, provider/
  kind/duration/date-range slot finder, reserve, upcoming + cancel/reschedule,
  history, notifications. Demo logged-out view untouched.
- Manage: live schedule page (weekly windows, blocked days, book-on-behalf,
  appointment list + detail drawer with transitions/reschedule/client context),
  live credits page (balance, holds, ledger, audited adjustments).
- Smoke harnesses pass; both apps `node --check` clean.

## Live browser E2E (real Chromium, staging, fictional accounts)
1. guided (6 credits) sees 6 available · 2. dietitian adds Mon–Fri 09–17 via UI.
3. customer sees 160 real slots · 4-5. books 30-min → 1 held (5 avail).
6. books 2nd 30-min → 2 held (4 avail) · 7-8. (7 covered by automation: slot
   exclusivity) · 9-10. books 60-min → 4 held (2 avail). 11. dietitian sees 3
   appts in /manage. 12. marks 1st completed → 13. held→used once (2/3/1).
14. customer cancels 10:00 → 15. +1 released (4→ wait, +adjustment: 3 avail).
16. balance correct. 17. buys 2-credit top-up via mock checkout →
18. granted 7→9 exactly once (avail 6). 19. logout (401, no restore) + login →
20. history + balances persist. Intro: digital (0 credits) books free 15-min,
   still 0/0/0, marked redeemed. Spanish: full ES nav + credit box + booking.
- Isolation/expiry/concurrency/double-complete/duplicate-webhook: T32, T34–T36,
  T39 automation. Screenshots: NOT captured — desktop window never visible to
  the capture tool (same constraint as M4); DOM-state assertions stand in.
- Session note: both tabs share one cookie jar — staff/customer switches need
  re-login per phase (expected single-browser behavior, not an app issue).

## Cleanup
`ops/e2e-m5-cleanup.sql` removed all walkthrough rows (users, appointments,
holds, ledger, grants, intro, notifications, orders, invoices, events, audit,
availability, providers, top-up package): all counts zero. Staging catalog
restored to the 4 M4 seed packages.

## Known limitations / remaining decisions
- No-show/late-cancel forfeiture + paid-credit expiry still owner-pending:
  staging releases, never forfeits (D04–D06 open).
- Availability "open window" exception kind accepted but renders as generic
  note; rule editing is delete+re-add.
- Intro copy for ineligible (non-redeemed) customers reads "already redeemed".
- M6 messaging/professional notes not started; appointment records carry the
  ids needed (rescheduled_from, hold_id, idempotency_key).
- Screenshots pending visible window; 28-day program browser walk + revoked-
  session proof from M4 closeout: session-revocation proven (401, no restore);
  28-day browser walk still open (28-day assignment exists via API only).
