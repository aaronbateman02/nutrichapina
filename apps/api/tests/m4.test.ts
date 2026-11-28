import './setup.js';
import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { pool } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/auth.js';

const app = buildApp();

async function resetDb(): Promise<void> {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate();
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
  await pool.query('INSERT INTO household_preferences(user_id) VALUES ($1)', [id]);
  return id;
}

let custA = '';
let custB = '';
let ingChicken = '';
let ingRice = '';
let ingMilk = '';
let revClean = '';
let revClean2 = '';
let revMilk = '';
let revDraft = '';
let planA = '';
let progVersion = '';

beforeAll(async () => {
  await resetDb();
  await seedUser('m4admin@example.com', 'admin-pass-123', ['administrator']);
  const diet = await seedUser('m4diet@example.com', 'diet-pass-123', ['dietitian']);
  custA = await seedUser('m4custA@example.com', 'cust-pass-123', ['customer']);
  custB = await seedUser('m4custB@example.com', 'cust-pass-123', ['customer']);
  await pool.query('UPDATE client_profiles SET primary_professional_id=$1 WHERE user_id=$2', [diet, custA]);
});

async function loginAs(email: string, password: string): Promise<ReturnType<typeof request.agent>> {
  const a = request.agent(app);
  const r = await a.post('/api/v1/auth/login').send({ email, password });
  expect(r.status).toBe(200);
  return a;
}

async function mkIngredient(admin: ReturnType<typeof request.agent>, name: string, en: string, es: string, allergen: string | null, conv?: { from_unit: string; to_unit: string; factor: number }): Promise<string> {
  const r = await admin.post('/api/v1/staff/ingredients').send({
    canonical_name: name, category: 'produce', allergen_class: allergen,
    translations: { en, es },
  });
  expect(r.status).toBe(201);
  if (conv) await admin.post(`/api/v1/staff/ingredients/${r.body.data.id as string}/conversions`).send(conv);
  return r.body.data.id as string;
}

async function mkRecipe(diet: ReturnType<typeof request.agent>, slug: string, items: { ingredient_id: string; quantity: number; unit: string }[]): Promise<string> {
  const r = await diet.post('/api/v1/staff/recipes').send({
    slug, title_en: `${slug} EN`, title_es: `${slug} ES`,
    description_en: 'd', description_es: 'd', steps_en: ['Cook.'], steps_es: ['Cocinar.'],
    servings: 1, items,
  });
  expect(r.status).toBe(201);
  const rev = r.body.data.revision_id as string;
  await diet.post(`/api/v1/staff/recipes/revisions/${rev}/submit`).send({});
  expect((await diet.post(`/api/v1/staff/recipes/revisions/${rev}/approve`).send({ allergens_reviewed: true })).status).toBe(200);
  expect((await diet.post(`/api/v1/staff/recipes/revisions/${rev}/publish`).send({})).status).toBe(200);
  return rev;
}

