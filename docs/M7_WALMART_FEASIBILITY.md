# M7-Walmart Feasibility — Add-To-Cart URL Handoff

Branch: `feature/m7-walmart-handoff` (from `feature/m7-composio-instacart`
tip; PR #1 untouched). Status: SPIKE IN PROGRESS — docs researched, live
browser verification running. No secrets involved (public docs + public
no-auth endpoint shape).

## 1. What the official docs establish (walmart.io, retrieved 2026-12-01)

Two related services; the distinction matters:

- **Add To Cart Service** (`walmart.com/sc/cart/addToCart`): "available to
  partners/publishers **whether or not [they are] onboarded onto Impact
  Radius**" — i.e. no affiliate onboarding required on paper. Format:
  `?items=<ITEMID>_<QTY>,...` (or `|`-separated legacy) and/or
  `?offers=<OFFERID>_<QTY>,...`, plus optional `storeId=` / `ap=` from the
  StoreLocator API. Failure mode: error modal, customer sent to the
  Walmart home page on proceeding to cart.
- **Consolidated Add To Cart** (`affil.walmart.com/cart/addToCart`,
  `/cart/buynow`, `+recipeIds`): "**only for publishers on Impact Radius**"
  — requires affiliate onboarding. OPD (grocery) links use ad ID 1207219
  in the `goto.walmart.com/c/...` wrapper.

Key consequence: **the item identifiers are Walmart IDs** (`ITEM_ID`,
`OFFER_ID`), not free-text names. Composio/Instacart took names and matched
server-side; Walmart's no-auth path does not. The feasibility hinge is
therefore **name → Walmart item ID resolution without an API key**, plus
verifying the endpoint actually honors requests in a real browser
(desktop + mobile, signed-out → sign-in prompt expected).

Related: the dashboard already treats Walmart as a *saved preference only*
(`storeUnlinked` copy, `unconnected` checkout gate) — this work must not
present Walmart as integrated until a handoff is proven.

## 2. Spike plan (executed; results in section 3)

- Open `walmart.com/sc/cart/addToCart?items=938038697_1,751727670_2`
  (2 item IDs taken from walmart.io's own examples) in real Chromium,
  desktop 1280px + Pixel 5 mobile. Record: HTTP status, final URL,
  rendered state (cart filled? error modal? home page? sign-in wall?),
  per-request failures, console errors, timing, screenshots.
- Repeat runs: single valid ID, unknown/invalid ID (error-path behavior),
  pipe-delimited variant.
- If the endpoint works: evaluate item-ID resolution paths (affiliate
  Product API application, StoreLocator API key needs, manual curation
  for a bounded catalog) + commercial terms for the no-auth route.
- Guardrails: no sign-in, no purchase, no personal data, synthetic
  observation only. Walmart bot mitigation may block headless/datacenter
  traffic — a block is itself a finding (record verbatim).

## 3. Execution results (real runs, Dec 2026 — read-only, no sign-in, no purchase)

Harness: Playwright Chromium (headless shell + headed window, residential
IP), doc-example IDs first, then currently-listed IDs (Great Value eggs
`421705528`, 18-ct `100966386` from Walmart's own search index).

| # | Client | Target | Result |
|---|---|---|---|
| 1 | headless | `sc/cart/addToCart?items=938038697_1,751727670_2` | HTTP 200, title "Walmart Native Checkout \| Review Order", body shows **"Unable to add to Cart / technical issue"** + 3× HTTP 412 on subresources. No redirect, no block page. |
| 2 | mobile emulation | same, 1 unit | **Bot-walled**: redirected to `/blocked`, "Robot or human? Activate and hold the button". |
| 3 | headless | product pages `/ip/938038697`, `/ip/751727670` | Both → `/blocked` hold-button challenge. Doc-example IDs not verifiable as live products this way. |
| 4 | headless | single-ID, pipe-delimited, and `affil.walmart.com` variants | All → `/blocked` challenge. Note: `affil.*` 307-redirects to `www.walmart.com/affil/cart/addToCart` (confirms the documented host chain). |
| 5 | headed window, real IDs | `sc/cart/addToCart?items=421705528_1,100966386_1` | HTTP 200, checkout shell title, **blank body + same 412s** — app bootstrap starved, no cart content rendered. |
| 6 | headed + reduced automation signals | same real IDs | `/blocked` hold-button challenge again. |

Interpretation:

- The URL scheme is real and routable: documented hosts/paths resolve,
  the checkout app shell serves with the correct title, and the affil→www
  redirect chain matches the docs. This is consistent with a live,
  supported endpoint — not a retired one (contrast Composio 410s).
- **Item adds do not complete from automated clients.** The failure modes
  ("technical issue" shell, blank shell, 412 API/resource failures,
  PerimeterX hold-button interstitials) are exactly what bot mitigation
  produces — and they vary run to run, which fingerprints/rate-limit
  gating explains better than endpoint removal does.
- Automation **cannot** distinguish "endpoint requires sign-in/store
  context" from "bot wall ate the request" here. The docs say the customer
  is forced to sign in first; an unsigned automated session is the worst
  case for both hypotheses.
- Item-ID resolution without credentials remains open: product pages and
  search are behind the same wall, so no ID catalog can be scraped this
  way. Options, in order of practicality: (a) Walmart Affiliate Product
  API (requires Impact approval — the credential this track hoped to
  avoid); (b) hand-curated IDs for a bounded staple set, refreshed
  manually; (c) nothing automated.

## Verdict: TECHNICALLY VERIFIED by human browser check (2026-12-01)

The scheme is documented and routable, and nothing observed contradicts
the docs' no-affiliate-needed claim for the `/sc/cart/addToCart` path.
A human-driven browser check (owner, normal signed-in browser) confirmed
items land in the cart from a generated link with no purchase involved.
Automation cannot reproduce this (bot-walled), so the committed Playwright
suite covers everything up to link generation; the final click-through is
human-verified, not CI-asserted.

`https://www.walmart.com/sc/cart/addToCart?items=421705528_1,100966386_1`
(Great Value eggs 12ct + 18ct — trivial, removable test items.)

**Check completed 2026-12-01 (owner, normal browser): items land in the
cart from the generated link; no purchase involved.** M7.1 (adapter +
cache) is implemented and unit/integration-tested (see below); M7.2
(customer UX) is next.

## M7.1 status: adapter + cache shipped, tested, unexposed

- `POST /api/v1/me/groceries/handoff` (auth required, retailer allowlist):
  validates period, requires the `WALMART_HANDOFF_ENABLED` server flag
  (default off everywhere, including staging), reuses the shared
  grocery computation (same servings/household/pantry/substitutions as
  the customer-visible list), resolves ingredients through
  `retailer_items` (manual, human-verified rows only), builds a
  validated HTTPS add-to-cart URL, caches per normalized request
  (24h TTL, in-memory, per-customer key), and writes an audit row.
  Failures fall back to 4xx with the grocery list itself untouched.
- Unit tests: `retailers-walmart.test.ts` (8 tests: URL building,
  pack rounding, unit conversion + flags, exclusions, budgets, URL
  validation, cache identity/isolation, disabled-by-default).
- API tests: `m7.test.ts` (7 tests: auth, flag gate, no-plan 404,
  exact-URL happy path + cache hit, pantry-change cache bust with
  quantity update, cross-customer isolation, bad inputs, audit trail).
- Full API suite with M7 included: 12 files, 85 passed (staging host,
  isolated DB copy). Migration `018_m7_retailer_items.sql` applies cleanly.
- Deliberately NOT built yet (M7.2): the dashboard Groceries button that
  calls this endpoint, manual-quantity editing against the link, staging
  demo seeding, browser coverage of the handoff UX, and the admin
  console status section. Heavier rate limiting and observability
  dashboards are M7.3.

## M7.2 status: customer UX + staff visibility, still no ordering

- Dashboard Groceries tab (signed-in only; demo mode untouched): per-item
  quantity inputs and skip checkboxes, a "Shop this list at Walmart"
  button that POSTs adjustments/exclusions to the handoff endpoint, and
  an in-page result showing the validated add-to-cart link (opens in a
  new tab; the app never navigates away) plus any unmapped items with a
  "buy separately" note. EN/ES copy throughout; nothing is ever
  purchased automatically — the customer confirms everything at Walmart.
- `GET /api/v1/staff/retailers/status` (administrator/dietitian only):
  read-only flag state + verified-mapping counts. The practice console
  Groceries page renders this as a status card and states explicitly
  that nothing is ordered or paid from the console.
- API tests grew to 10 (`m7.test.ts` T8–T10): adjustments reshape the
  cart URL (incl. cache hits on identical adjustments), excluding the
  only mapped item 422s while the grocery list stays intact, unknown
  item ids are rejected, and the staff status endpoint is role-gated.
- Browser spec `apps/e2e/tests/m7-handoff.spec.ts` (isolated test stack,
  flag on, test DB only): review/adjust/skip/shop flow up to link
  generation in EN+ES, unknown-item rejection, staff card visibility,
  customer forbidden from the staff endpoint. Result: 9/9 passed
  (desktop-en, desktop-es, mobile-en) on the staging host 2026-12-02.
- Seeding note: the shared staging DB holds no catalog to map
  (0 ingredients; migration 018 deliberately never applied there), so no
  rows were seeded in shared staging. The spec self-seeds its mapping in
  the isolated test DB per run (human-verified egg item 421705528) and
  the teardown removes it. When a real staging catalog exists, seed with:
  `INSERT INTO retailer_items(provider,ingredient_id,item_id,per_unit_qty,per_unit,note)
   VALUES ('walmart','<uuid>','<verified-id>',<qty>,'<unit>','human-verified <date>')`
  — one row per hand-verified item, never bulk.
