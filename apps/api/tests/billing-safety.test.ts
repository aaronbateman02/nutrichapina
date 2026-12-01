import './setup.js';
import { describe, it, expect, beforeAll, afterEach } from 'vitest';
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

let versionId = '';

beforeAll(async () => {
  await resetDb();
  await seedUser('bsadmin@example.com', 'admin-pass-123', ['administrator']);
  await seedUser('bscust@example.com', 'cust-pass-123', ['customer']);
  const pkg = await pool.query<{ id: string }>('INSERT INTO service_packages DEFAULT VALUES RETURNING id');
  const pv = await pool.query<{ id: string }>(
    `INSERT INTO package_versions(package_id,locale_data,product_type,duration_days,credit_grant,price_minor,currency,sale_status)
     VALUES ($1,'{}','one_time',NULL,1,900,'USD','published') RETURNING id`,
    [pkg.rows[0].id],
  );
  versionId = pv.rows[0].id as string;
});

afterEach(() => {
  process.env.ALLOW_MOCK_BILLING = 'true';
  delete process.env.STRIPE_MODE;
  delete process.env.NODE_ENV;
});

async function loginAs(email: string, password: string): Promise<ReturnType<typeof request.agent>> {
  const a = request.agent(app);
  const r = await a.post('/api/v1/auth/login').send({ email, password });
  expect(r.status).toBe(200);
  return a;
}

describe('M6.5 mock-billing safety', () => {
  it('S1 mock checkout and webhooks are gated behind the explicit flag', async () => {
    const cust = await loginAs('bscust@example.com', 'cust-pass-123');
    delete process.env.ALLOW_MOCK_BILLING;
    expect((await cust.post('/api/v1/billing/checkout').send({ package_version_id: versionId })).status).toBe(501);
    expect((await cust.post('/api/v1/webhooks/stripe').send({ id: 'evt_x', type: 'checkout.session.completed' })).status).toBe(501);
    process.env.ALLOW_MOCK_BILLING = 'true';
    expect((await cust.post('/api/v1/billing/checkout').send({ package_version_id: versionId })).status).toBe(201);
  });

  it('S2 mock webhooks require auth, an order reference, and a real order', async () => {
    const cust = await loginAs('bscust@example.com', 'cust-pass-123');
    expect((await request(app).post('/api/v1/webhooks/stripe').send({ id: 'evt_anon', type: 'checkout.session.completed', data: { object: {} } })).status).toBe(401);
    expect((await cust.post('/api/v1/webhooks/stripe').send({ id: 'evt_noord', type: 'checkout.session.completed', data: { object: {} } })).status).toBe(422);
    expect((await cust.post('/api/v1/webhooks/stripe').send({ id: 'evt_ghost', type: 'checkout.session.completed', data: { object: { id: 'nope', metadata: { order_id: '00000000-0000-0000-0000-000000000000' } } } })).status).toBe(404);
    // no orphan payment events for rejected probes
    const n = await pool.query<{ n: string }>("SELECT COUNT(*)::text AS n FROM payment_events WHERE stripe_event_id IN ('evt_anon','evt_noord','evt_ghost')");
    expect(n.rows[0].n).toBe('0');
  });

  it('S3 production without live/test Stripe refuses to start', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.STRIPE_MODE;
    expect(() => buildApp()).toThrow(/billing misconfigured/);
    process.env.STRIPE_MODE = 'mock';
    expect(() => buildApp()).toThrow(/billing misconfigured/);
    process.env.STRIPE_MODE = 'live';
    expect(() => buildApp()).not.toThrow();
  });
});
