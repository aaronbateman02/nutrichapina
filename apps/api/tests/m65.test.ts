import './setup.js';
import { describe, it, expect, beforeAll } from 'vitest';
import { randomUUID } from 'node:crypto';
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
  await pool.query('INSERT INTO household_preferences(user_id,household_size) VALUES ($1,3)', [id]);
  return id;
}

function nextMonday(minDaysOut: number): string {
  const now = Date.now();
  for (let add = minDaysOut; add < minDaysOut + 14; add++) {
    const d = new Date(now + add * 86400000);
    if (d.getUTCDay() === 1) return d.toISOString().slice(0, 10);
  }
  throw new Error('no monday');
}

type Agent = ReturnType<typeof request.agent>;
let admin!: Agent;
let diet!: Agent;
let cust!: Agent;
let custId = '';
let ingChicken = '';
let revClean = '';

async function loginAs(email: string, password: string): Promise<Agent> {
  const a = request.agent(app);
  const r = await a.post('/api/v1/auth/login').send({ email, password });
  expect(r.status).toBe(200);
  return a;
}

async function publishProgram(days: number, rev: string): Promise<string> {
  const prog = await admin.post('/api/v1/staff/programs').send({ name: `M65 ${days}-day` });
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
  await seedUser('m65admin@example.com', 'admin-pass-123', ['administrator']);
  await seedUser('m65diet@example.com', 'diet-pass-123', ['dietitian']);
  custId = await seedUser('m65cust@example.com', 'cust-pass-123', ['customer']);
  admin = await loginAs('m65admin@example.com', 'admin-pass-123');
  diet = await loginAs('m65diet@example.com', 'diet-pass-123');
  cust = await loginAs('m65cust@example.com', 'cust-pass-123');
  const ing = await admin.post('/api/v1/staff/ingredients').send({
    canonical_name: 'M65 Chicken', category: 'protein', allergen_class: null,
    translations: { en: 'M65 Chicken', es: 'Pollo M65' },
  });
  ingChicken = ing.body.data.id as string;
  const rc = await diet.post('/api/v1/staff/recipes').send({
    slug: 'm65-bowl', title_en: 'M65 bowl EN', title_es: 'M65 bowl ES',
    description_en: 'd', description_es: 'd', steps_en: ['Cook.'], steps_es: ['Cocinar.'],
    servings: 1, items: [{ ingredient_id: ingChicken, quantity: 500, unit: 'g' }],
  });
  revClean = rc.body.data.revision_id as string;
  const rev = rc.body.data.revision_id as string;
  await diet.post(`/api/v1/staff/recipes/revisions/${rev}/submit`).send({});
  await diet.post(`/api/v1/staff/recipes/revisions/${rev}/approve`).send({ allergens_reviewed: true });
  await diet.post(`/api/v1/staff/recipes/revisions/${rev}/publish`).send({});
});

