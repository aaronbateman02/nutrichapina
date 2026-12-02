// Walmart add-to-cart URL handoff (M7.1 scaffold, human-verified 2026-12-01).
// No SDK, no API key, no network calls in this module: it builds and
// validates plain https://www.walmart.com/sc/cart/addToCart URLs from an
// already-resolved grocery list. Item-ID resolution is injected
// (manual catalog for now; affiliate Product API later, if approved).
import { createHash } from 'node:crypto';
import type { ShoppingListItem, ShoppingListRequest, ShoppingListResult } from './types.js';
import { cacheKey as baseCacheKey } from './types.js';

export const WALMART_TOOLKIT = 'WALMART';
/** No Composio involved: plain-URL scheme version pin for cache identity. */
export const WALMART_SCHEME_VERSION = 'url-v1';
export const WALMART_BASE_URL = 'https://www.walmart.com/sc/cart/addToCart';
/** Walmart item IDs are numeric strings. Anything else is rejected. */
const ITEM_ID_RE = /^[0-9]{5,20}$/;
export const WALMART_MAX_ITEMS = 100;
export const WALMART_MAX_URL_length = 2000;

/** One shoppable product: one purchasable unit holds perUnitQty of perUnit. */
export interface WalmartCatalogEntry {
  itemId: string;
  perUnitQty: number;
  perUnit: string;
}
export type WalmartCatalogResolver = (ingredientId: string) => WalmartCatalogEntry | null;

/** Mass/volume/count conversions to a canonical base per dimension.
 *  Anything outside these tables (or across dimensions) is unconvertible —
 *  never silently approximated. */
const TO_BASE: Record<string, { dim: string; factor: number }> = {
  g: { dim: 'mass', factor: 1 },
  gram: { dim: 'mass', factor: 1 },
  grams: { dim: 'mass', factor: 1 },
  kg: { dim: 'mass', factor: 1000 },
  kilogram: { dim: 'mass', factor: 1000 },
  kilograms: { dim: 'mass', factor: 1000 },
  oz: { dim: 'mass', factor: 28.3495 },
  ounce: { dim: 'mass', factor: 28.3495 },
  ounces: { dim: 'mass', factor: 28.3495 },
  lb: { dim: 'mass', factor: 453.592 },
  lbs: { dim: 'mass', factor: 453.592 },
  pound: { dim: 'mass', factor: 453.592 },
  pounds: { dim: 'mass', factor: 453.592 },
  ml: { dim: 'volume', factor: 1 },
  l: { dim: 'volume', factor: 1000 },
  liter: { dim: 'volume', factor: 1000 },
  liters: { dim: 'volume', factor: 1000 },
  cup: { dim: 'volume', factor: 236.588 },
  cups: { dim: 'volume', factor: 236.588 },
  tbsp: { dim: 'volume', factor: 14.7868 },
  tablespoon: { dim: 'volume', factor: 14.7868 },
  tablespoons: { dim: 'volume', factor: 14.7868 },
  tsp: { dim: 'volume', factor: 4.92892 },
  teaspoon: { dim: 'volume', factor: 4.92892 },
  teaspoons: { dim: 'volume', factor: 4.92892 },
  each: { dim: 'count', factor: 1 },
  can: { dim: 'count', factor: 1 },
  cans: { dim: 'count', factor: 1 },
  package: { dim: 'count', factor: 1 },
  packages: { dim: 'count', factor: 1 },
};

export function convertQty(qty: number, fromUnit: string, toUnit: string): number | null {
  const f = TO_BASE[String(fromUnit || '').trim().toLowerCase()];
  const t = TO_BASE[String(toUnit || '').trim().toLowerCase()];
  if (!f || !t || f.dim !== t.dim || !Number.isFinite(qty)) return null;
  return (qty * f.factor) / t.factor;
}

const WALMART_HOSTS = [/^([a-z0-9-]+\.)*walmart\.com$/i];

