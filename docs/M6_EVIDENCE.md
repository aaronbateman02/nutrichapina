# M6 evidence — guided messaging + consultation notes (staging, 2026-11-30)

Authorization: user directive "go ahead and complete m6" (M5 closed 2026-11-29).
Staging only. Prod untouched. All walkthrough data fictional and removed after.
D08 boundary respected: product-support messaging fully two-way; nutrition Q&A
is submit-and-wait (no open chat) with a 3-open-thread quota.

## Migrations
- 015_m6_messaging: `conversations` gains topic/status (+kind/status CHECKs),
  index on (client_id, kind, status); `consultation_notes` (appointment PK,
  summary, goals[], staff-only private_notes, author, shared_at draft gate).

## API (T41–T46, 46/46 green full suite m1–m6)
- Customer: thread list/open/create (support|question), reply (support only,
  question replies 409 per D08, closed threads 409), visit summary for own
  completed+shared appointments only (no private_notes in payload).
- Staff (assigned-scope): thread list/detail, reply (auto-marks answered,
  notifies customer EN/ES), status incl. needs_consultation (notifies),
  notes PUT (completed-only 409 otherwise; share flag controls shared_at),
  notes GET (full record incl. private).
- Notifications: `message_received`, `needs_consultation` EN/ES templates.
- Customer appointments list carries `has_summary` for UI badges.

## Dashboards (deployed to staging)
- Customer: new Messages nav item (demo fallback untouched), server-backed
  thread list, thread view (mine/theirs bubbles, question explainer + book
  CTA, closed/question reply gating), new-thread form; visit-summary modal
  from consultation history. window.__ncAccount now carries id for bubbles.
- Manage: live messages page (filter, thread drawer with reply + needs-
  consultation/close/reopen + open-record), notes editor in the appointment
  drawer (summary/goals/private + share checkbox, draft vs shared label).
- Smoke harnesses pass; both apps `node --check` clean.

## Live browser E2E (real Chromium, staging, fictional accounts)
- Guided customer opens support thread via UI; dietitian replies via UI;
  customer reads reply; ES notifications verified.
- Question thread via UI (quota/quota-exceeded + 409 chat-back proven live
  and in T42); staff answers; status → needs_consultation; customer sees
  nudge + Book CTA.
- Appointment booked via UI → staff completes via UI → notes draft saved via
  UI (customer summary 404, has_summary false) → shared via UI (PUT 200) →
  customer history shows View summary → modal with summary + goals.
- Spanish pass on messages list, thread, and summary modal.
- Stale-drawer race noted: form submits against a repaint-detached node do
  nothing (no error); E2E worked around by re-opening before submit. No app
  change — operator pattern, documented here.
- Screenshots: pending visible window (capture failed: desktop window hidden
  during run). DOM-state + network assertions stand in; recapture on request.

## Cleanup
`ops/e2e-m6-cleanup.sql` removed all walkthrough rows (users, threads,
messages, notes, appointments, holds, ledger, notifications, audit,
availability, providers): all counts zero. Staging catalog untouched.

## Known limitations / remaining decisions
- Question quota (3) is a code constant; owner may set quota/channels/SLA
  under D08 later. No open nutrition chat by design.
- Notes editable only on completed appointments (visit record belongs to the
  visit); pre-visit prep notes not supported.
- Un-sharing clears shared_at (re-hide allowed); no version history on notes.
- Status machine has no answered→open regression (staff can reopen via open).
- M7 retailer handoff untouched (manual export only).
