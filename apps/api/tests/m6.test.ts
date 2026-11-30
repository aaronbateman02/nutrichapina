import './setup.js';
import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { pool } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/auth.js';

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

type Agent = ReturnType<typeof request.agent>;
let admin!: Agent;
let diet!: Agent;
let diet2!: Agent;
let a!: Agent;
let b!: Agent;
let es!: Agent;
let providerId = '';
let custA = '';

async function loginAs(email: string, password: string): Promise<Agent> {
  const ag = request.agent(app);
  const r = await ag.post('/api/v1/auth/login').send({ email, password });
  expect(r.status).toBe(200);
  return ag;
}

function nextDateForWeekday(target: number, minDaysOut: number): string {
  const now = Date.now();
  for (let add = minDaysOut; add < minDaysOut + 14; add++) {
    const d = new Date(now + add * 86400000);
    if (d.getUTCDay() === target) return d.toISOString().slice(0, 10);
  }
  throw new Error('no date');
}

beforeAll(async () => {
  await resetDb();
  await seedUser('m6admin@example.com', 'admin-pass-123', ['administrator']);
  const dietId = await seedUser('m6diet@example.com', 'diet-pass-123', ['dietitian']);
  await seedUser('m6diet2@example.com', 'diet-pass-123', ['dietitian']);
  custA = await seedUser('m6custA@example.com', 'cust-pass-123', ['customer']);
  await seedUser('m6custB@example.com', 'cust-pass-123', ['customer']);
  await seedUser('m6custES@example.com', 'cust-pass-123', ['customer'], 'es');
  await pool.query('UPDATE client_profiles SET primary_professional_id=$1 WHERE user_id=$2', [dietId, custA]);
  await pool.query('UPDATE client_profiles SET primary_professional_id=$1 WHERE user_id=(SELECT id FROM users WHERE email=$2)', [dietId, 'm6custES@example.com']);
  await pool.query("INSERT INTO credit_ledger_entries(client_id,delta,kind,idempotency_key) VALUES ($1,4,'grant','test:m6:grantA')", [custA]);
});