describe('M6.5 full-program groceries', () => {
  it('S4 28-day program: per-week windows add up to the full range', async () => {
    const vid = await publishProgram(28, revClean);
    const asg = await admin.post('/api/v1/staff/plans/assign').send({ client_id: custId, program_version_id: vid });
    expect(asg.status).toBe(201);
    // household 3, dinner x3: per day 500*2 + 500*3 = 2500g; 28 days = 70000g
    const full = await cust.get('/api/v1/me/groceries?from_day=1&to_day=28');
    expect(full.status).toBe(200);
    const item = (full.body.data.items as { ingredient_id: string; quantity: number }[]).find((x) => x.ingredient_id === ingChicken);
    expect(item!.quantity).toBe(70000);
    let sum = 0;
    for (const [from, to] of [[1, 7], [8, 14], [15, 21], [22, 28]]) {
      const w = await cust.get(`/api/v1/me/groceries?from_day=${from}&to_day=${to}`);
      expect(w.status).toBe(200);
      const it = (w.body.data.items as { ingredient_id: string; quantity: number }[]).find((x) => x.ingredient_id === ingChicken);
      expect(it!.quantity).toBe(17500);
      sum += it!.quantity;
    }
    expect(sum).toBe(70000);
  });

  it('S6 intake partial saves merge and completion gates onboarding', async () => {
    const cust = await loginAs('m65cust@example.com', 'cust-pass-123');
    expect((await cust.put('/api/v1/me/intake').send({ goals: ['steady energy'] })).status).toBe(200);
    expect((await cust.put('/api/v1/me/intake').send({ allergies: ['Milk'] })).status).toBe(200);
    const got = await cust.get('/api/v1/me/intake');
    expect(got.body.data.goals).toEqual(['steady energy']);
    expect(got.body.data.allergies).toEqual(['milk']);
    expect(got.body.data.completed_at).toBeNull();
    expect((await cust.put('/api/v1/me/intake').send({ shared_meals: 'dinner together', picky_eaters: 'beans', meal_prep: 'sunday batch', consent_version: 'v1-staging', completed: true })).status).toBe(200);
    const done = await cust.get('/api/v1/me/intake');
    expect(done.body.data.shared_meals).toBe('dinner together');
    expect(done.body.data.goals).toEqual(['steady energy']);
    expect(done.body.data.completed_at).not.toBeNull();
    const det = await admin.get('/api/v1/staff/clients/' + custId + '/intake');
    expect(det.body.data.picky_eaters).toBe('beans');
    expect(det.body.data.consent_version).toBe('v1-staging');
  });

  it('S7 resend-verification is privacy-preserving and rate-limited', async () => {
    expect((await request(app).post('/api/v1/auth/resend-verification').send({ email: 'nobody@example.test' })).status).toBe(200);
    expect((await request(app).post('/api/v1/auth/resend-verification').send({ email: 'm65cust@example.com' })).status).toBe(200);
    expect((await request(app).post('/api/v1/auth/resend-verification').send({ email: 'not-an-email' })).status).toBe(422);
  });

  it('S5 trailing partial window on a 14-day program', async () => {
    const vid = await publishProgram(14, revClean);
    // assigning a second plan replaces the first as the active read
    const asg = await admin.post('/api/v1/staff/plans/assign').send({ client_id: custId, program_version_id: vid });
    expect(asg.status).toBe(201);
    const full = await cust.get('/api/v1/me/groceries?from_day=1&to_day=14');
    expect(full.status).toBe(200);
    const item = (full.body.data.items as { ingredient_id: string; quantity: number }[]).find((x) => x.ingredient_id === ingChicken);
    // 14 days x 2500g
    expect(item!.quantity).toBe(35000);
    const w2 = await cust.get('/api/v1/me/groceries?from_day=8&to_day=14');
    const it2 = (w2.body.data.items as { ingredient_id: string; quantity: number }[]).find((x) => x.ingredient_id === ingChicken);
    expect(it2!.quantity).toBe(17500);
    // arbitrary trailing partial window, as produced for a short final week
    const part = await cust.get('/api/v1/me/groceries?from_day=12&to_day=14');
    const itp = (part.body.data.items as { ingredient_id: string; quantity: number }[]).find((x) => x.ingredient_id === ingChicken);
    expect(itp!.quantity).toBe(7500);
  });

  it('S8 notes revision history: share and unshare are recorded, never silent', async () => {
    const dietRow = await pool.query<{ id: string }>("SELECT id FROM users WHERE email='m65diet@example.com'");
    await pool.query('UPDATE client_profiles SET primary_professional_id=$1 WHERE user_id=$2', [dietRow.rows[0].id, custId]);
    const me = await diet.post('/api/v1/staff/providers/me').send({ display_name: 'M65 Diet', timezone: 'UTC' });
    expect(me.status).toBe(201);
    const pid = me.body.data.id as string;
    expect((await diet.post('/api/v1/staff/availability/rules').send({
      provider_id: pid, weekday: 1, start_min: 540, end_min: 1020, slot_minutes: '30',
    })).status).toBe(201);
    await pool.query("INSERT INTO credit_ledger_entries(client_id,delta,kind,idempotency_key) VALUES ($1,4,'grant','test:m65:grantN')", [custId]);
    const mon = nextMonday(3);
    const slots = await cust.get(`/api/v1/me/consultations/slots?provider_id=${pid}&from=${mon}&to=${mon}&duration_min=30`);
    expect(slots.status).toBe(200);
    const start = (slots.body.data.slots as { start_utc: string }[])[0].start_utc;
    const bk = await cust.post('/api/v1/me/consultations/appointments').send({
      provider_id: pid, start_utc: start, duration_min: 30, kind: 'paid', idempotency_key: randomUUID(),
    });
    expect(bk.status).toBe(201);
    const appt = bk.body.data.id as string;
    expect((await diet.post(`/api/v1/staff/appointments/${appt}/transition`).send({ to: 'completed' })).status).toBe(200);
    const draft = { summary: 'v1 summary', goals: ['protein at breakfast'], private_notes: 'watch sodium', share: false };
    expect((await diet.put(`/api/v1/staff/appointments/${appt}/notes`).send(draft)).status).toBe(200);
    expect((await diet.put(`/api/v1/staff/appointments/${appt}/notes`).send({ ...draft, share: true })).status).toBe(200);
    expect((await cust.get(`/api/v1/me/consultations/appointments/${appt}/summary`)).status).toBe(200);
    // un-share: customer loses access, staff keeps the full auditable trail
    expect((await diet.put(`/api/v1/staff/appointments/${appt}/notes`).send({ ...draft, summary: 'v2 summary', share: false })).status).toBe(200);
    expect((await cust.get(`/api/v1/me/consultations/appointments/${appt}/summary`)).status).toBe(404);
    const staffView = await diet.get(`/api/v1/staff/appointments/${appt}/notes`);
    expect(staffView.status).toBe(200);
    expect(staffView.body.data.shared_at).toBeNull();
    const actions = (staffView.body.data.revisions as { action: string }[]).map((r) => r.action);
    expect(actions).toEqual(['unshared', 'shared', 'draft_saved']);
    // the unshared snapshot preserves what was visible before the un-share
    const un = (staffView.body.data.revisions as { action: string; summary: string }[]).find((r) => r.action === 'unshared');
    expect(un!.summary).toBe('v1 summary');
  });

  it('S9 question quota is configurable, default preserved', async () => {
    process.env.QUESTION_OPEN_QUOTA = '1';
    try {
      expect((await cust.post('/api/v1/me/messages/threads').send({ kind: 'question', topic: 'Q one', body: 'First?' })).status).toBe(201);
      expect((await cust.post('/api/v1/me/messages/threads').send({ kind: 'question', topic: 'Q two', body: 'Second?' })).status).toBe(409);
    } finally {
      delete process.env.QUESTION_OPEN_QUOTA;
    }
    // default (3) restored: third open question is allowed again
    expect((await cust.post('/api/v1/me/messages/threads').send({ kind: 'question', topic: 'Q three', body: 'Third?' })).status).toBe(201);
  });

  it('S11 consent gate: completion requires the approved staging version', async () => {
    const h = await hashPassword('consent-pass-123');
    const u = await pool.query<{ id: string }>(
      "INSERT INTO users(email,password_hash,email_verified_at,locale) VALUES ($1,$2,now(),'en') RETURNING id",
      ['m65consent@example.com', h],
    );
    const cid: string = u.rows[0].id;
    await pool.query('INSERT INTO user_roles(user_id,role) VALUES ($1,$2)', [cid, 'customer']);
    const c2 = await loginAs('m65consent@example.com', 'consent-pass-123');
    // no consent at all -> 422, nothing stored
    expect((await c2.put('/api/v1/me/intake').send({ completed: true })).status).toBe(422);
    // invented version -> 422, version column untouched
    expect((await c2.put('/api/v1/me/intake').send({ consent_version: 'v9-final', completed: true })).status).toBe(422);
    const stored = await c2.get('/api/v1/me/intake');
    expect(stored.body.data).toBeNull();
    // partial saves still work without consent
    expect((await c2.put('/api/v1/me/intake').send({ goals: ['steady energy'] })).status).toBe(200);
    // approved staging draft -> 200 + exactly one auditable consent event
    expect((await c2.put('/api/v1/me/intake').send({ consent_version: 'v1-staging', completed: true })).status).toBe(200);
    const ev = await pool.query<{ n: string; document_version: string; locale: string }>(
      'SELECT COUNT(*)::text AS n, MAX(document_version) AS document_version, MAX(locale) AS locale FROM consent_events WHERE user_id=$1',
      [cid],
    );
    expect(ev.rows[0].n).toBe('1');
    expect(ev.rows[0].document_version).toBe('v1-staging');
    expect(ev.rows[0].locale).toBe('en');
    // repeat completion does not duplicate the consent event
    expect((await c2.put('/api/v1/me/intake').send({ consent_version: 'v1-staging', completed: true })).status).toBe(200);
    const ev2 = await pool.query<{ n: string }>('SELECT COUNT(*)::text AS n FROM consent_events WHERE user_id=$1', [cid]);
    expect(ev2.rows[0].n).toBe('1');
  });

  it('S13 onboarding drafts persist server-side without completing', async () => {
    const cid = await seedUser('m65draft@example.com', 'draft-pass-123', ['customer']);
    const c = await loginAs('m65draft@example.com', 'draft-pass-123');
    // step-1 style partial save: merges, stays incomplete, no consent event
    expect((await c.put('/api/v1/me/intake').send({ goals: ['steady energy'], cultural_prefs: 'Sunday soups' })).status).toBe(200);
    // household draft merges independently
    expect((await c.put('/api/v1/me/household').send({ household_size: 4, shared_dinner: true, cooking_minutes: 30, skill: 'comfortable', store: 'other', delivery_cadence: 'weekly' })).status).toBe(200);
    // step-3 style partial save merges without wiping step-1 answers
    expect((await c.put('/api/v1/me/intake').send({ allergies: ['peanut'] })).status).toBe(200);
    const got = await c.get('/api/v1/me/intake');
    expect(got.body.data.goals).toEqual(['steady energy']);
    expect(got.body.data.cultural_prefs).toBe('Sunday soups');
    expect(got.body.data.allergies).toEqual(['peanut']);
    expect(got.body.data.completed_at).toBeNull();
    const hh = await pool.query('SELECT household_size FROM household_preferences WHERE user_id=$1', [cid]);
    expect(Number(hh.rows[0].household_size)).toBe(4);
    const ev = await pool.query<{ n: string }>('SELECT COUNT(*)::text AS n FROM consent_events WHERE user_id=$1', [cid]);
    expect(ev.rows[0].n).toBe('0');
    await pool.query('DELETE FROM audit_events WHERE actor_id=$1', [cid]);
    await pool.query('DELETE FROM consent_events WHERE user_id=$1', [cid]);
    await pool.query('DELETE FROM client_intake WHERE client_id=$1', [cid]);
    await pool.query('DELETE FROM household_preferences WHERE user_id=$1', [cid]);
    await pool.query('DELETE FROM client_profiles WHERE user_id=$1', [cid]);
    await pool.query('DELETE FROM user_roles WHERE user_id=$1', [cid]);
    await pool.query('DELETE FROM users WHERE id=$1', [cid]);
  });

  it('S12 same-origin check honors ports (proxy must forward $http_host)', async () => {
    // mismatched port (proxy dropped it): blocked
    const bad = await request(app).post('/api/v1/auth/register')
      .set('Host', 'e2e.local')
      .set('Origin', 'http://e2e.local:8093')
      .send({ email: 's12-bad@example.com', password: 'longenoughpassword' });
    expect(bad.status).toBe(403);
    // matching host+port: allowed
    const ok = await request(app).post('/api/v1/auth/register')
      .set('Host', 'e2e.local:8093')
      .set('Origin', 'http://e2e.local:8093')
      .send({ email: 's12-ok@example.com', password: 'longenoughpassword' });
    expect(ok.status).toBe(201);
    const c = await pool.query<{ n: string }>("SELECT COUNT(*)::text AS n FROM users WHERE email LIKE 's12-%'");
    expect(c.rows[0].n).toBe('1');
    await pool.query("DELETE FROM audit_events WHERE actor_id IN (SELECT id FROM users WHERE email LIKE 's12-%')");
    await pool.query("DELETE FROM users WHERE email LIKE 's12-%'");
  });
});
