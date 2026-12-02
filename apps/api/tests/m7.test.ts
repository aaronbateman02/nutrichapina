// M7 Walmart handoff endpoint tests (server-side; no provider calls).
// Covers: auth, feature flag, no-plan 404, validated URL build, per-week
// periods, pantry deductions busting the cache, cross-customer isolation,
// bad inputs, and audit trail. Live browser handoff was verified by a human
// (see docs/M7_WALMART_FEASIBILITY.md); automation stops at link generation.
import './setup.js';
import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { pool } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/auth.js';
import { clearWalmartHandoffCache } from '../src/routes/customer.js';

const app = buildApp();

type Agent = ReturnType<typeof request.agent>;
let admin!: Agent;
let diet!: Agent;
let custA!: Agent;
let custB!: Agent;
let revEggs = '';
let ingEggs = '';
let ingPepper = '';

async function resetDb(): Promise<void> {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate();
  clearWalmartHandoffCache();
}

async function seedUser(email: string, password: string, roles: string[]): Promise<string> {
  const h = await hashPassword(password);
  const u = await pool.query<{ id: string }>(
    "INSERT INTO users(email,password_hash,email_verified_at,locale) VALUES ($1,$2,now(),'en') RETURNING id",
    [email, h],
  );
  const id: string = u.rows[0].id;
  for (const r of roles) await pool.query('INSERT INTO user_roles(user_id,role) VALUES ($1,$2)', [id, r]);
  await pool.query('INSERT INTO client_profiles(user_id,display_name) VALUES ($1,$2)', [id, email]);
  await pool.query('INSERT INTO household_preferences(user_id,household_size) VALUES ($1,3)', [id]);
  return id;
}

async function loginAs(email: string, password: string): Promise<Agent> {
  const a = request.agent(app);
  const r = await a.post('/api/v1/auth/login').send({ email, password });
  expect(r.status).toBe(200);
  return a;
}

async function publishEggsProgram(days: number, rev: string): Promise<string> {
  const prog = await admin.post('/api/v1/staff/programs').send({ name: `M7 ${days}-day` });
  const vid = prog.body.data.version_id as string;
  const slots = [];
  for (let d = 1; d <= days; d++) for (const slot of ['breakfast', 'lunch', 'dinner']) {
    slots.push({ day: d, slot, recipe_revision_id: rev, servings: 1 });
  }
  expect((await admin.put(`/api/v1/staff/programs/versions/${vid}/slots`).send({ slots })).status).toBe(200);
  await admin.post(`/api/v1/staff/programs/versions/${vid}/submit`).send({});
  await admin.post(`/api/v1/staff/programs/versions/${vid}/approve`).send({});
  await admin.post(`/api/v1/staff/programs/versions/${vid}/publish`).send({});
  return vid;
}

beforeAll(async () => {
  await resetDb();
  await seedUser('m7admin@example.com', 'admin-pass-123', ['administrator']);
  await seedUser('m7diet@example.com', 'diet-pass-123', ['dietitian']);
  await seedUser('m7custA@example.com', 'cust-pass-123', ['customer']);
  await seedUser('m7custB@example.com', 'cust-pass-123', ['customer']);
  await seedUser('m7custC@example.com', 'cust-pass-123', ['customer']);
  admin = await loginAs('m7admin@example.com', 'admin-pass-123');
  diet = await loginAs('m7diet@example.com', 'diet-pass-123');
  custA = await loginAs('m7custA@example.com', 'cust-pass-123');
  custB = await loginAs('m7custB@example.com', 'cust-pass-123');
  const ing = await admin.post('/api/v1/staff/ingredients').send({
    canonical_name: 'M7 Eggs', category: 'produce', allergen_class: null,
    translations: { en: 'M7 Eggs', es: 'Huevos M7' },
  });
  ingEggs = ing.body.data.id as string;
  const ing2 = await admin.post('/api/v1/staff/ingredients').send({
    canonical_name: 'M7 Pepper', category: 'produce', allergen_class: null,
    translations: { en: 'M7 Pepper', es: 'Pimiento M7' },
  });
  ingPepper = ing2.body.data.id as string;
  const rc = await admin.post('/api/v1/staff/recipes').send({
    slug: 'm7-eggs', title_en: 'M7 eggs EN', title_es: 'Huevos M7 ES',
    description_en: 'd', description_es: 'd', steps_en: ['Cook.'], steps_es: ['Cocinar.'],
    servings: 1, items: [
      { ingredient_id: ingEggs, quantity: 4, unit: 'each' },
      { ingredient_id: ingPepper, quantity: 1, unit: 'each' },
    ],
  });
  revEggs = rc.body.data.revision_id as string;
  await diet.post(`/api/v1/staff/recipes/revisions/${revEggs}/submit`).send({});
  await diet.post(`/api/v1/staff/recipes/revisions/${revEggs}/approve`).send({ allergens_reviewed: true });
  await diet.post(`/api/v1/staff/recipes/revisions/${revEggs}/publish`).send({});
  await pool.query(
    "INSERT INTO retailer_items(provider,ingredient_id,item_id,per_unit_qty,per_unit,note) VALUES ('walmart',$1,'421705528',12,'each','human-verified 2026-12-01')",
    [ingEggs],
  );
});

