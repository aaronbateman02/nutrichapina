// Instacart adapter over Composio (M7.1 scaffold; live calls need a project
// API key — see docs/M7_COMPOSIO_FEASIBILITY.md. All provider I/O goes
// through an injected executor so unit tests never touch the network.
//
// Pinned for reproducibility (M7.0 research):
//   Composio toolkit slug:    INSTACART
//   Toolkit version:          20260618_00
//   Tool:                     INSTACART_CREATE_SHOPPING_LIST_PAGE
//   @composio/core (for real wiring): 0.32.0
import { createHash } from 'node:crypto';
import type {
  ProviderExecutor,
  ShoppingListItem,
  ShoppingListRequest,
  ShoppingListResult,
} from './types.js';

export const INSTACART_TOOLKIT = 'INSTACART';
// NOTE (M7.0 spike 2026-12-01): all direct-execution versions including the
// newest (20261101_00) return HTTP 410 — Composio retired the No Auth /
// shared-access route on 2026-11-13 — and none of the four tools reports
// Instant support, so there is currently no executable path. This pin is
// kept as the last documented version; M7.1 remains gated on Composio
// restoring access or an approved alternative (see M7_COMPOSIO_FEASIBILITY).
export const INSTACART_TOOLKIT_VERSION = '20260618_00';
export const INSTACART_CREATE_LIST_TOOL = 'INSTACART_CREATE_SHOPPING_LIST_PAGE';
export const COMPOSIO_SDK_VERSION = '0.32.0';

/** Instacart-accepted unit tokens (lowercased). Source:
 *  https://docs.instacart.com/developer_platform_api/api/units_of_measurement
 *  Anything else is flagged unconvertible — never silently rewritten. */
const SUPPORTED_UNITS = new Set([
  'each', 'can', 'cans', 'package', 'packages', 'packet',
  'bunch', 'bunches', 'head', 'heads', 'ear', 'ears',
  'small', 'medium', 'large', 'sm', 'md', 'lg', 'lrg', 'lge',
  'small ears', 'small head', 'small heads',
  'cup', 'cups', 'c',
  'tablespoon', 'tablespoons', 'tb', 'tbs',
  'teaspoon', 'teaspoons', 'ts', 'tsp', 'tspn',
  'ounce', 'ounces', 'oz', 'fl oz',
  'pound', 'pounds', 'lb', 'lbs',
  'gram', 'grams', 'g', 'gs',
  'kilogram', 'kilograms', 'kg', 'kgs',
  'milliliter', 'millilitre', 'milliliters', 'millilitres', 'ml', 'mls',
  'liter', 'litre', 'liters', 'litres', 'l',
  'gallon', 'gallons', 'gal', 'gals',
  'pint', 'pints', 'pt', 'pts',
  'quart', 'quarts', 'qt', 'qts',
]);

/** Our canonical grocery units -> Instacart token. Unknown -> unconvertible. */
const UNIT_MAP: Record<string, string> = {
  each: 'each', unit: 'each', slice: 'each',
  can: 'can', cans: 'cans', package: 'package', packages: 'packages',
  packet: 'packet',
  bunch: 'bunch', bunches: 'bunches',
  head: 'head', heads: 'heads', 'small head': 'small head', 'small heads': 'small heads',
  ear: 'ear', ears: 'ears', 'small ears': 'small ears',
  small: 'small', sm: 'sm', medium: 'medium', med: 'md', md: 'md',
  large: 'large', lrg: 'large', lge: 'large', lg: 'large',
  g: 'g', gram: 'g', grams: 'g', gs: 'g',
  kg: 'kg', kilogram: 'kg', kilograms: 'kg', kgs: 'kg',
  ml: 'ml', mls: 'ml',
  milliliter: 'ml', milliliters: 'ml', millilitre: 'ml', millilitres: 'ml',
  l: 'l', liter: 'l', liters: 'l', litre: 'l', litres: 'l',
  oz: 'oz', ounce: 'oz', ounces: 'oz',
  'fl oz': 'fl oz',
  lb: 'lb', lbs: 'lb', pound: 'lb', pounds: 'lb',
  gallon: 'gallon', gallons: 'gallon', gal: 'gallon', gals: 'gallon',
  pint: 'pint', pints: 'pint', pt: 'pt', pts: 'pts',
  quart: 'quart', quarts: 'quart', qt: 'qt', qts: 'qts',
  cup: 'cup', cups: 'cup', c: 'c',
  tbsp: 'tbs', tbs: 'tbs', tb: 'tb',
  tablespoon: 'tablespoon', tablespoons: 'tablespoon',
  tsp: 'tsp', ts: 'ts', tspn: 'tspn',
  teaspoon: 'teaspoon', teaspoons: 'teaspoon',
};

export function mapUnit(unit: string): string | null {
  const key = String(unit || '').trim().toLowerCase();
  const mapped = UNIT_MAP[key];
  if (!mapped) return null;
  return SUPPORTED_UNITS.has(mapped) ? mapped : null;
}

/** Host allowlist for returned shopping URLs. */
const ALLOWED_HOSTS = [/^([a-z0-9-]+\.)*instacart\.com$/i];

