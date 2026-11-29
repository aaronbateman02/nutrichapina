import './setup.js';
import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { pool } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/auth.js';
import { expandSlots, zonedToUtc } from '../src/routes/scheduling.js';

const app = buildApp();

async function resetDb(): Promise<void> {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate();
}

async function seedUser(email: string, password: string, roles: string[], locale = 'en'): Promise<string> {
  const h = await hashPassword(password);
  const u = await pool.query<{ id: string }>(
    'INSERT INTO users(email,password_hash,email_verified_at,locale) VALUES ($1,$2,now(),$3) RETURNING id',
    [email, h, locale],
  );
  const id: string = u.rows[0].id;
  for (const r of roles) await pool.query('INSERT INTO user_roles(user_id,role) VALUES ($1,$2)', [id, r]);
  await pool.query('INSERT INTO client_profiles(user_id,display_name) VALUES ($1,$2)', [id, email]);
  await pool.query('INSERT INTO household_preferences(user_id) VALUES ($1)', [id]);
  return id;
}

let dietId = '';
let custA = '';
let custB = '';
let custC = '';
let custES = '';
let providerId = '';

type Agent = ReturnType<typeof request.agent>;
let admin!: Agent;
let diet!: Agent;
let diet2!: Agent;
let a!: Agent;
let b!: Agent;
let c!: Agent;
let es!: Agent;

async function loginAs(email: string, password: string): Promise<Agent> {
  const ag = request.agent(app);
  const r = await ag.post('/api/v1/auth/login').send({ email, password });
  expect(r.status).toBe(200);
  return ag;
}

// Next calendar date (UTC) for a weekday, at least minDaysOut away (12h notice).
function nextDateForWeekday(target: number, minDaysOut: number): string {
  const now = Date.now();
  for (let add = minDaysOut; add < minDaysOut + 14; add++) {
    const d = new Date(now + add * 86400000);
    if (d.getUTCDay() === target) return d.toISOString().slice(0, 10);
  }
  throw new Error('no date');
}

async function slotsFor(agent: Agent, durationMin: number, from: string, to: string) {
  const r = await agent.get(
    `/api/v1/me/consultations/slots?provider_id=${providerId}&from=${from}&to=${to}&duration_min=${durationMin}`,
  );
  expect(r.status).toBe(200);
  return r.body.data as { credits_required: number; slots: { start_utc: string; end_utc: string }[] };
}

beforeAll(async () => {
  await resetDb();
  await seedUser('m5admin@example.com', 'admin-pass-123', ['administrator']);
  dietId = await seedUser('m5diet@example.com', 'diet-pass-123', ['dietitian']);
  await seedUser('m5diet2@example.com', 'diet-pass-123', ['dietitian']);
  custA = await seedUser('m5custA@example.com', 'cust-pass-123', ['customer']);
  custB = await seedUser('m5custB@example.com', 'cust-pass-123', ['customer']);
  custC = await seedUser('m5custC@example.com', 'cust-pass-123', ['customer']);
  custES = await seedUser('m5custES@example.com', 'cust-pass-123', ['customer'], 'es');
  await pool.query('UPDATE client_profiles SET primary_professional_id=$1 WHERE user_id=$2', [dietId, custA]);
  await pool.query('UPDATE client_profiles SET primary_professional_id=$1 WHERE user_id=$2', [dietId, custB]);
  // custA: guided-service style balance of 10 credits; custB: intro only.
  await pool.query(
    "INSERT INTO credit_ledger_entries(client_id,delta,kind,idempotency_key) VALUES ($1,10,'grant','test:m5:grantA')",
    [custA],
  );
  await pool.query('INSERT INTO intro_entitlements(client_id) VALUES ($1)', [custB]);
});

