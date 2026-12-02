# M7.0 Feasibility Spike — Composio Instacart Toolkit

Date: 2026-12-01. Branch: `feature/m7-composio-instacart`.
Harness: `/tmp/m65deploy` host path N/A — spike runs in `/tmp/m7spike`
(staging host, synthetic data only, no credentials committed anywhere).

## A. Toolkit inspection (completed, no credentials needed)

Sources: https://composio.dev/toolkits/instacart (tools list, "No Auth",
4 tools) + Composio docs catalog + Instacart Developer Platform reference.

- Toolkit slug: `INSTACART`
- Toolkit version (pinned for all future `tools.execute` calls): **`20260618_00`**
- Auth model: `NO_AUTH` on the provider side (Composio manages its own
  Instacart access). A Composio **project API key is still mandatory** —
  every backend call requires the `x-api-key` header identifying the
  project. "No Auth" ≠ no Composio account.
- SDK for real wiring: `@composio/core` **`0.32.0`** (verified resolvable
  from npm; installed to `/tmp/m7spike`, never vendored in the repo).
- Direct-execution contract (current docs, legacy path still supported):
  `composio.tools.execute(slug, { userId, version, arguments })` with a
  **dated** version (no `latest` without `dangerouslySkipVersionCheck`,
  which service code must never use).

### Tool schemas recorded (from the public Composio tool catalog)

1. `INSTACART_CREATE_SHOPPING_LIST_PAGE` ← priority 1
   - `title`*: string (e.g. `Weekly Groceries`)
   - `line_items`*: array, each item needs at least `name`
   - `image_url?`: HTTPS 500x500 recommended
   - `expires_in?`: days, 1–365, default 30
   - `instructions?`: string (shopping notes)
   - returns `{ data, successful, error }`; URL inside `data`
2. `INSTACART_CREATE_INSTACART_RECIPE_LINK`
   - `title`*, plus recipe `ingredients[]` (schema details to confirm at
     execution time; mirrors the shopping-list shape)
3. Recipe Page tool
   - `title`*, `author?`, `servings?`, `image_url?`, `expires_in?`
     (1–365, default 30), `ingredients[]` (name required),
     `cooking_time?`, `instructions[]`, `landing_page_configuration?`
4. Get Nearby Retailers
   - `postal_code`*, `country_code`* (`US`/`CA` only per docs)
   - (Whether the response includes store names, retailer IDs, or
     delivery/pickup flags is UNVERIFIED — to record at runtime.)

### Underlying Instacart API (wrapped by Composio; verified from
docs.instacart.com, May 2026 revision)

- `POST /idp/v1/products/products_link` → `{ products_link_url }`.
- `line_items[].name` required; use `line_item_measurements[]`
  (`quantity` > 0, `unit`) — top-level quantity/unit deprecated.
- Units restricted to the documented vocabulary (mirrored verbatim in
  `SUPPORTED_UNITS` in `apps/api/src/integrations/retailers/instacart.ts`).
- Instacart's own guidance: **cache the URL and reuse it**; regenerate
  only when contents change (matches our M7.1 cache design).

## B. Live execution — BLOCKED: shared-access route retired (verified 2026-12-01; two keys tried)

A valid Composio project API key is now provisioned server-side only
(`/opt/nutrichapina-e2e/composio.env`, mode 600; value never in repo, chat,
or logs — only its 23-char length was ever displayed). Authenticated
metadata calls succeed (toolkit fetch, tool schemas, version list), so the
key itself works. Tool execution does not:

1. `tools.execute(INSTACART_CREATE_SHOPPING_LIST_PAGE, {version:
   20260618_00, ...})` → **HTTP 410**: "Toolkit INSTACART version
   20260618_00 is retired and its tools can no longer be executed."
2. Retried at `20261101_00` (newest available version) → same 410.
   Retried with `latest` + `dangerouslySkipVersionCheck` → same 410
   (latest resolves to the retired newest).
