# M7 Revised Plan — Composio + Instacart Grocery Handoff

Branch: `feature/m7-composio-instacart` (branched from M6.5 remediation head;
depends on PR #1's M6.5 code, introduces zero changes to PR #1).
Status: M7.0 feasibility in progress — toolkit verified on paper, live
execution BLOCKED on a missing Composio project API key (see
`docs/M7_COMPOSIO_FEASIBILITY.md` for the exact unblock step).

## 1. Strategy

M7 no longer assumes direct Instacart developer credentials or scraping.
Composio is the integration bridge:

`Nutri Chapina → grocery preparation → Composio Instacart toolkit → Instacart shoppable list → customer checkout`

- Nutri Chapina owns recipe correctness, quantities, household scaling,
  pantry deductions, substitutions.
- Instacart owns product matching, retailer selection, availability, cart
  review, pricing, checkout (via its hosted shopping page).
- Composio bridges the two. First provider: Instacart only. The adapter
  interface stays retailer-neutral; no multi-retailer framework is built
  until a second provider exists.

Pinned versions (M7.0 research): Composio toolkit `INSTACART@20260618_00`
(NO_AUTH on the provider side — Composio manages its own Instacart access),
`@composio/core` 0.32.0 for the real wiring. Pin the dated toolkit version
on every `tools.execute` call; never use `latest` in service code.

## 2. Tools under investigation (all four, priority order)

1. `INSTACART_CREATE_SHOPPING_LIST_PAGE` — **priority 1**, the subscription
   handoff. Args: `title`* (e.g. `Nutri Chapina groceries · days 1-7`),
   `line_items`[] (each needs at least `name`), `image_url?`,
   `expires_in?` (days, 1–365, default 30), `instructions?`. Response wraps
   the URL (`{ data, successful, error }` — URL extracted at runtime).
2. `INSTACART_CREATE_INSTACART_RECIPE_LINK` — recipe link from ingredients.
3. Recipe page tool — shareable recipe page (secondary; our recipes already
   live in-app, so this is a nice-to-have, not the handoff).
4. Get Nearby Retailers — `postal_code`* + `country_code`* (US/CA).

Underlying Instacart shape (`POST /idp/v1/products/products_link`):
`line_items[]` with `name` required; quantities via `line_item_measurements[]`
(`quantity` + `unit`); `quantity`/`unit` top-level fields are deprecated.
Only documented units may be used (see `units_of_measurement`; mirrored in
`SUPPORTED_UNITS` in the adapter). URLs should be cached and reused; only
regenerate when list contents change.

## 3. Adapter design (`apps/api/src/integrations/retailers/`)

- `types.ts` — retailer-neutral request/result models. Internal records may
  carry `clientId` for scoping/cache identity; the provider payload mapper
  only ever emits ingredient names, quantities, mapped units, locale.
- `instacart.ts` — deterministic adapter over an injected
  `ProviderExecutor` (real Composio SDK wired in M7.2; tests inject fakes):
  serialization to `line_items[]` with `line_item_measurements`,
  `mapUnit()` allowlist (unknown units are flagged, never rewritten),
  pantry-covered rows excluded and reported, URL allowlist
  (`https://*.instacart.com` only), SHA-256 cache identity over the
  normalized list, in-memory token bucket (fails closed), bounded retries
  with timeouts, provider-disabled short-circuit.
- `index.ts` — `retailerHandoffEnabled()` reads `COMPOSIO_INSTACART_ENABLED`
  (server env only, defaults false).

Privacy rules (non-negotiable): no customer emails, names, account IDs,
diagnoses, notes, or allergy free-text to Composio. Allergies/restrictions
are enforced inside Nutri Chapina (existing swap-screening) before the list
is built; the provider receives product names + quantities + units only.

## 4. Grocery pipeline (reuse, don't rebuild)

Server `/api/v1/me/groceries` remains the source of truth: per-week/
three-day/daily periods, household scaling, pantry deductions, approved
substitutions, unit conversions, non-negative net quantities, duplicate
prevention. The adapter consumes its output; Composio never interprets a
nutrition plan and no LLM invents quantities, prices, or substitutions.

## 5. Customer UX (M7.2, after technical proof)

Groceries → select period → review list (edit quantities, exclude items) →
provider choice (Instacart when enabled + healthy, manual copy always;
no fake Walmart integration) → "Shop this list on Instacart" /
"Comprar esta lista en Instacart" → server validates auth + list, creates
the page, returns the URL only after validation → explicit confirmation
copy (EN+ES) that Instacart matches products/prices and Nutri Chapina
places no order. Failures: friendly localized error, list preserved,
retry, manual export always available.

## 6. Link lifecycle, caching, costs, ops

- Cache key: customer + plan/version + period + servings/household +
  pantry hash + recipe revisions + normalized items + locale + provider.
  Hit = zero billable calls. Regenerate on content change or expiry (default
  30 days; confirm actual TTL at runtime).
- Validate every returned URL (HTTPS instacart.com only); reject redirects.
- Measure per-customer calls/month, cache-hit ratio, failure rate, latency;
  estimate 100 / 1k / 10k subscribers from CONFIRMED Composio pricing only.
- Timeouts, bounded retries, rate limits, redacted logging, fail-safe to
  manual planning on repeated provider failure.

## 7. QA

- Backend (mocked executor — allowed for regression, never as proof of
  access): serialization, unit mapping, empty lists, unconvertible units,
  pantry exclusions, auth/isolation, malformed responses, bad URLs,
  rate limits, timeouts, retries, cache invalidation, disabled provider.
  Implemented: `apps/api/tests/retailers-instacart.test.ts` (9 tests).
- Browser: EN+ES desktop/mobile coverage of the handoff once M7.2 lands,
  plus one explicitly gated LIVE smoke test with fictional ingredients.
- Admin console: availability, enablement, recent handoffs, tool version,
  last health check, usage/error counters, config status — no secrets.

## 8. Decisions & flags

- D12 moves: `OPEN / manual export only` → technical-feasibility track
  (see DECISION_REGISTER.md). Commercial activation stays owner-gated.
- `COMPOSIO_INSTACART_ENABLED` defaults false everywhere incl. staging;
  production stays disabled until commercial authorization is documented.

## 9. Progression gates

M7.0 feasibility (real Composio call + usable URL + verified handoff; no
mock substitution) → M7.1 adapter + cache → M7.2 customer UX →
M7.3 operational readiness. Commercial uncertainty never blocks technical
work, and technical success never implies commercial permission (D12).