export function validateShoppingUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:') return null;
  if (!ALLOWED_HOSTS.some((re) => re.test(u.hostname))) return null;
  return u.toString();
}

/** Deterministic cache identity. Includes the scoping customer but NEVER
 *  leaves the service boundary — only the normalized list is sent out. */
export function cacheKey(req: ShoppingListRequest): string {
  const norm = {
    provider: 'instacart',
    toolkit: `${INSTACART_TOOLKIT}@${INSTACART_TOOLKIT_VERSION}`,
    clientId: req.clientId,
    planId: req.planId,
    programVersionId: req.programVersionId,
    fromDay: req.fromDay,
    toDay: req.toDay,
    householdSize: req.householdSize,
    locale: req.locale,
    pantryHash: req.pantryHash,
    recipeRevisionIds: [...req.recipeRevisionIds].sort(),
    items: req.items
      .map((i) => ({ id: i.ingredientId, name: i.name, q: i.quantity, u: i.unit }))
      .sort((a, b) => (a.id < b.id ? -1 : 1)),
  };
  return createHash('sha256').update(JSON.stringify(norm)).digest('hex');
}

/** Tiny in-memory token bucket (per key). Not shared across instances;
 *  documented as a single-instance staging guard (same as auth rateLimit). */
export class TokenBucket {
  private hits = new Map<string, { n: number; reset: number }>();
  constructor(private max: number, private windowMs: number) {}
  take(key: string): boolean {
    const now = Date.now();
    const h = this.hits.get(key);
    if (!h || h.reset < now) {
      this.hits.set(key, { n: 1, reset: now + this.windowMs });
      return true;
    }
    h.n += 1;
    return h.n <= this.max;
  }
}

export interface AdapterOptions {
  execute: ProviderExecutor;
  /** Hard cap per call; larger lists must be split upstream. */
  maxItems?: number;
  timeoutMs?: number;
  maxRetries?: number;
  /** Optional shared bucket; when present, exceeding it fails closed. */
  bucket?: TokenBucket;
  rateKey?: string;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: ReturnType<typeof setTimeout>;
  const gate = new Promise<never>((_, rej) => {
    t = setTimeout(() => rej(new Error('provider_timeout')), ms);
  });
  return Promise.race([p.finally(() => clearTimeout(t!)), gate]);
}

export async function createShoppingList(
  req: ShoppingListRequest,
  opts: AdapterOptions,
): Promise<ShoppingListResult> {
  const maxItems = opts.maxItems ?? 100;
  const timeoutMs = opts.timeoutMs ?? 15000;
  const maxRetries = opts.maxRetries ?? 2;
  if (!req.items.length) {
    return { ok: false, excluded: [], code: 'empty_list', message: 'Nothing to shop for.' };
  }
  if (req.items.length > maxItems) {
    return { ok: false, excluded: [], code: 'too_many_items', message: `List exceeds ${maxItems} items.` };
  }
  if (opts.bucket && !opts.bucket.take(opts.rateKey ?? 'instacart')) {
    return { ok: false, excluded: [], code: 'rate_limited', message: 'Too many handoff requests; try again shortly.' };
  }
  // Deterministic serialization: drop non-positive or unconvertible rows.
  const excluded: ShoppingListResult['excluded'] = [];
  const lineItems: Array<{ name: string; line_item_measurements: Array<{ quantity: number; unit: string }> }> = [];
  for (const it of req.items) {
    const qty = Math.round(Number(it.quantity) * 100) / 100;
    if (!Number.isFinite(qty) || qty <= 0) {
      excluded.push({ ingredientId: it.ingredientId, reason: 'non_positive_quantity' });
      continue;
    }
    const unit = mapUnit(it.unit);
    if (!unit) {
      excluded.push({ ingredientId: it.ingredientId, reason: 'unsupported_unit' });
      continue;
    }
    const name = String(it.name || '').trim().slice(0, 200);
    if (!name) {
      excluded.push({ ingredientId: it.ingredientId, reason: 'missing_name' });
      continue;
    }
    lineItems.push({ name, line_item_measurements: [{ quantity: qty, unit }] });
  }
  if (!lineItems.length) {
    return { ok: false, excluded, code: 'nothing_shoppable', message: 'Every item was excluded.' };
  }
  const args = {
    title: `Nutri Chapina groceries · days ${req.fromDay}-${req.toDay}`,
    expires_in: 30,
    line_items: lineItems,
  };
  let lastErr = '';
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await withTimeout(
        opts.execute(INSTACART_CREATE_LIST_TOOL, args),
        timeoutMs,
      );
      if (!res || res.successful === false) {
        lastErr = String((res && res.error) || 'provider_rejected');
        continue;
      }
      const data = res.data as { products_link_url?: unknown } | string | null | undefined;
      const rawUrl = typeof data === 'string' ? data : data?.products_link_url;
      const url = validateShoppingUrl(rawUrl);
      if (!url) {
        lastErr = 'invalid_url';
        continue;
      }
      return { ok: true, url, excluded, sentCount: lineItems.length };
    } catch (e) {
      lastErr = e instanceof Error ? e.message : 'provider_error';
    }
  }
  return { ok: false, excluded, code: 'provider_failed', message: lastErr || 'Provider call failed.' };
}
