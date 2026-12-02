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

## Verdict: INCONCLUSIVE pending one human click

The scheme is documented and routable, and nothing observed contradicts
the docs' no-affiliate-needed claim for the `/sc/cart/addToCart` path —
but no run has yet shown items actually landing in a cart, because
Walmart challenges automation on these routes. A single human-browser
check settles it (open link → items in cart → review page, no purchase):

`https://www.walmart.com/sc/cart/addToCart?items=421705528_1,100966386_1`
(Great Value eggs 12ct + 18ct — trivial, removable test items.)

**Explicit consent requested before anyone runs it:** opening that link in
a signed-in browser ADDS those two items to that Walmart account's real
cart (removable in one click, no purchase involved). Do not run it in a
way that could check out, and do not use a shared/family account where
stray items cause confusion. Until that check happens, M7.1 (adapter +
cache) and M7.2 (customer UX) stay gated.
