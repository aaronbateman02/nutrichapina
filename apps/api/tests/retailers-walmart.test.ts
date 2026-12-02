// M7-Walmart adapter tests: pure URL building + validation + cache.
// No network, no credentials, no browser. The live handoff itself was
// human-verified in a real browser (see M7_WALMART_FEASIBILITY.md);
// these tests pin the deterministic builder behavior instead.
import './setup.js';
import { describe, it, expect } from 'vitest';
import {
  buildWalmartCartUrl,
  convertQty,
  validateWalmartUrl,
  walmartCacheKey,
  WalmartHandoffCache,
  retailerHandoffEnabled,
  WALMART_BASE_URL,
  type ShoppingListRequest,
  type WalmartCatalogResolver,
} from '../src/integrations/retailers/index.js';

const CATALOG: Record<string, { itemId: string; perUnitQty: number; perUnit: string }> = {
  'ing-eggs': { itemId: '421705528', perUnitQty: 12, perUnit: 'each' },
  'ing-eggs18': { itemId: '100966386', perUnitQty: 18, perUnit: 'each' },
  'ing-rice': { itemId: '999000111', perUnitQty: 2, perUnit: 'lb' },
};
const resolve: WalmartCatalogResolver = (id) => {
  const e = CATALOG[id];
  return e ? { itemId: e.itemId, perUnitQty: e.perUnitQty, perUnit: e.perUnit } : null;
};

function req(items: ShoppingListRequest['items'], over: Partial<ShoppingListRequest> = {}): ShoppingListRequest {
  return {
    clientId: 'client-a',
    planId: 'plan-1',
    programVersionId: 'v-1',
    fromDay: 1,
    toDay: 7,
    householdSize: 3,
    locale: 'en',
    pantryHash: 'pantry-0',
    recipeRevisionIds: ['rev-1'],
    items,
    ...over,
  };
}