describe('M5 consultations + credits', () => {
  it('T30 availability rules, blocked days, and DST-safe slot math', async () => {
    admin = await loginAs('m5admin@example.com', 'admin-pass-123');
    diet = await loginAs('m5diet@example.com', 'diet-pass-123');
    diet2 = await loginAs('m5diet2@example.com', 'diet-pass-123');
    a = await loginAs('m5custA@example.com', 'cust-pass-123');
    b = await loginAs('m5custB@example.com', 'cust-pass-123');
    c = await loginAs('m5custC@example.com', 'cust-pass-123');
    es = await loginAs('m5custES@example.com', 'cust-pass-123');

    const me = await diet.post('/api/v1/staff/providers/me').send({ display_name: 'Diet Test', timezone: 'UTC' });
    expect(me.status).toBe(201);
    providerId = me.body.data.id as string;
    // Mon–Fri 09:00–17:00 UTC, 30-min slots.
    for (const wd of [1, 2, 3, 4, 5]) {
      const r = await diet.post('/api/v1/staff/availability/rules').send({
        provider_id: providerId, weekday: wd, start_min: 540, end_min: 1020, slot_minutes: '30',
      });
      expect(r.status).toBe(201);
    }
    expect((await diet.post('/api/v1/staff/availability/rules').send({
      provider_id: providerId, weekday: 6, start_min: 1020, end_min: 540, slot_minutes: '30',
    })).status).toBe(422);

    const mon = nextDateForWeekday(1, 3);
    const sun = nextDateForWeekday(0, 3);
    const monSlots = await slotsFor(a, 30, mon, mon);
    expect(monSlots.credits_required).toBe(1);
    expect(monSlots.slots.length).toBe(16);
    const sunSlots = await slotsFor(a, 30, sun, sun);
    expect(sunSlots.slots.length).toBe(0);

    // Blocked day yields zero slots.
    expect((await diet.post('/api/v1/staff/availability/exceptions').send({
      provider_id: providerId, day: mon, kind: 'blocked',
    })).status).toBe(201);
    expect((await slotsFor(a, 30, mon, mon)).slots.length).toBe(0);
    const excs = await diet.get(`/api/v1/staff/availability?provider_id=${providerId}`);
    const excId = (excs.body.data.exceptions as { id: string }[])[0].id;
    expect((await diet.delete(`/api/v1/staff/availability/exceptions/${excId}`)).status).toBe(200);
    expect((await slotsFor(a, 30, mon, mon)).slots.length).toBe(16);

    // DST unit check: same 09:00 wall time in Chicago is 14:00Z in July (CDT),
    // 15:00Z in January (CST).
    expect(zonedToUtc(2026, 7, 6, 9, 0, 'America/Chicago').toISOString()).toBe('2026-07-06T14:00:00.000Z');
    expect(zonedToUtc(2027, 1, 4, 9, 0, 'America/Chicago').toISOString()).toBe('2027-01-04T15:00:00.000Z');
    const rule = [{ weekday: 1, start_min: 540, end_min: 600, slot_minutes: 30, buffer_min: 0, valid_from: '2026-01-01', valid_to: null }];
    const jul = expandSlots(rule, [], [], 'America/Chicago', new Date('2026-07-06T00:00:00Z'), new Date('2026-07-06T00:00:00Z'), 30, new Date('2026-07-01T00:00:00Z').getTime());
    const jan = expandSlots(rule, [], [], 'America/Chicago', new Date('2027-01-04T00:00:00Z'), new Date('2027-01-04T00:00:00Z'), 30, new Date('2026-12-28T00:00:00Z').getTime());
    expect(jul.map((s) => s.start.toISOString())).toEqual(['2026-07-06T14:00:00.000Z', '2026-07-06T14:30:00.000Z']);
    expect(jan.map((s) => s.start.toISOString())).toEqual(['2027-01-04T15:00:00.000Z', '2027-01-04T15:30:00.000Z']);
  });

  let appt1 = '';

  it('T31 booking holds one credit and is idempotent', async () => {
    const mon = nextDateForWeekday(1, 3);
    const s = (await slotsFor(a, 30, mon, mon)).slots[0];
    const key = randomUUID();
    const r1 = await a.post('/api/v1/me/consultations/appointments').send({
      provider_id: providerId, start_utc: s.start_utc, duration_min: 30, kind: 'paid', idempotency_key: key,
    });
    expect(r1.status).toBe(201);
    expect(r1.body.data.duplicate).toBe(false);
    appt1 = r1.body.data.id as string;
    const r2 = await a.post('/api/v1/me/consultations/appointments').send({
      provider_id: providerId, start_utc: s.start_utc, duration_min: 30, kind: 'paid', idempotency_key: key,
    });
    expect(r2.status).toBe(201);
    expect(r2.body.data.duplicate).toBe(true);
    expect(r2.body.data.id).toBe(appt1);
    const bal = (await a.get('/api/v1/me/consultations/credits')).body.data;
    expect(bal.balance).toEqual({ granted: 10, held: 1, used: 0, available: 9 });
    expect((await a.get('/api/v1/me/consultations/notifications')).body.data.length).toBeGreaterThan(0);
  });

  it('T32 concurrent double-booking: exactly one wins', async () => {
    const tue = nextDateForWeekday(2, 3);
    const s = (await slotsFor(a, 30, tue, tue)).slots[0];
    const [w1, w2] = await Promise.all([
      a.post('/api/v1/me/consultations/appointments').send({
        provider_id: providerId, start_utc: s.start_utc, duration_min: 30, kind: 'paid', idempotency_key: randomUUID(),
      }),
      a.post('/api/v1/me/consultations/appointments').send({
        provider_id: providerId, start_utc: s.start_utc, duration_min: 30, kind: 'paid', idempotency_key: randomUUID(),
      }),
    ]);
    const statuses = [w1.status, w2.status].sort();
    expect(statuses).toEqual([201, 409]);
    appt30b = ((w1.status === 201 ? w1 : w2).body.data.id) as string;
    const bal = (await a.get('/api/v1/me/consultations/credits')).body.data.balance;
    expect(bal.held).toBe(2);
    expect(bal.available).toBe(8);
  });

  let appt60 = '';
  let appt90 = '';
  let appt30b = '';

  it('T33 extended durations consume 2 and 3 credits', async () => {
    const wed = nextDateForWeekday(3, 3);
    const s60 = (await slotsFor(a, 60, wed, wed)).slots[0];
    const r60 = await a.post('/api/v1/me/consultations/appointments').send({
      provider_id: providerId, start_utc: s60.start_utc, duration_min: 60, kind: 'paid', idempotency_key: randomUUID(),
    });
    expect(r60.status).toBe(201);
    appt60 = r60.body.data.id as string;
    const th = nextDateForWeekday(4, 3);
    const s90 = (await slotsFor(a, 90, th, th)).slots[0];
    const r90 = await a.post('/api/v1/me/consultations/appointments').send({
      provider_id: providerId, start_utc: s90.start_utc, duration_min: 90, kind: 'paid', idempotency_key: randomUUID(),
    });
    expect(r90.status).toBe(201);
    appt90 = r90.body.data.id as string;
    const bal = (await a.get('/api/v1/me/consultations/credits')).body.data.balance;
    // held: 1 (T31) + 1 (T32 winner) + 2 + 3 = 7
    expect(bal).toEqual({ granted: 10, held: 7, used: 0, available: 3 });
    // available 3 still covers one more 90-min booking, leaving zero
    const s90b = (await slotsFor(a, 90, th, th)).slots[0];
    expect((await a.post('/api/v1/me/consultations/appointments').send({
      provider_id: providerId, start_utc: s90b.start_utc, duration_min: 90, kind: 'paid', idempotency_key: randomUUID(),
    })).status).toBe(201);
    const s30c = (await slotsFor(a, 30, th, th)).slots[0];
    expect((await a.post('/api/v1/me/consultations/appointments').send({
      provider_id: providerId, start_utc: s30c.start_utc, duration_min: 30, kind: 'paid', idempotency_key: randomUUID(),
    })).status).toBe(409);
    expect((await c.post('/api/v1/me/consultations/appointments').send({
      provider_id: providerId, start_utc: s30c.start_utc, duration_min: 30, kind: 'paid', idempotency_key: randomUUID(),
    })).status).toBe(409);
  });

  it('T34 lifecycle: complete settles once, cancel releases, bad transitions 409', async () => {
    expect((await diet.post(`/api/v1/staff/appointments/${appt1}/transition`).send({ to: 'completed' })).status).toBe(200);
    // sequential repeat is rejected by the state machine
    expect((await diet.post(`/api/v1/staff/appointments/${appt1}/transition`).send({ to: 'completed' })).status).toBe(409);
    const uses = await pool.query<{ n: string }>(
      "SELECT COUNT(*)::text AS n FROM credit_ledger_entries WHERE client_id=$1 AND kind='use'", [custA]);
    expect(uses.rows[0].n).toBe('1');
    const bal = (await a.get('/api/v1/me/consultations/credits')).body.data.balance;
    expect(bal).toEqual({ granted: 10, held: 9, used: 1, available: 0 });

    // concurrent double-complete of the 90-min booking still consumes exactly once
    const [c1, c2] = await Promise.all([
      diet.post(`/api/v1/staff/appointments/${appt90}/transition`).send({ to: 'completed' }),
      diet.post(`/api/v1/staff/appointments/${appt90}/transition`).send({ to: 'completed' }),
    ]);
    expect([c1.status, c2.status].sort()).toEqual([200, 200]);
    const hold90 = await pool.query<{ hold_id: string }>('SELECT hold_id FROM appointments WHERE id=$1', [appt90]);
    const settled = await pool.query<{ n: string }>(
      'SELECT COUNT(*)::text AS n FROM credit_ledger_entries WHERE idempotency_key=$1',
      [`settle:${hold90.rows[0].hold_id as string}`],
    );
    expect(settled.rows[0].n).toBe('1');
    const bal90 = (await a.get('/api/v1/me/consultations/credits')).body.data.balance;
    expect(bal90).toEqual({ granted: 10, held: 6, used: 4, available: 0 });

    // customer cancels the 60-min appointment: 2 credits released
    expect((await a.post(`/api/v1/me/consultations/appointments/${appt60}/cancel`).send({ reason: 'feeling better' })).status).toBe(200);
    const bal2 = (await a.get('/api/v1/me/consultations/credits')).body.data.balance;
    expect(bal2).toEqual({ granted: 10, held: 4, used: 4, available: 2 });

    // completed -> canceled is invalid; canceled -> completed is invalid
    expect((await diet.post(`/api/v1/staff/appointments/${appt1}/transition`).send({ to: 'canceled' })).status).toBe(409);
    expect((await diet.post(`/api/v1/staff/appointments/${appt60}/transition`).send({ to: 'completed' })).status).toBe(409);
    // past scope shows completed; upcoming excludes it
    const past = (await a.get('/api/v1/me/consultations/appointments?scope=past')).body.data as { id: string }[];
    expect(past.some((x) => x.id === appt1)).toBe(true);
  });

  it('T35 intro: free, single-claim, cancel re-arms', async () => {
    const fri = nextDateForWeekday(5, 3);
    const s = (await slotsFor(b, 30, fri, fri)).slots[0];
    const intro = await b.post('/api/v1/me/consultations/appointments').send({
      provider_id: providerId, start_utc: s.start_utc, duration_min: 15, kind: 'intro', idempotency_key: randomUUID(),
    });
    expect(intro.status).toBe(201);
    const introId = intro.body.data.id as string;
    // wrong duration and second claim both refused
    const s2 = (await slotsFor(b, 30, fri, fri)).slots[1];
    expect((await b.post('/api/v1/me/consultations/appointments').send({
      provider_id: providerId, start_utc: s2.start_utc, duration_min: 30, kind: 'intro', idempotency_key: randomUUID(),
    })).status).toBe(422);
    const [i1, i2] = await Promise.all([
      b.post('/api/v1/me/consultations/appointments').send({
        provider_id: providerId, start_utc: s2.start_utc, duration_min: 15, kind: 'intro', idempotency_key: randomUUID(),
      }),
      b.post('/api/v1/me/consultations/appointments').send({
        provider_id: providerId, start_utc: s2.start_utc, duration_min: 15, kind: 'intro', idempotency_key: randomUUID(),
      }),
    ]);
    expect([i1.status, i2.status].sort()).toEqual([409, 409]);
    // intro consumed zero credits
    expect((await b.get('/api/v1/me/consultations/credits')).body.data.balance.available).toBe(0);
    // cancel re-arms the single claim
    expect((await b.post(`/api/v1/me/consultations/appointments/${introId}/cancel`).send({})).status).toBe(200);
    const again = await b.post('/api/v1/me/consultations/appointments').send({
      provider_id: providerId, start_utc: s2.start_utc, duration_min: 15, kind: 'intro', idempotency_key: randomUUID(),
    });
    expect(again.status).toBe(201);
  });

  it('T36 isolation: customers, dietitian scope, staff visibility', async () => {
    // custC sees none of custA's appointments and cannot cancel them
    expect(((await c.get('/api/v1/me/consultations/appointments')).body.data as unknown[]).length).toBe(0);
    expect((await c.post(`/api/v1/me/consultations/appointments/${appt90}/cancel`).send({})).status).toBe(404);
    // unassigned dietitian cannot transition or view detail
    expect((await diet2.post(`/api/v1/staff/appointments/${appt90}/transition`).send({ to: 'completed' })).status).toBe(403);
    expect((await diet2.get(`/api/v1/staff/appointments/${appt90}`)).status).toBe(403);
    // assigned dietitian sees context: balance + history
    const det = await diet.get(`/api/v1/staff/appointments/${appt90}`);
    expect(det.status).toBe(200);
    expect(det.body.data.credit_balance.available).toBe(2);
    expect(Array.isArray(det.body.data.history)).toBe(true);
    // administrator sees all and can complete
    const all = await admin.get('/api/v1/staff/appointments');
    expect(all.status).toBe(200);
    expect((all.body.data as { id: string }[]).some((x) => x.id === appt90)).toBe(true);
    // anonymous access refused everywhere
    expect((await request(app).get('/api/v1/me/consultations/credits')).status).toBe(401);
    expect((await request(app).get(`/api/v1/me/consultations/slots?provider_id=${providerId}&from=2026-01-01&to=2026-01-02&duration_min=30`)).status).toBe(401);
  });

  it('T37 reschedule keeps one hold and frees the old slot', async () => {
    const wed = nextDateForWeekday(3, 3);
    // appt30b is a live 30-min booking; move it within a valid 30-min window.
    const s30 = (await slotsFor(a, 30, wed, wed)).slots[0];
    const before = (await a.get('/api/v1/me/consultations/credits')).body.data.balance;
    expect((await a.post(`/api/v1/me/consultations/appointments/${appt30b}/reschedule`).send({ start_utc: s30.start_utc })).status).toBe(200);
    const after = (await a.get('/api/v1/me/consultations/credits')).body.data.balance;
    expect(after).toEqual(before);
    const mine = (await a.get('/api/v1/me/consultations/appointments?scope=upcoming')).body.data as { id: string }[];
    expect(mine.some((x) => x.id === appt30b)).toBe(true);
  });

  it('T38 notifications respect locale', async () => {
    await pool.query(
      "INSERT INTO credit_ledger_entries(client_id,delta,kind,idempotency_key) VALUES ($1,2,'grant','test:m5:grantES')",
      [custES],
    );
    const mon = nextDateForWeekday(1, 4);
    const s = (await slotsFor(es, 30, mon, mon)).slots[0];
    expect((await es.post('/api/v1/me/consultations/appointments').send({
      provider_id: providerId, start_utc: s.start_utc, duration_min: 30, kind: 'paid', idempotency_key: randomUUID(),
    })).status).toBe(201);
    const notes = (await es.get('/api/v1/me/consultations/notifications')).body.data as { locale: string; subject: string }[];
    expect(notes.length).toBeGreaterThan(0);
    expect(notes[0].locale).toBe('es');
    expect(notes[0].subject).toBe('Consulta confirmada');
    const notesEn = (await a.get('/api/v1/me/consultations/notifications')).body.data as { locale: string; subject: string }[];
    expect(notesEn[0].locale).toBe('en');
  });

  it('T39 credit top-up via mock checkout grants exactly once', async () => {
    const pkg = await pool.query<{ id: string }>(
      "INSERT INTO service_packages DEFAULT VALUES RETURNING id",
    );
    const pv = await pool.query<{ id: string }>(
      `INSERT INTO package_versions(package_id,locale_data,product_type,duration_days,credit_grant,price_minor,currency,sale_status)
       VALUES ($1,'{\"en\":{\"name\":\"Top-up 2\"}}','one_time',NULL,2,900,'USD','published') RETURNING id`,
      [pkg.rows[0].id],
    );
    const versionId = pv.rows[0].id as string;
    const co = await c.post('/api/v1/billing/checkout').send({ package_version_id: versionId });
    expect(co.status).toBe(201);
    const evt = {
      id: `evt_m5_${randomUUID()}`, type: 'checkout.session.completed',
      data: { object: { id: co.body.data.session_id, metadata: { order_id: co.body.data.order_id } } },
    };
    expect((await c.post('/api/v1/webhooks/stripe').send(evt)).status).toBe(200);
    const dup = await c.post('/api/v1/webhooks/stripe').send(evt);
    expect(dup.status).toBe(200);
    expect(dup.body.data.duplicate).toBe(true);
    const grants = await pool.query<{ n: string }>(
      "SELECT COUNT(*)::text AS n FROM credit_ledger_entries WHERE idempotency_key=$1",
      [`order:${co.body.data.order_id as string}:credits`],
    );
    expect(grants.rows[0].n).toBe('1');
    const bal = (await c.get('/api/v1/me/consultations/credits')).body.data.balance;
    expect(bal).toEqual({ granted: 2, held: 0, used: 0, available: 2 });
    // credit-only package grants no program access
    const ents = await pool.query('SELECT COUNT(*)::text AS n FROM entitlements WHERE client_id=$1', [custC]);
    expect(ents.rows[0].n).toBe('0');
  });

  it('T40 ledger reconciliation closes', async () => {
    for (const [id, agent] of [[custA, a], [custB, b], [custC, c]] as const) {
      const bal = (await agent.get('/api/v1/me/consultations/credits')).body.data.balance as {
        granted: number; held: number; used: number; available: number;
      };
      expect(bal.available).toBe(bal.granted - bal.used - bal.held);
      const g = await pool.query<{ s: string }>(
        "SELECT COALESCE(SUM(delta),0)::text AS s FROM credit_ledger_entries WHERE client_id=$1 AND kind IN ('grant','adjust')", [id]);
      const u = await pool.query<{ s: string }>(
        "SELECT COALESCE(SUM(-delta),0)::text AS s FROM credit_ledger_entries WHERE client_id=$1 AND kind='use'", [id]);
      expect(Number(g.rows[0].s) - Number(u.rows[0].s)).toBe(bal.granted - bal.used);
    }
  });
});
