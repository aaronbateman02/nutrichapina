// M7.1 scaffold tests: Instacart adapter with a MOCKED Composio executor.
// These verify serialization, validation, caching identity and failure
// handling. They are NOT proof of live access (see M7_COMPOSIO_FEASIBILITY).
import './setup.js';
import { describe, it, expect } from 'vitest';
import {
  createShoppingList,
  mapUnit,
  validateShoppingUrl,
  cacheKey,
  TokenBucket,
  retailerHandoffEnabled,
  INSTACART_CREATE_LIST_TOOL,
  type ShoppingListRequest,
  type ProviderExecutor,
} from '../src/integrations/retailers/index.js';

function baseReq(over: Partial<ShoppingListRequest> = {}): ShoppingListRequest {
  return {
    clientId: 'client-a',
    planId: 'plan-1',
    programVersionId: 'v-1',
    fromDay: 1,
    toDay: 7,
    householdSize: 3,
    locale: 'en',
    pantryHash: 'pantry-0',
    recipeRevisionIds: ['rev-1', 'rev-2'],
    items: [
      { ingredientId: 'ing-egg', name: 'Eggs', quantity: 12, unit: 'each' },
      { ingredientId: 'ing-milk', name: 'Milk', quantity: 1, unit: 'gallon' },
      { ingredientId: 'ing-rice', name: 'White rice', quantity: 2, unit: 'lb' },
    ],
    ...over,
  };
}

const okUrl = 'https://www.instacart.com/store/s/checkout';
const okExec: ProviderExecutor = async (tool, args) => {
  expect(tool).toBe(INSTACART_CREATE_LIST_TOOL);
  const a = args as { line_items: unknown[] };
  expect(Array.isArray(a.line_items)).toBe(true);
  return { data: { products_link_url: okUrl }, successful: true };
};

describe('M7 Instacart adapter (mocked provider)', () => {
  it('serializes names + measurements, never raw units or client data', async () => {
    let seen: Record<string, unknown> | null = null;
    const exec: ProviderExecutor = async (_t, args) => {
      seen = args as Record<string, unknown>;
      return { data: { products_link_url: okUrl }, successful: true };
    };
    const r = await createShoppingList(baseReq(), { execute: exec });
    expect(r.ok).toBe(true);
    expect(r.url).toBe(okUrl);
    expect(r.sentCount).toBe(3);
    const body = JSON.stringify(seen);
    expect(body).not.toContain('client-a');
    expect(body).not.toContain('plan-1');
    const items = (seen as { line_items: Array<{ name: string; line_item_measurements: Array<{ quantity: number; unit: string }> }> }).line_items;
    expect(items[0]).toEqual({ name: 'Eggs', line_item_measurements: [{ quantity: 12, unit: 'each' }] });
    expect(items[1].line_item_measurements).toEqual([{ quantity: 1, unit: 'gallon' }]);
    expect(items[2].line_item_measurements).toEqual([{ quantity: 2, unit: 'lb' }]);
  });

  it('flags unconvertible units instead of rewriting them', () => {
    expect(mapUnit('each')).toBe('each');
    expect(mapUnit('Gallon')).toBe('gallon');
    expect(mapUnit('pinch')).toBeNull();
    expect(mapUnit('')).toBeNull();
  });

  it('excludes non-positive quantities and reports them', async () => {
    const r = await createShoppingList(
      baseReq({ items: [{ ingredientId: 'x', name: 'Covered', quantity: 0, unit: 'g' }] }),
      { execute: okExec },
    );
    expect(r.ok).toBe(false);
    expect(r.code).toBe('nothing_shoppable');
    expect(r.excluded).toEqual([{ ingredientId: 'x', reason: 'non_positive_quantity' }]);
  });

  it('rejects empty lists without calling the provider', async () => {
    let called = 0;
    const r = await createShoppingList(baseReq({ items: [] }), {
      execute: async () => { called += 1; return { data: {} }; },
    });
    expect(r.ok).toBe(false);
    expect(r.code).toBe('empty_list');
    expect(called).toBe(0);
  });

  it('rejects malformed provider responses and bad URLs', async () => {
    const noUrl = await createShoppingList(baseReq(), { execute: async () => ({ data: {}, successful: true }) });
    expect(noUrl.ok).toBe(false);
    const failFlag = await createShoppingList(baseReq(), { execute: async () => ({ data: {}, successful: false, error: 'nope' }) });
    expect(failFlag.ok).toBe(false);
    const evil = await createShoppingList(baseReq(), { execute: async () => ({ data: { products_link_url: 'http://evil.example/phish' }, successful: true }) });
    expect(evil.ok).toBe(false);
    expect(evil.code).toBe('provider_failed');
    expect(validateShoppingUrl('https://www.instacart.com/store/x')).toContain('instacart.com');
    expect(validateShoppingUrl('http://www.instacart.com/store/x')).toBeNull();
    expect(validateShoppingUrl('https://evil.com/')).toBeNull();
    expect(validateShoppingUrl(42)).toBeNull();
  });

  it('caches by content: stable key, invalidation on change, isolation by client', () => {
    const a = baseReq();
    const b = baseReq();
    expect(cacheKey(a)).toBe(cacheKey(b));
    expect(cacheKey(baseReq())).not.toBe(cacheKey(baseReq({ pantryHash: 'pantry-1' })));
    expect(cacheKey(baseReq())).not.toBe(cacheKey(baseReq({ recipeRevisionIds: ['rev-9'] })));
    expect(cacheKey(baseReq())).not.toBe(cacheKey(baseReq({ clientId: 'client-b' })));
    expect(cacheKey(baseReq())).not.toBe(cacheKey(baseReq({ locale: 'es' })));
  });

  it('rate limiting fails closed without calling the provider', async () => {
    let called = 0;
    const exec: ProviderExecutor = async () => { called += 1; return { data: { products_link_url: okUrl }, successful: true }; };
    const bucket = new TokenBucket(2, 60_000);
    const opts = { execute: exec, bucket, rateKey: 'test' };
    expect((await createShoppingList(baseReq(), opts)).ok).toBe(true);
    expect((await createShoppingList(baseReq(), opts)).ok).toBe(true);
    const limited = await createShoppingList(baseReq(), opts);
    expect(limited.ok).toBe(false);
    expect(limited.code).toBe('rate_limited');
    expect(called).toBe(2);
  });

  it('timeouts and retries are bounded', async () => {
    let calls = 0;
    const hanging: ProviderExecutor = () => { calls += 1; return new Promise(() => undefined); };
    const t0 = Date.now();
    const r = await createShoppingList(baseReq(), { execute: hanging, timeoutMs: 50, maxRetries: 1 });
    expect(r.ok).toBe(false);
    expect(calls).toBe(2);
    expect(Date.now() - t0).toBeLessThan(5000);
    // then succeeds on retry
    let n = 0;
    const flaky: ProviderExecutor = async () => {
      n += 1;
      if (n === 1) throw new Error('boom');
      return { data: { products_link_url: okUrl }, successful: true };
    };
    const r2 = await createShoppingList(baseReq(), { execute: flaky, maxRetries: 2 });
    expect(r2.ok).toBe(true);
    expect(n).toBe(2);
  });

  it('provider stays disabled unless explicitly enabled', () => {
    expect(retailerHandoffEnabled()).toBe(false);
    process.env.COMPOSIO_INSTACART_ENABLED = 'true';
    try {
      expect(retailerHandoffEnabled()).toBe(true);
    } finally {
      delete process.env.COMPOSIO_INSTACART_ENABLED;
    }
    expect(retailerHandoffEnabled('walmart')).toBe(false);
  });
});