describe('M6 guided messaging + notes', () => {
  let supportId = '';
  let questionId = '';
  let apptDone = '';

  it('T41 support threads are two-way and isolated', async () => {
    admin = await loginAs('m6admin@example.com', 'admin-pass-123');
    diet = await loginAs('m6diet@example.com', 'diet-pass-123');
    diet2 = await loginAs('m6diet2@example.com', 'diet-pass-123');
    a = await loginAs('m6custA@example.com', 'cust-pass-123');
    b = await loginAs('m6custB@example.com', 'cust-pass-123');
    es = await loginAs('m6custES@example.com', 'cust-pass-123');

    const me = await diet.post('/api/v1/staff/providers/me').send({ display_name: 'M6 Diet', timezone: 'UTC' });
    expect(me.status).toBe(201);
    providerId = me.body.data.id as string;
    for (const wd of [1, 2, 3, 4, 5]) {
      expect((await diet.post('/api/v1/staff/availability/rules').send({
        provider_id: providerId, weekday: wd, start_min: 540, end_min: 1020, slot_minutes: '30',
      })).status).toBe(201);
    }

    const open = await a.post('/api/v1/me/messages/threads').send({ kind: 'support', topic: 'Login help', body: 'I forgot how to change my password.' });
    expect(open.status).toBe(201);
    supportId = open.body.data.id as string;
    expect((await diet.post(`/api/v1/staff/messages/threads/${supportId}/messages`).send({ body: 'Use Profile, then Change password.' })).status).toBe(201);
    expect((await a.post(`/api/v1/me/messages/threads/${supportId}/messages`).send({ body: 'Thanks, that worked!' })).status).toBe(201);
    const thread = await a.get(`/api/v1/me/messages/threads/${supportId}`);
    expect(thread.status).toBe(200);
    expect((thread.body.data.messages as { body: string }[]).length).toBe(3);
    // isolation
    expect((await b.get(`/api/v1/me/messages/threads/${supportId}`)).status).toBe(404);
    expect((await b.post(`/api/v1/me/messages/threads/${supportId}/messages`).send({ body: 'hijack' })).status).toBe(404);
    expect((await request(app).get('/api/v1/me/messages/threads')).status).toBe(401);
    const notes = await a.get('/api/v1/me/consultations/notifications');
    expect((notes.body.data as { kind: string }[]).some((n) => n.kind === 'message_received')).toBe(true);
  });

  it('T42 questions: quota, no customer chat-back, staff answers', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const r = await a.post('/api/v1/me/messages/threads').send({ kind: 'question', topic: `Snack idea ${i}`, body: 'Is fruit okay as a snack?' });
      expect(r.status).toBe(201);
      ids.push(r.body.data.id as string);
    }
    questionId = ids[0];
    expect((await a.post('/api/v1/me/messages/threads').send({ kind: 'question', topic: 'Fourth', body: 'One more?' })).status).toBe(409);
    // D08: customer follow-up inside a question thread is refused
    expect((await a.post(`/api/v1/me/messages/threads/${questionId}/messages`).send({ body: 'Actually also...' })).status).toBe(409);
    // staff can answer; customer sees it; status moves to answered
    expect((await diet.post(`/api/v1/staff/messages/threads/${questionId}/messages`).send({ body: 'Fruit is fine; pair it with protein. Book a consultation for a personal plan.' })).status).toBe(201);
    const t = await a.get(`/api/v1/me/messages/threads/${questionId}`);
    expect(t.body.data.thread.status).toBe('answered');
    expect((t.body.data.messages as unknown[]).length).toBe(2);
    // Spanish customer gets a Spanish notification
    const q = await es.post('/api/v1/me/messages/threads').send({ kind: 'question', topic: 'Duda', body: '¿La fruta sirve?' });
    expect(q.status).toBe(201);
    expect((await diet.post(`/api/v1/staff/messages/threads/${q.body.data.id as string}/messages`).send({ body: 'Sí.' })).status).toBe(201);
    const nq = await es.get('/api/v1/me/consultations/notifications');
    const first = (nq.body.data as { locale: string; subject: string }[])[0];
    expect(first.locale).toBe('es');
    expect(first.subject).toBe('Mensaje nuevo');
  });

  it('T43 staff scope on threads', async () => {
    expect((await diet2.post(`/api/v1/staff/messages/threads/${supportId}/messages`).send({ body: 'x' })).status).toBe(403);
    expect((await diet2.get(`/api/v1/staff/messages/threads/${supportId}`)).status).toBe(403);
    expect((await diet2.post(`/api/v1/staff/messages/threads/${supportId}/status`).send({ to: 'closed' })).status).toBe(403);
    const all = await admin.get('/api/v1/staff/messages/threads');
    expect(all.status).toBe(200);
    expect((all.body.data as { id: string }[]).some((x) => x.id === supportId)).toBe(true);
    const one = await diet.get(`/api/v1/staff/messages/threads/${supportId}`);
    expect(one.status).toBe(200);
    expect(one.body.data.thread.client_id).toBe(custA);
  });

  it('T44 needs_consultation routing notifies the customer', async () => {
    expect((await diet.post(`/api/v1/staff/messages/threads/${questionId}/status`).send({ to: 'needs_consultation' })).status).toBe(200);
    const t = await a.get(`/api/v1/me/messages/threads/${questionId}`);
    expect(t.body.data.thread.status).toBe('needs_consultation');
    const nq = await a.get('/api/v1/me/consultations/notifications');
    expect((nq.body.data as { kind: string }[]).some((n) => n.kind === 'needs_consultation')).toBe(true);
    // routing to consultation does not reopen customer chat
    expect((await a.post(`/api/v1/me/messages/threads/${questionId}/messages`).send({ body: 'But quickly...' })).status).toBe(409);
    expect((await diet.post(`/api/v1/staff/messages/threads/${supportId}/status`).send({ to: 'bogus' })).status).toBe(422);
  });

  it('T45 consultation notes: draft invisible, shared visible, completed-only', async () => {
    const mon = nextDateForWeekday(1, 3);
    const slots = await a.get(`/api/v1/me/consultations/slots?provider_id=${providerId}&from=${mon}&to=${mon}&duration_min=30`);
    const bk = await a.post('/api/v1/me/consultations/appointments').send({
      provider_id: providerId, start_utc: (slots.body.data.slots as { start_utc: string }[])[0].start_utc,
      duration_min: 30, kind: 'paid', idempotency_key: randomUUID(),
    });
    expect(bk.status).toBe(201);
    apptDone = bk.body.data.id as string;
    const noteDraft = { summary: 'Good progress on breakfasts.', goals: ['Add protein at breakfast'], private_notes: 'Watch sodium.', share: false };
    // not writable before completion
    expect((await diet.put(`/api/v1/staff/appointments/${apptDone}/notes`).send(noteDraft)).status).toBe(409);
    expect((await diet.post(`/api/v1/staff/appointments/${apptDone}/transition`).send({ to: 'completed' })).status).toBe(200);
    expect((await diet.put(`/api/v1/staff/appointments/${apptDone}/notes`).send(noteDraft)).status).toBe(200);
    // draft: staff sees all, customer sees nothing
    const staffView = await diet.get(`/api/v1/staff/appointments/${apptDone}/notes`);
    expect(staffView.body.data.private_notes).toBe('Watch sodium.');
    expect((await a.get(`/api/v1/me/consultations/appointments/${apptDone}/summary`)).status).toBe(404);
    // share: customer sees summary+goals, never private notes
    expect((await diet.put(`/api/v1/staff/appointments/${apptDone}/notes`).send({ ...noteDraft, share: true })).status).toBe(200);
    const shared = await a.get(`/api/v1/me/consultations/appointments/${apptDone}/summary`);
    expect(shared.status).toBe(200);
    expect(shared.body.data.summary).toBe('Good progress on breakfasts.');
    expect(shared.body.data.goals).toEqual(['Add protein at breakfast']);
    expect('private_notes' in shared.body.data).toBe(false);
    const list = await a.get('/api/v1/me/consultations/appointments?scope=all');
    expect((list.body.data as { id: string; has_summary: boolean }[]).find((x) => x.id === apptDone)?.has_summary).toBe(true);
    // isolation
    expect((await b.get(`/api/v1/me/consultations/appointments/${apptDone}/summary`)).status).toBe(404);
    expect((await diet2.get(`/api/v1/staff/appointments/${apptDone}/notes`)).status).toBe(403);
  });

  it('T46 closed threads and validation', async () => {
    expect((await diet.post(`/api/v1/staff/messages/threads/${supportId}/status`).send({ to: 'closed' })).status).toBe(200);
    expect((await a.post(`/api/v1/me/messages/threads/${supportId}/messages`).send({ body: 'one more' })).status).toBe(409);
    expect((await diet.post(`/api/v1/staff/messages/threads/${supportId}/messages`).send({ body: 'closed too' })).status).toBe(409);
    expect((await a.post('/api/v1/me/messages/threads').send({ kind: 'chat', topic: 'x', body: 'y' })).status).toBe(422);
    expect((await a.post('/api/v1/me/messages/threads').send({ kind: 'support', topic: 'x', body: '' })).status).toBe(422);
    expect((await a.post('/api/v1/me/messages/threads').send({ kind: 'support', topic: 'x'.repeat(121), body: 'y' })).status).toBe(422);
    expect((await a.get('/api/v1/me/messages/threads/00000000-0000-0000-0000-000000000000')).status).toBe(404);
  });
});
