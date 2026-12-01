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

## B. Live execution — BLOCKED (exact dependency below)

A live `Create Shopping List Page` call was NOT performed: no Composio
project API key is available in this environment (checked: process env on
dev machine and staging host, `/opt/nutrichapina-staging/api.env`,
`/opt/nutrichapina-e2e/api.env`, `~/.config/composio` — none present;
staging env files contain no COMPOSIO entries).

Per the Composio docs ("Authenticate an unattended agent: use an existing
project API key... If you have no credential, ask a human to set one up"),
the sanctioned path is a human-provisioned key.

**To unblock (owner action, staging only):**
1. Create a Composio project API key at dashboard.composio.dev
   (free tier suffices for the spike).
2. Place it in the staging host environment as `COMPOSIO_API_KEY`
   (e.g. a root-owned `/opt/nutrichapina-e2e/composio.env`, mode 600 —
   NEVER in the repo, chat, or logs). Staging-only; production stays
   disabled per the feature flag regardless.
3. Notify to run: `cd /tmp/m7spike && COMPOSIO_API_KEY=... node run-shopping-list.mjs`
   (script to be added; mirrors this doc's section C payload).

**NOT done and NOT claimed:** tool execution, URL generation, handoff
verification, retailer lookup, latency/cost measurement, commercial
verification (sections C–E below are the runbook for the unblocked run).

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

M7.0 is **not technically verified**: toolkit, version (`20260618_00`),
tool slugs, schemas, SDK (`0.32.0`) and the underlying API shape are
recorded from public sources, and the adapter scaffold + mocked tests
exist — but no live Composio call has succeeded. The single blocker is a
human-provisioned Composio project API key (staging env only).