3. Root cause (docs.composio.dev/docs/migration-guide/no-auth-to-instant):
   **Composio retired all No Auth / shared-access routes on 2026-11-13**
   (18 days before this spike). An older pinned version cannot preserve
   retired shared access ("An older toolkit version isn't a way to
   preserve retired shared access").
4. Replacement path checked: Instant. Per-tool metadata for all four
   Instacart tools reports **`instant: null`** (shopping list, recipe
   page, recipe link, nearby retailers) — i.e. no Instant support.
   The toolkit also exposes no auth-config fields and no OAuth flow, so
   there is no user-connection path either.

**Verdict: M7.0 is technically NEGATIVE via Composio as of 2026-12-01.**
There is currently no executable path for the Instacart toolkit: direct
execution is retired on every version, Instant does not cover any of its
tools, and no user-connection mechanism exists. The 15-item fictional
payload was built and validated client-side (see scaffold + mocked
tests) but never sent — zero provider calls with side effects were made.

Paths attempted (all against the live API with a working project key):
direct `tools.execute` pinned to `20260618_00`, to `20261101_00`
(newest), to `latest` + `dangerouslySkipVersionCheck`, direct execute
with `connectedAccountId: 'instant_account'`, and the toolkit page's
recommended session flow (`composio.create` + `session.execute`).
Every execution attempt ends in the same HTTP 410 retirement error;
per-tool metadata reports `instant: null` on all four tools, and the
toolkit exposes no auth-config fields or OAuth flow to connect through.
Optional confirmatory step (human, dashboard): enable "Instant Toolkits"
in project Settings and re-check tool Instant flags — current evidence
(tool-level `null` + wholesale No-Auth retirement) predicts no change.

## C. Shopping-list runbook (ready; executes once unblocked)

Fictional weekly list (~15–20 lines, synthetic-only, no customer data):
eggs 12 each; milk 1 gallon; white rice 2 lb; black beans 3 cans;
chicken breast 3 lb; cheddar 12 oz; tomatoes 6 each; avocados 3 each;
onions 2 each; bell peppers 4 each; bananas 8 each; plain Greek yogurt
32 oz; corn tortillas 20 each; cilantro 1 bunch; plantains 4 each.

Record: exact request payload, validated response structure, whether a
usable URL was generated, auth requirements encountered, per-item
rejections, units behavior, response time, Composio call count, provider
errors + retry behavior. Then verify the handoff in a real browser
(EN+ES, desktop+mobile, signed-out behavior): page loads, items and
quantities correct, retailer selectable, products reviewable, quantities
adjustable, checkout reachable — without placing any order.

## D. Nearby-retailers runbook (ready; executes once unblocked)

Query Get Nearby Retailers with generic US ZIPs (e.g. 90210, 10001,
33101). Record: store names, retailer identifiers, delivery/pickup
capabilities, location specificity. Do NOT assume live prices/inventory
unless the response fields show them.

## E. Commercial verification (open questions for written confirmation)

Per the directive, "No Auth" is NOT treated as commercial permission:
Composio redistribution rights for third-party apps using the toolkit;
applicable Instacart terms for our nutrition use case; data sharing and
retention; rate limits; usage-based costs; URL expiry semantics; whether
customer-specific connections are required. Unresolved commercial status
keeps live customer activation blocked under D12 even if technically green.

## Verdict

M7.0 is **technically NEGATIVE via Composio** (decided 2026-12-01, two valid
keys tried): toolkit, versions, tool slugs, schemas, SDK (`0.32.0`) and the
underlying API shape are recorded from public sources plus live metadata
calls, and the adapter scaffold + mocked tests exist — but no live Composio
call can succeed: direct execution is retired on every version (HTTP 410),
Instant covers none of the four tools, and no user-connection mechanism
exists. Remaining options (owner decision, none executed): (a) ask Composio
support whether Instacart access will return and re-run this exact spike;
(b) direct Instacart Developer Platform integration (needs Instacart key
approval + D12 sign-off); (c) keep manual export + copy-list and close M7
as not-feasible-via-Composio.