describe('M4 customer experience', () => {
  it('T23 intake round-trips with validation and normalization', async () => {
    const cust = await loginAs('m4custA@example.com', 'cust-pass-123');
    expect((await cust.get('/api/v1/me/intake')).body.data).toBeNull();
    const bad = await cust.put('/api/v1/me/intake').send({ allergies: 'not-an-array' });
    expect(bad.status).toBe(422);
    const ok = await cust.put('/api/v1/me/intake').send({
      goals: ['steady energy'], food_likes: ['beans'], food_dislikes: ['liver'],
      allergies: ['Milk', ' Peanut '], cultural_prefs: 'Guatemalan home cooking', household_notes: 'two kids',
    });
    expect(ok.status).toBe(200);
    const got = await cust.get('/api/v1/me/intake');
    expect(got.body.data.goals).toEqual(['steady energy']);
    expect(got.body.data.allergies).toEqual(['milk', 'peanut']);
    expect((await request(app).get('/api/v1/me/intake')).status).toBe(401);
  });

  it('T24 program assignment plus grocery math with pantry and household scaling', async () => {
    const admin = await loginAs('m4admin@example.com', 'admin-pass-123');
    const diet = await loginAs('m4diet@example.com', 'diet-pass-123');
    ingChicken = await mkIngredient(admin, 'M4 Chicken', 'M4 Chicken', 'Pollo M4', null);
    ingRice = await mkIngredient(admin, 'M4 Rice', 'M4 Rice', 'Arroz M4', null, { from_unit: 'kg', to_unit: 'g', factor: 1000 });
    ingMilk = await mkIngredient(admin, 'M4 Milk', 'M4 Milk', 'Leche M4', 'milk');
    revClean = await mkRecipe(diet, 'm4-clean', [
      { ingredient_id: ingChicken, quantity: 500, unit: 'g' },
      { ingredient_id: ingRice, quantity: 200, unit: 'g' },
    ]);
    revMilk = await mkRecipe(diet, 'm4-milk', [{ ingredient_id: ingMilk, quantity: 250, unit: 'ml' }]);
    revClean2 = await mkRecipe(diet, 'm4-clean2', [{ ingredient_id: ingChicken, quantity: 100, unit: 'g' }]);
    const draft = await diet.post('/api/v1/staff/recipes').send({
      slug: 'm4-draft', title_en: 'Draft', title_es: 'Borrador', description_en: 'd', description_es: 'd',
      steps_en: ['x'], steps_es: ['x'], servings: 1, items: [{ ingredient_id: ingRice, quantity: 10, unit: 'g' }],
    });
    revDraft = draft.body.data.revision_id as string;

    const prog = await admin.post('/api/v1/staff/programs').send({ name: 'M4 7-day' });
    progVersion = prog.body.data.version_id as string;
    const slots = [];
    for (let d = 1; d <= 7; d++) for (const slot of ['breakfast', 'lunch', 'dinner']) {
      slots.push({ day: d, slot, recipe_revision_id: revClean, servings: 1 });
    }
    expect((await admin.put(`/api/v1/staff/programs/versions/${progVersion}/slots`).send({ slots })).status).toBe(200);
    await admin.post(`/api/v1/staff/programs/versions/${progVersion}/submit`).send({});
    await admin.post(`/api/v1/staff/programs/versions/${progVersion}/approve`).send({});
    await admin.post(`/api/v1/staff/programs/versions/${progVersion}/publish`).send({});
    const asg = await admin.post('/api/v1/staff/plans/assign').send({ client_id: custA, program_version_id: progVersion });
    planA = asg.body.data.plan_id as string;

    const cust = await loginAs('m4custA@example.com', 'cust-pass-123');
    await cust.put('/api/v1/me/household').send({
      household_size: 4, shared_dinner: true, cooking_minutes: 30, skill: 'beginner',
      store: 'other', delivery_cadence: 'weekly',
    });
    // no pantry: chicken 500g × 21 slots; rice 200g × 21; dinner ×4 household
    const g0 = await cust.get('/api/v1/me/groceries?from_day=1&to_day=7');
    expect(g0.status).toBe(200);
    const byId: Record<string, { quantity: number }> = {};
    for (const it of g0.body.data.items as { ingredient_id: string; quantity: number }[]) byId[it.ingredient_id] = it;
    // breakfast+lunch: 500×14 + dinner: 500×7×4 = 7000+14000 = 21000
    expect(byId[ingChicken].quantity).toBe(21000);
    expect(byId[ingRice].quantity).toBe(8400);
    // pantry 1kg rice (with kg→g conversion) subtracts 1000g
    expect((await cust.put('/api/v1/me/pantry').send({ items: [{ ingredient_id: ingRice, quantity: 1, unit: 'kg' }] })).status).toBe(200);
    const g1 = await cust.get('/api/v1/me/groceries?from_day=1&to_day=7');
    const r1 = (g1.body.data.items as { ingredient_id: string; quantity: number }[]).find((x) => x.ingredient_id === ingRice);
    expect(r1!.quantity).toBe(7400);
    // pantry in unknown unit with no conversion: flagged, not subtracted
    await cust.put('/api/v1/me/pantry').send({ items: [{ ingredient_id: ingChicken, quantity: 2, unit: 'parcel' }] });
    const g2 = await cust.get('/api/v1/me/groceries?from_day=1&to_day=7');
    const c2 = (g2.body.data.items as { ingredient_id: string; quantity: number; unconverted: boolean }[]).find((x) => x.ingredient_id === ingChicken);
    expect(c2!.quantity).toBe(21000);
    expect(c2!.unconverted).toBe(true);
    expect((await cust.put('/api/v1/me/pantry').send({ items: [{ ingredient_id: '00000000-0000-0000-0000-000000000000', quantity: 1, unit: 'g' }] })).status).toBe(422);
    // customer B has no plan
    const custB = await loginAs('m4custB@example.com', 'cust-pass-123');
    expect((await custB.get('/api/v1/me/groceries')).status).toBe(404);
    expect((await custB.get(`/api/v1/me/plans/${planA}`)).status).toBe(404);
  });

  it('T25 swaps respect publication and allergies', async () => {
    const cust = await loginAs('m4custA@example.com', 'cust-pass-123');
    // custA is allergic to milk (T23) → milk recipe blocked with named allergens
    const blocked = await cust.post(`/api/v1/me/plans/${planA}/meals/swap`).send({ day: 1, slot: 'breakfast', recipe_revision_id: revMilk });
    expect(blocked.status).toBe(422);
    expect(blocked.body.data.blocked_allergens).toContain('milk');
    // unpublished revision rejected
    expect((await cust.post(`/api/v1/me/plans/${planA}/meals/swap`).send({ day: 1, slot: 'breakfast', recipe_revision_id: revDraft })).status).toBe(422);
    // clean swap works, persists on the plan, and moves grocery math
    await cust.put('/api/v1/me/pantry').send({ items: [] });
    const ok = await cust.post(`/api/v1/me/plans/${planA}/meals/swap`).send({ day: 1, slot: 'lunch', recipe_revision_id: revClean2 });
    expect(ok.status).toBe(200);
    const det = await cust.get(`/api/v1/me/plans/${planA}`);
    const cell = (det.body.data.meals as { day: number; slot: string; recipe_revision_id: string }[]).find((m) => m.day === 1 && m.slot === 'lunch');
    expect(cell!.recipe_revision_id).toBe(revClean2);
    const gAfter = await cust.get('/api/v1/me/groceries?from_day=1&to_day=7');
    const chAfter = (gAfter.body.data.items as { ingredient_id: string; quantity: number }[]).find((x) => x.ingredient_id === ingChicken);
    expect(chAfter!.quantity).toBe(20600);
    // other customer's plan is invisible
    const custB = await loginAs('m4custB@example.com', 'cust-pass-123');
    expect((await custB.post(`/api/v1/me/plans/${planA}/meals/swap`).send({ day: 1, slot: 'breakfast', recipe_revision_id: revClean })).status).toBe(404);
  });

  it('T26 tracking completions and reflections persist', async () => {
    const cust = await loginAs('m4custA@example.com', 'cust-pass-123');
    expect((await cust.post('/api/v1/me/completions').send({ plan_id: planA, day: 1, slot: 'breakfast' })).status).toBe(201);
    // idempotent repeat
    expect((await cust.post('/api/v1/me/completions').send({ plan_id: planA, day: 1, slot: 'breakfast' })).status).toBe(201);
    expect((await cust.post('/api/v1/me/completions').send({ plan_id: '00000000-0000-0000-0000-000000000000', day: 1, slot: 'breakfast' })).status).toBe(404);
    const r1 = await cust.post('/api/v1/me/reflections').send({ week_start: '2026-11-23', mood: 'good', body: 'Ate together twice.' });
    expect(r1.status).toBe(201);
    expect((await cust.post('/api/v1/me/reflections').send({ week_start: 'not-a-date', mood: 'good' })).status).toBe(422);
    const prog = await cust.get('/api/v1/me/progress');
    expect((prog.body.data.completions as unknown[]).length).toBe(1);
    expect((prog.body.data.reflections as { mood: string }[])[0].mood).toBe('good');
    expect((await cust.delete('/api/v1/me/completions').send({ plan_id: planA, day: 1, slot: 'breakfast' })).status).toBe(200);
    expect(((await cust.get('/api/v1/me/progress')).body.data.completions as unknown[]).length).toBe(0);
    const custB = await loginAs('m4custB@example.com', 'cust-pass-123');
    expect(((await custB.get('/api/v1/me/progress')).body.data.completions as unknown[]).length).toBe(0);
  });

  it('T27 pantry replace semantics and grocery windows', async () => {
    const cust = await loginAs('m4custA@example.com', 'cust-pass-123');
    await cust.put('/api/v1/me/pantry').send({ items: [{ ingredient_id: ingRice, quantity: 500, unit: 'g' }] });
    await cust.put('/api/v1/me/pantry').send({ items: [] });
    const pan = await cust.get('/api/v1/me/pantry');
    expect(pan.body.data).toEqual([]);
    const w = await cust.get('/api/v1/me/groceries?from_day=6&to_day=7');
    expect(w.body.data.from_day).toBe(6);
    // days 6-7: 2 days × 3 slots; chicken: 500×4 non-dinner + 500×4×4 dinner... per-day: b+l 500×2=1000, dinner 500×4=2000 → 3000/day → 6000
    const c = (w.body.data.items as { ingredient_id: string; quantity: number }[]).find((x) => x.ingredient_id === ingChicken);
    expect(c!.quantity).toBe(6000);
    expect((await cust.get('/api/v1/me/groceries?from_day=7&to_day=1')).status).toBe(422);
  });

  it('T28 public catalog, recipe list, and staff client slices', async () => {
    const admin = await loginAs('m4admin@example.com', 'admin-pass-123');
    const diet = await loginAs('m4diet@example.com', 'diet-pass-123');
    const agentB = await loginAs('m4custB@example.com', 'cust-pass-123');
    const empty = await request(app).get('/api/v1/public/packages');
    expect(empty.status).toBe(200);
    expect(empty.body.data).toEqual([]);
    const rl = await agentB.get('/api/v1/me/recipes');
    expect(rl.status).toBe(200);
    expect((rl.body.data as { title: string }[]).some((r) => r.title.includes('m4-clean'))).toBe(true);
    expect((await request(app).get('/api/v1/me/recipes')).status).toBe(401);
    const adminIntake = await admin.get(`/api/v1/staff/clients/${custA}/intake`);
    expect(adminIntake.status).toBe(200);
    expect(adminIntake.body.data.allergies).toEqual(['milk', 'peanut']);
    expect((await diet.get(`/api/v1/staff/clients/${custA}/intake`)).status).toBe(200);
    expect((await diet.get(`/api/v1/staff/clients/${custB}/intake`)).status).toBe(403);
    const plans = await diet.get(`/api/v1/staff/clients/${custA}/plans`);
    expect(plans.status).toBe(200);
    expect((plans.body.data as { meals: unknown[] }[])[0].meals.length).toBe(21);
    const prog = await diet.get(`/api/v1/staff/clients/${custA}/progress`);
    expect(prog.status).toBe(200);
    expect(Array.isArray(prog.body.data.completions)).toBe(true);
    expect((await agentB.get(`/api/v1/staff/clients/${custA}/intake`)).status).toBe(403);
  });

  it('T29 expired or revoked program access closes plan and recipe reads', async () => {
    const cust = await loginAs('m4custA@example.com', 'cust-pass-123');
    expect((await cust.get(`/api/v1/me/plans/${planA}`)).status).toBe(200);
    // expire the entitlement: detail + recipe go dark, list still shows the plan
    await pool.query("UPDATE entitlements SET valid_to=now() - interval '1 day' WHERE client_id=$1 AND kind='program_access'", [custA]);
    expect((await cust.get(`/api/v1/me/plans/${planA}`)).status).toBe(404);
    expect((await cust.get(`/api/v1/me/recipes/${revClean}`)).status).toBe(404);
    expect((await cust.get('/api/v1/me/plans')).status).toBe(200);
    // revoke entirely (cancellation): still dark
    await pool.query("DELETE FROM entitlements WHERE client_id=$1 AND kind='program_access'", [custA]);
    expect((await cust.get(`/api/v1/me/plans/${planA}`)).status).toBe(404);
    // restore access the way a new assignment would (NULL source = staff grant)
    await pool.query("INSERT INTO entitlements(client_id,kind,source_order_id,valid_from,valid_to) VALUES ($1,'program_access',NULL,now(),NULL)", [custA]);
    expect((await cust.get(`/api/v1/me/plans/${planA}`)).status).toBe(200);
  });
});