describe('M7 Walmart add-to-cart URL builder', () => {
  it('builds a valid no-auth handoff URL from resolved items', () => {
    const r = buildWalmartCartUrl(
      req([
        { ingredientId: 'ing-eggs', name: 'Eggs', quantity: 12, unit: 'each' },
        { ingredientId: 'ing-rice', name: 'White rice', quantity: 2, unit: 'lb' },
      ]),
      { resolveItem: resolve },
    );
    expect(r.ok).toBe(true);
    expect(r.url).toBe('https://www.walmart.com/sc/cart/addToCart?items=421705528_1,999000111_1');
    expect(r.sentCount).toBe(2);
    expect(r.excluded).toEqual([]);
  });

  it('rounds fractional needs up to whole shoppable units', () => {
    const r = buildWalmartCartUrl(
      req([{ ingredientId: 'ing-eggs', name: 'Eggs', quantity: 13, unit: 'each' }]),
      { resolveItem: resolve },
    );
    expect(r.ok).toBe(true);
    expect(r.url).toContain('421705528_2');
  });

  it('converts units before pack math, flags the rest', () => {
    expect(convertQty(1, 'kg', 'g')).toBeCloseTo(1000, 6);
    expect(convertQty(16, 'oz', 'lb')).toBeCloseTo(1, 6);
    expect(convertQty(3, 'cups', 'ml')).toBeCloseTo(709.764, 2);
    expect(convertQty(1, 'g', 'each')).toBeNull();
    expect(convertQty(1, 'pinch', 'g')).toBeNull();
    const r = buildWalmartCartUrl(
      req([{ ingredientId: 'ing-rice', name: 'Rice', quantity: 907.184, unit: 'g' }]),
      { resolveItem: resolve },
    );
    expect(r.ok).toBe(true);
    // 907.184 g == 2 lb -> exactly 1x 2-lb unit
    expect(r.url).toContain('999000111_1');
    const bad = buildWalmartCartUrl(
      req([{ ingredientId: 'ing-rice', name: 'Rice', quantity: 2, unit: 'pinch' }]),
      { resolveItem: resolve },
    );
    expect(bad.ok).toBe(false);
    expect(bad.excluded).toEqual([{ ingredientId: 'ing-rice', reason: 'unconvertible_unit' }]);
  });

  it('excludes unmapped, invalid-id, and non-positive items with reasons', () => {
    const r = buildWalmartCartUrl(
      req([
        { ingredientId: 'ing-unknown', name: 'Mystery', quantity: 1, unit: 'each' },
        { ingredientId: 'ing-zero', name: 'Covered', quantity: 0, unit: 'g' },
      ]),
      {
        resolveItem: (id) =>
          id === 'ing-zero'
            ? { itemId: '123456789', perUnitQty: 1, perUnit: 'g' }
            : null,
      },
    );
    expect(r.ok).toBe(false);
    expect(r.code).toBe('nothing_shoppable');
    expect(r.excluded).toContainEqual({ ingredientId: 'ing-unknown', reason: 'unmapped_item' });
    expect(r.excluded).toContainEqual({ ingredientId: 'ing-zero', reason: 'non_positive_quantity' });
    const badId = buildWalmartCartUrl(
      req([{ ingredientId: 'x', name: 'X', quantity: 1, unit: 'each' }]),
      { resolveItem: () => ({ itemId: 'not-an-id!', perUnitQty: 1, perUnit: 'each' }) },
    );
    expect(badId.ok).toBe(false);
    expect(badId.excluded).toEqual([{ ingredientId: 'x', reason: 'invalid_item_id' }]);
  });

  it('rejects empty lists and enforces item + URL-length budgets', () => {
    const empty = buildWalmartCartUrl(req([]), { resolveItem: resolve });
    expect(empty.ok).toBe(false);
    expect(empty.code).toBe('empty_list');
    const many = Array.from({ length: 60 }, (_, i) => ({
      ingredientId: `ing-eggs`,
      name: `Eggs ${i}`,
      quantity: 12,
      unit: 'each',
    }));
    const capped = buildWalmartCartUrl(req(many), { resolveItem: resolve, maxItems: 5 });
    expect(capped.ok).toBe(true);
    expect(capped.sentCount).toBe(5);
    const tooLong = buildWalmartCartUrl(req(many), { resolveItem: resolve, maxUrlLength: 100 });
    expect(tooLong.ok).toBe(false);
    expect(tooLong.code).toBe('url_too_long');
  });

  it('passes through optional store context and validates URLs strictly', () => {
    const r = buildWalmartCartUrl(
      req([{ ingredientId: 'ing-eggs', name: 'Eggs', quantity: 12, unit: 'each' }]),
      { resolveItem: resolve, storeId: '5435', ap: '4254e0e7-f9d9-443f-971b-0edd3d7b8' },
    );
    expect(r.ok).toBe(true);
    expect(r.url).toContain('storeId=5435');
    expect(r.url).toContain('ap=4254e0e7');
    expect(validateWalmartUrl('https://www.walmart.com/sc/cart/addToCart?items=1_1')).toContain('walmart.com');
    expect(validateWalmartUrl('http://www.walmart.com/sc/cart/addToCart?items=1_1')).toBeNull();
    expect(validateWalmartUrl('https://evil.example/phish')).toBeNull();
    expect(validateWalmartUrl(42)).toBeNull();
  });

  it('cache identity is stable, sensitive to content, and per-customer', () => {
    const a = req([{ ingredientId: 'ing-eggs', name: 'Eggs', quantity: 12, unit: 'each' }]);
    expect(walmartCacheKey(a)).toBe(walmartCacheKey(req([
      { ingredientId: 'ing-eggs', name: 'Eggs', quantity: 12, unit: 'each' },
    ])));
    expect(walmartCacheKey(a)).not.toBe(walmartCacheKey(req([
      { ingredientId: 'ing-eggs', name: 'Eggs', quantity: 24, unit: 'each' },
    ])));
    expect(walmartCacheKey(a)).not.toBe(
      walmartCacheKey(req([{ ingredientId: 'ing-eggs', name: 'Eggs', quantity: 12, unit: 'each' }], { pantryHash: 'pantry-1' })),
    );
    expect(walmartCacheKey(a)).not.toBe(
      walmartCacheKey(req([{ ingredientId: 'ing-eggs', name: 'Eggs', quantity: 12, unit: 'each' }], { clientId: 'client-b' })),
    );
    const cache = new WalmartHandoffCache();
    expect(cache.get(a)).toBeNull();
    cache.set(a, 'https://www.walmart.com/sc/cart/addToCart?items=421705528_1');
    expect(cache.get(a)).toContain('walmart.com');
    cache.clear();
    expect(cache.size).toBe(0);
  });

  it('stays disabled unless explicitly enabled (never by default)', () => {
    expect(retailerHandoffEnabled('walmart')).toBe(false);
    process.env.WALMART_HANDOFF_ENABLED = 'true';
    try {
      expect(retailerHandoffEnabled('walmart')).toBe(true);
    } finally {
      delete process.env.WALMART_HANDOFF_ENABLED;
    }
    expect(retailerHandoffEnabled('carrier-pigeon')).toBe(false);
  });
});