export function validateWalmartUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:') return null;
  if (!WALMART_HOSTS.some((re) => re.test(u.hostname))) return null;
  return u.toString();
}

export function walmartCacheKey(req: ShoppingListRequest): string {
  return baseCacheKey(req, WALMART_TOOLKIT, WALMART_SCHEME_VERSION);
}

export interface WalmartHandoffOptions {
  resolveItem: WalmartCatalogResolver;
  storeId?: string;
  ap?: string;
  maxItems?: number;
  maxUrlLength?: number;
}

/** Deterministic, side-effect-free URL builder. No network, no cookies. */
export function buildWalmartCartUrl(
  req: ShoppingListRequest,
  opts: WalmartHandoffOptions,
): ShoppingListResult {
  const excluded: ShoppingListResult['excluded'] = [];
  if (!req.items.length) {
    return { ok: false, excluded, code: 'empty_list', message: 'Nothing to shop for.' };
  }
  const maxItems = opts.maxItems ?? WALMART_MAX_ITEMS;
  const parts: string[] = [];
  for (const it of req.items) {
    const entry = opts.resolveItem(it.ingredientId);
    if (!entry) {
      excluded.push({ ingredientId: it.ingredientId, reason: 'unmapped_item' });
      continue;
    }
    if (!ITEM_ID_RE.test(entry.itemId)) {
      excluded.push({ ingredientId: it.ingredientId, reason: 'invalid_item_id' });
      continue;
    }
    if (!Number.isFinite(entry.perUnitQty) || entry.perUnitQty <= 0) {
      excluded.push({ ingredientId: it.ingredientId, reason: 'invalid_pack_size' });
      continue;
    }
    const need = convertQty(Number(it.quantity), it.unit, entry.perUnit);
    if (need == null || need <= 0) {
      excluded.push({ ingredientId: it.ingredientId, reason: need == null ? 'unconvertible_unit' : 'non_positive_quantity' });
      continue;
    }
    // Whole shoppable units, rounded up so the list is never short.
    const packs = Math.max(1, Math.ceil(need / entry.perUnitQty - 1e-9));
    parts.push(`${entry.itemId}_${packs}`);
    if (parts.length >= maxItems) break;
  }
  if (!parts.length) {
    return { ok: false, excluded, code: 'nothing_shoppable', message: 'Every item was excluded.' };
  }
  const params = `items=${parts.join(',')}`;
  const extra =
    (opts.storeId ? `&storeId=${encodeURIComponent(opts.storeId)}` : '') +
    (opts.ap ? `&ap=${encodeURIComponent(opts.ap)}` : '');
  const url = `${WALMART_BASE_URL}?${params}${extra}`;
  if (url.length > (opts.maxUrlLength ?? WALMART_MAX_URL_length)) {
    return { ok: false, excluded, code: 'url_too_long', message: 'List exceeds the URL length budget.' };
  }
  const valid = validateWalmartUrl(url);
  if (!valid) return { ok: false, excluded, code: 'invalid_url', message: 'Built URL failed validation.' };
  return { ok: true, url: valid, excluded, sentCount: parts.length };
}

/** Small in-memory handoff cache: same normalized list in -> same URL out,
 *  no rebuild, no duplicate work. Keyed by walmartCacheKey (per customer). */
export class WalmartHandoffCache {
  private store = new Map<string, { url: string; at: number }>();
  constructor(private maxEntries = 500) {}
  get(req: ShoppingListRequest): string | null {
    return this.store.get(walmartCacheKey(req))?.url ?? null;
  }
  set(req: ShoppingListRequest, url: string): void {
    if (this.store.size >= this.maxEntries) {
      const oldest = this.store.keys().next();
      if (!oldest.done) this.store.delete(oldest.value);
    }
    this.store.set(walmartCacheKey(req), { url, at: Date.now() });
  }
  clear(): void {
    this.store.clear();
  }
  get size(): number {
    return this.store.size;
  }
}