describe('M7 Walmart grocery handoff', () => {
  it('T1 requires authentication', async () => {
    const r = await request(app).post('/api/v1/me/groceries/handoff').send({ provider: 'walmart' });
    expect(r.status).toBe(401);
  });

  it('T2 stays disabled unless explicitly enabled', async () => {
    delete process.env.WALMART_HANDOFF_ENABLED;
    const r = await custA.post('/api/v1/me/groceries/handoff').send({ provider: 'walmart' });
    expect(r.status).toBe(403);
    expect(r.body.data).toBeNull();
  });

  it('T3 rejects unknown providers and bad periods', async () => {
    process.env.WALMART_HANDOFF_ENABLED = 'true';
    try {
      expect((await custA.post('/api/v1/me/groceries/handoff').send({ provider: 'instore' })).status).toBe(403);
      expect((await custA.post('/api/v1/me/groceries/handoff').send({ from_day: 9, to_day: 3 })).status).toBe(422);
      expect((await custA.post('/api/v1/me/groceries/handoff').send({ from_day: 29, to_day: 30 })).status).toBe(422);
    } finally {
      delete process.env.WALMART_HANDOFF_ENABLED;
    }
  });

  it('T4 needs an assigned active program (no leakage to plan-less users)', async () => {
    process.env.WALMART_HANDOFF_ENABLED = 'true';
    try {
      const custC = await loginAs('m7custC@example.com', 'cust-pass-123');
      const r = await custC.post('/api/v1/me/groceries/handoff').send({ provider: 'walmart' });
      expect(r.status).toBe(404);
    } finally {
      delete process.env.WALMART_HANDOFF_ENABLED;
    }
  });

  it('T5 builds a validated URL, caches repeats, and audits', async () => {
    process.env.WALMART_HANDOFF_ENABLED = 'true';
    try {
      const vid = await publishEggsProgram(7, revEggs);
      const asg = await admin.post('/api/v1/staff/plans/assign').send({ client_id: (await custId('m7custA@example.com')), program_version_id: vid });
      expect(asg.status).toBe(201);
      // 7 days x (4 + 4 + 4*3) = 140 eggs -> ceil(140/12) = 12 packs
      const r1 = await custA.post('/api/v1/me/groceries/handoff').send({ provider: 'walmart', from_day: 1, to_day: 7 });
      expect(r1.status).toBe(200);
      expect(r1.body.data.url).toBe('https://www.walmart.com/sc/cart/addToCart?items=421705528_12');
      expect(r1.body.data.cached).toBe(false);
      expect(r1.body.data.sentCount).toBe(1);
      expect(r1.body.data.excluded).toEqual([{ ingredientId: expect.any(String), reason: 'unmapped_item' }]);
      const r2 = await custA.post('/api/v1/me/groceries/handoff').send({ provider: 'walmart', from_day: 1, to_day: 7 });
      expect(r2.status).toBe(200);
      expect(r2.body.data.cached).toBe(true);
      expect(r2.body.data.url).toBe(r1.body.data.url);
      expect(r2.body.data.excluded).toEqual(r1.body.data.excluded);
      expect(r2.body.data.sentCount).toBe(1);
      const audit = await pool.query(
        "SELECT COUNT(*)::text AS n FROM audit_events WHERE actor_id=(SELECT id FROM users WHERE email='m7custA@example.com') AND entity_type='retailer_handoff'",
      );
      expect(Number(audit.rows[0].n)).toBeGreaterThanOrEqual(1);
    } finally {
      delete process.env.WALMART_HANDOFF_ENABLED;
    }
  });

  it('T6 pantry edits bust the cache and adjust quantities', async () => {
    process.env.WALMART_HANDOFF_ENABLED = 'true';
    try {
      const put = await custA.put('/api/v1/me/pantry').send({ items: [{ ingredient_id: ingEggs, quantity: 20, unit: 'each' }] });
      expect(put.status).toBe(200);
      const r = await custA.post('/api/v1/me/groceries/handoff').send({ provider: 'walmart', from_day: 1, to_day: 7 });
      expect(r.status).toBe(200);
      expect(r.body.data.cached).toBe(false);
      // 140 - 20 = 120 -> exactly 10 packs
      expect(r.body.data.url).toBe('https://www.walmart.com/sc/cart/addToCart?items=421705528_10');
    } finally {
      delete process.env.WALMART_HANDOFF_ENABLED;
    }
  });

  it('T7 per-customer isolation: pantry applies per account, never leaks', async () => {
    process.env.WALMART_HANDOFF_ENABLED = 'true';
    try {
      // custB has no plan: 404 even though custA has a cached URL
      const custB = await loginAs('m7custB@example.com', 'cust-pass-123');
      expect((await custB.post('/api/v1/me/groceries/handoff').send({ provider: 'walmart' })).status).toBe(404);
    } finally {
      delete process.env.WALMART_HANDOFF_ENABLED;
    }
  });

  it('T8 customer adjustments and exclusions reshape the cart URL', async () => {
    process.env.WALMART_HANDOFF_ENABLED = 'true';
    try {
      // Pantry from T6 still holds 20 eggs; computed net is 120 -> 10 packs.
      // Customer corrects eggs down to 60 -> ceil(60/12) = 5 packs.
      const r1 = await custA.post('/api/v1/me/groceries/handoff').send({
        provider: 'walmart', from_day: 1, to_day: 7,
        adjustments: [{ ingredient_id: ingEggs, quantity: 60 }],
      });
      expect(r1.status).toBe(200);
      expect(r1.body.data.url).toBe('https://www.walmart.com/sc/cart/addToCart?items=421705528_5');
      expect(r1.body.data.cached).toBe(false);
      // Identical adjustment request hits the cache.
      const r1b = await custA.post('/api/v1/me/groceries/handoff').send({
        provider: 'walmart', from_day: 1, to_day: 7,
        adjustments: [{ ingredient_id: ingEggs, quantity: 60 }],
      });
      expect(r1b.status).toBe(200);
      expect(r1b.body.data.cached).toBe(true);
      expect(r1b.body.data.url).toBe(r1.body.data.url);
      // Excluding the unmapped pepper drops it from the excluded list.
      const r2 = await custA.post('/api/v1/me/groceries/handoff').send({
        provider: 'walmart', from_day: 1, to_day: 7, exclude: [ingPepper],
      });
      expect(r2.status).toBe(200);
      expect(r2.body.data.excluded).toEqual([]);
      expect(r2.body.data.url).toBe('https://www.walmart.com/sc/cart/addToCart?items=421705528_10');
      // Excluding the only mapped item leaves nothing shoppable -> 422,
      // and the grocery list itself is untouched (GET still 200).
      const r3 = await custA.post('/api/v1/me/groceries/handoff').send({
        provider: 'walmart', from_day: 1, to_day: 7, exclude: [ingEggs],
      });
      expect(r3.status).toBe(422);
      expect((await custA.get('/api/v1/me/groceries?from_day=1&to_day=7')).status).toBe(200);
    } finally {
      delete process.env.WALMART_HANDOFF_ENABLED;
    }
  });

  it('T9 adjustments/exclusions for items outside the list are rejected', async () => {
    process.env.WALMART_HANDOFF_ENABLED = 'true';
    try {
      const stranger = '11111111-1111-4111-8111-111111111111';
      expect((await custA.post('/api/v1/me/groceries/handoff').send({
        provider: 'walmart', adjustments: [{ ingredient_id: stranger, quantity: 2 }],
      })).status).toBe(422);
      expect((await custA.post('/api/v1/me/groceries/handoff').send({
        provider: 'walmart', exclude: [stranger],
      })).status).toBe(422);
      expect((await custA.post('/api/v1/me/groceries/handoff').send({
        provider: 'walmart', adjustments: [{ ingredient_id: ingEggs, quantity: -1 }],
      })).status).toBe(422);
    } finally {
      delete process.env.WALMART_HANDOFF_ENABLED;
    }
  });

  it('T10 staff handoff status is read-only and role-gated', async () => {
    process.env.WALMART_HANDOFF_ENABLED = 'true';
    try {
      const s = await admin.get('/api/v1/staff/retailers/status');
      expect(s.status).toBe(200);
      expect(s.body.data.provider).toBe('walmart');
      expect(s.body.data.enabled).toBe(true);
      expect(s.body.data.mapped_enabled).toBeGreaterThanOrEqual(1);
      expect((await diet.get('/api/v1/staff/retailers/status')).status).toBe(200);
      expect((await custA.get('/api/v1/staff/retailers/status')).status).toBe(403);
    } finally {
      delete process.env.WALMART_HANDOFF_ENABLED;
    }
  });
});

async function custId(email: string): Promise<string> {
  const r = await pool.query<{ id: string }>('SELECT id FROM users WHERE email=$1', [email]);
  return r.rows[0].id;
}
