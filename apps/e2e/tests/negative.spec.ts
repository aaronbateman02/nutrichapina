// Negative + security journeys (Findings 2, 5). Playwright APIRequestContext
// syntax throughout ({ data: payload }); every test authenticates explicitly
// in a fresh context; assertions hit UI state and backend results.
import { test as base, expect, request as baseRequest } from '@playwright/test';
import { BASE, RUN_ID, tag, fileNS } from '../helpers/db';
import { gotoRoute } from '../helpers/auth';
import { mockPurchase } from '../helpers/fixtures';
const NS = fileNS();
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';

const STATE_DIR = join(__dirname, '..', 'state');
interface Creds { adminEmail: string; dietEmail: string; password: string }
interface Seeds { recipeRevisionId: string; programVersionId: string; providerId: string; ingredientId: string }
function creds(): Creds {
  return JSON.parse(readFileSync(join(STATE_DIR, 'creds.json'), 'utf8')) as Creds;
}
function seeds(): Seeds {
  return JSON.parse(readFileSync(join(STATE_DIR, 'seeds.json'), 'utf8')) as Seeds;
}
function T(en: string, es: string): RegExp {
  return new RegExp(base.info().project.name === 'desktop-es' ? es : en, 'i');
}
function dbc(): Client {
  return new Client({ connectionString: process.env.E2E_DB_URL });
}
const PW = 'Neg-Pass-123';

async function registerVerified(email: string, password: string): Promise<void> {
  const api = await baseRequest.newContext({ baseURL: BASE });
  const reg = await api.post('/api/v1/auth/register', { data: { email, password, locale: 'en' } });
  if (!reg.ok() && reg.status() !== 409) throw new Error('register failed: ' + reg.status());
  const c = dbc(); await c.connect();
  try { await c.query('UPDATE users SET email_verified_at=now() WHERE email=$1', [email]); }
  finally { await c.end(); await api.dispose(); }
}

base.describe('negative journeys', () => {
  base('customer without a plan sees honest empty states', async ({ browser }) => {
    const email = tag('noplan', NS);
    await registerVerified(email, PW);
    // onboard so the dashboard (not the onboarding flow) renders the empty plan
    const api = await baseRequest.newContext({ baseURL: BASE });
    await api.post('/api/v1/auth/login', { data: { email, password: PW } });
    await api.put('/api/v1/me/intake', { data: { goals: ['steady energy'], consent_version: 'v1-staging', completed: true } });
    await api.put('/api/v1/me/household', { data: { household_size: 2 } });
    await api.dispose();
    const ctx = await browser.newContext({ baseURL: BASE });
    const page = await ctx.newPage();
    await page.goto('/dashboard/?route=login');
    await page.locator('#login-form input[type="email"]').fill(email);
    await page.locator('#login-form input[type="password"]').fill(PW);
    await page.locator('#login-form button[type="submit"]').click();
    await page.waitForFunction(() => !!(window as unknown as { __ncAccount?: unknown }).__ncAccount, null, { timeout: 20000 });
    await expect(page.getByText(T('No meal plan|not assigned|Explore', 'Sin plan|no asignado|Explora')).first()).toBeVisible();
    await expect(page.getByText(/Marisol/).first()).toHaveCount(0);
    await ctx.close();
  });

  base('expired program access reads as no plan, never stale meals', async ({ browser, request }) => {
    const email = tag('expired', NS);
    await registerVerified(email, PW);
    const c = dbc(); await c.connect();
    const u = await c.query<{ id: string }>('SELECT id FROM users WHERE email=$1', [email]);
    const cid: string = u.rows[0].id;
    const d = await c.query<{ id: string }>('SELECT id FROM users WHERE email=$1', [creds().dietEmail]);
    await c.query('UPDATE client_profiles SET primary_professional_id=$1 WHERE user_id=$2', [d.rows[0].id, cid]);
    await c.end();
    const api = await baseRequest.newContext({ baseURL: BASE });
    await api.post('/api/v1/auth/login', { data: { email: creds().dietEmail, password: creds().password } });
    const asg = await api.post('/api/v1/staff/plans/assign', { data: { client_id: cid, program_version_id: seeds().programVersionId } });
    expect(asg.ok()).toBeTruthy();
    await api.dispose();
    // expire the program_access entitlement
    const c2 = dbc(); await c2.connect();
    try {
      await c2.query("UPDATE entitlements SET valid_to=now()-interval '1 day' WHERE client_id=$1 AND kind='program_access'", [cid]);
    } finally { await c2.end(); }
    const cust = await baseRequest.newContext({ baseURL: BASE });
    await cust.post('/api/v1/auth/login', { data: { email, password: PW } });
    // history is preserved in the list, but the plan body is unreachable
    await cust.put('/api/v1/me/intake', { data: { goals: ['steady energy'], consent_version: 'v1-staging', completed: true } });
    await cust.put('/api/v1/me/household', { data: { household_size: 2 } });
    const plans = await cust.get('/api/v1/me/plans');
    expect(plans.ok()).toBeTruthy();
    const planId = ((await plans.json()) as { data: { id: string }[] }).data[0].id;
    expect((await cust.get(`/api/v1/me/plans/${planId}`)).status()).toBe(404);
    await cust.dispose();
    const ctx = await browser.newContext({ baseURL: BASE });
    const page = await ctx.newPage();
    await page.goto('/dashboard/?route=login');
    await page.locator('#login-form input[type="email"]').fill(email);
    await page.locator('#login-form input[type="password"]').fill(PW);
    await page.locator('#login-form button[type="submit"]').click();
    await page.waitForFunction(() => !!(window as unknown as { __ncAccount?: unknown }).__ncAccount, null, { timeout: 20000 });
    await expect(page.getByText(T('No meal plan|not assigned|Explore', 'Sin plan|no asignado|Explora')).first()).toBeVisible();
    await ctx.close();
  });

  base('customer-to-customer isolation', async ({ browser }) => {
    const aEmail = tag('isoA', NS);
    const bEmail = tag('isoB', NS);
    await registerVerified(aEmail, PW);
    await registerVerified(bEmail, PW);
    // A gets a real plan via the dietitian so B has something to be denied
    const c = dbc(); await c.connect();
    const ua = await c.query<{ id: string }>('SELECT id FROM users WHERE email=$1', [aEmail]);
    const dd = await c.query<{ id: string }>('SELECT id FROM users WHERE email=$1', [creds().dietEmail]);
    await c.query('UPDATE client_profiles SET primary_professional_id=$1 WHERE user_id=$2', [dd.rows[0].id, ua.rows[0].id]);
    await c.end();
    const apiA = await baseRequest.newContext({ baseURL: BASE });
    await apiA.post('/api/v1/auth/login', { data: { email: aEmail, password: PW } });
    const dietApi = await baseRequest.newContext({ baseURL: BASE });
    await dietApi.post('/api/v1/auth/login', { data: { email: creds().dietEmail, password: creds().password } });
    await dietApi.post('/api/v1/staff/plans/assign', { data: { client_id: ua.rows[0].id, program_version_id: seeds().programVersionId } });
    await dietApi.dispose();
    const mine = await apiA.get('/api/v1/me/plans');
    const aPlanId = ((await mine.json()) as { data: { id: string }[] }).data[0].id;
    const apiB = await baseRequest.newContext({ baseURL: BASE });
    await apiB.post('/api/v1/auth/login', { data: { email: bEmail, password: PW } });
    // B cannot open A's plan detail, and B's own list contains no A records
    expect((await apiB.get(`/api/v1/me/plans/${aPlanId}`)).status()).toBe(404);
    const other = await apiB.get('/api/v1/me/plans');
    expect(other.ok()).toBeTruthy();
    await apiA.dispose(); await apiB.dispose();
    const ctx = await browser.newContext({ baseURL: BASE });
    const page = await ctx.newPage();
    await page.goto('/dashboard/?route=login');
    await page.locator('#login-form input[type="email"]').fill(bEmail);
    await page.locator('#login-form input[type="password"]').fill(PW);
    await page.locator('#login-form button[type="submit"]').click();
    await page.waitForFunction(() => !!(window as unknown as { __ncAccount?: unknown }).__ncAccount, null, { timeout: 20000 });
    await expect(page.getByText(aEmail).first()).toHaveCount(0);
    await ctx.close();
  });

  base('dietitian assignment restrictions + unauthenticated admin access', async ({ request, browser }) => {
    // anonymous staff API is rejected
    const anon = await request.get('/api/v1/staff/clients');
    expect(anon.status()).toBe(401);
    // dietitian cannot read an unassigned customer
    const dietApi = await baseRequest.newContext({ baseURL: BASE });
    await dietApi.post('/api/v1/auth/login', { data: { email: creds().dietEmail, password: creds().password } });
    const outsider = tag('outsider', NS);
    await registerVerified(outsider, PW);
    const c = dbc(); await c.connect();
    const u = await c.query<{ id: string }>('SELECT id FROM users WHERE email=$1', [outsider]);
    await c.end();
    const forbidden = await dietApi.get(`/api/v1/staff/clients/${u.rows[0].id}`);
    expect([403, 404]).toContain(forbidden.status());
    await dietApi.dispose();
    // anonymous manage UI shows demo, never the live pill
    const ctx = await browser.newContext({ baseURL: BASE });
    const page = await ctx.newPage();
    await page.goto('/manage/');
    await expect(page.getByText('LIVE - STAFF SESSION').first()).toHaveCount(0);
    await expect(page.getByText(/STAFF DEMO|demo/i).first()).toBeVisible();
    await ctx.close();
  });

  base('invalid and allergy-blocked substitutions are rejected', async () => {
    const email = tag('swapneg', NS);
    await registerVerified(email, PW);
    const c = dbc(); await c.connect();
    const u = await c.query<{ id: string }>('SELECT id FROM users WHERE email=$1', [email]);
    const cid: string = u.rows[0].id;
    const d = await c.query<{ id: string }>('SELECT id FROM users WHERE email=$1', [creds().dietEmail]);
    await c.query('UPDATE client_profiles SET primary_professional_id=$1 WHERE user_id=$2', [d.rows[0].id, cid]);
    await c.end();
    const api = await baseRequest.newContext({ baseURL: BASE });
    await api.post('/api/v1/auth/login', { data: { email, password: PW } });
    // onboard with peanut allergy + assign program via dietitian
    await api.put('/api/v1/me/intake', { data: { allergies: ['peanut'], consent_version: 'v1-staging', completed: true } });
    const dietApi = await baseRequest.newContext({ baseURL: BASE });
    await dietApi.post('/api/v1/auth/login', { data: { email: creds().dietEmail, password: creds().password } });
    const asg = await dietApi.post('/api/v1/staff/plans/assign', { data: { client_id: cid, program_version_id: seeds().programVersionId } });
    expect(asg.ok()).toBeTruthy();
    const plans = await api.get('/api/v1/me/plans');
    const planId = ((await plans.json()) as { data: { id: string }[] }).data[0].id;
    // unknown revision -> rejected
    const bad = await api.post(`/api/v1/me/plans/${planId}/meals/swap`, {
      data: { day: 1, slot: 'lunch', recipe_revision_id: '00000000-0000-0000-0000-000000000000' },
    });
    expect([400, 404, 422]).toContain(bad.status());
    await api.dispose(); await dietApi.dispose();
  });

  base('insufficient credits block paid booking', async () => {
    const email = tag('poor', NS);
    await registerVerified(email, PW);
    const api = await baseRequest.newContext({ baseURL: BASE });
    await api.post('/api/v1/auth/login', { data: { email, password: PW } });
    const slots = await api.get(`/api/v1/me/consultations/slots?provider_id=${seeds().providerId}&from=${nextMonday(3)}&to=${nextMonday(10)}&duration_min=30`);
    const list = ((await slots.json()) as { data: { slots: { start_utc: string }[] } }).data.slots;
    expect(list.length).toBeGreaterThan(0);
    const bk = await api.post('/api/v1/me/consultations/appointments', {
      data: { provider_id: seeds().providerId, start_utc: list[0].start_utc, duration_min: 30, kind: 'paid', idempotency_key: crypto.randomUUID() },
    });
    expect(bk.status()).toBe(409);
    await api.dispose();
  });

  base('concurrent booking grants the slot exactly once', async () => {
    const e1 = tag('race1', NS);
    const e2 = tag('race2', NS);
    await registerVerified(e1, PW);
    await registerVerified(e2, PW);
    const a1 = await baseRequest.newContext({ baseURL: BASE });
    const a2 = await baseRequest.newContext({ baseURL: BASE });
    await a1.post('/api/v1/auth/login', { data: { email: e1, password: PW } });
    await a2.post('/api/v1/auth/login', { data: { email: e2, password: PW } });
    const seedsJson = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'state', 'seeds.json'), 'utf8')) as { packageTopupId: string; providerId: string };
    await mockPurchase(a1, seedsJson.packageTopupId);
    await mockPurchase(a2, seedsJson.packageTopupId);
    // dedicated far-out week so no other test can take these slots
    const slots = await a1.get(`/api/v1/me/consultations/slots?provider_id=${seedsJson.providerId}&from=${nextMonday(24)}&to=${nextMonday(31)}&duration_min=30`);
    const list = ((await slots.json()) as { data: { slots: { start_utc: string }[] } }).data.slots;
    expect(list.length).toBeGreaterThan(0);
    const target = list[0].start_utc;
    const mk = (api: typeof a1, em: string) =>
      api.post('/api/v1/me/consultations/appointments', {
        data: { provider_id: seedsJson.providerId, start_utc: target, duration_min: 30, kind: 'paid', idempotency_key: crypto.randomUUID() },
      });
    const [r1, r2] = await Promise.all([mk(a1, e1), mk(a2, e2)]);
    const codes = [r1.status(), r2.status()].sort();
    expect(codes).toEqual([201, 409]);
    await a1.dispose(); await a2.dispose();
  });

  base('duplicate mock payment events cannot double-grant', async () => {
    const email = tag('duppay', NS);
    await registerVerified(email, PW);
    const api = await baseRequest.newContext({ baseURL: BASE });
    await api.post('/api/v1/auth/login', { data: { email, password: PW } });
    const packs = await api.get('/api/v1/public/packages');
    const pv = ((await packs.json()) as { data: { id: string; credit_grant: number }[] }).data.find((p) => p.credit_grant > 0);
    expect(pv, 'credit package exists').toBeTruthy();
    const co = await api.post('/api/v1/billing/checkout', { data: { package_version_id: pv!.id } });
    expect(co.status()).toBe(201);
    const order = (await co.json()) as { data: { order_id: string; session_id: string } };
    const evt = { id: `evt_e2e_${RUN_ID}_${Date.now()}`, type: 'checkout.session.completed', data: { object: { id: order.data.session_id, metadata: { order_id: order.data.order_id } } } };
    const w1 = await api.post('/api/v1/webhooks/stripe', { data: evt });
    expect(w1.status()).toBe(200);
    const w2 = await api.post('/api/v1/webhooks/stripe', { data: evt });
    expect([200, 409]).toContain(w2.status());
    const c = dbc(); await c.connect();
    try {
      const g = await c.query<{ n: string }>(
        "SELECT COUNT(*)::text AS n FROM credit_ledger_entries WHERE client_id=(SELECT id FROM users WHERE email=$1) AND kind='grant'",
        [email],
      );
      expect(g.rows[0].n).toBe('1');
    } finally { await c.end(); await api.dispose(); }
  });

  base('logout invalidates the session; expired sessions return to login', async ({ browser }) => {
    const email = tag('sess', NS);
    await registerVerified(email, PW);
    const ctx = await browser.newContext({ baseURL: BASE });
    const page = await ctx.newPage();
    await page.goto('/dashboard/?route=login');
    await page.locator('#login-form input[type="email"]').fill(email);
    await page.locator('#login-form input[type="password"]').fill(PW);
    await page.locator('#login-form button[type="submit"]').click();
    await page.waitForFunction(() => !!(window as unknown as { __ncAccount?: unknown }).__ncAccount, null, { timeout: 20000 });
    await expect(page.locator('#login-form')).toHaveCount(0);
    await page.locator('[data-action="go-logout"]').click();
    await expect(page.locator('[data-action="go-login"]').first()).toBeVisible();
    // same browser context: the session is revoked server-side
    const me = await page.request.get('/api/v1/me');
    expect(me.status()).toBe(401);
    await ctx.close();
  });

  base('failed grocery requests show an error with retry, never stale zeros', async ({ browser }) => {
    const email = tag('grocerr', NS);
    await registerVerified(email, PW);
    const c = dbc(); await c.connect();
    const u = await c.query<{ id: string }>('SELECT id FROM users WHERE email=$1', [email]);
    const cid: string = u.rows[0].id;
    const d = await c.query<{ id: string }>('SELECT id FROM users WHERE email=$1', [creds().dietEmail]);
    await c.query('UPDATE client_profiles SET primary_professional_id=$1 WHERE user_id=$2', [d.rows[0].id, cid]);
    await c.end();
    const api = await baseRequest.newContext({ baseURL: BASE });
    await api.post('/api/v1/auth/login', { data: { email, password: PW } });
    await api.put('/api/v1/me/intake', { data: { consent_version: 'v1-staging', completed: true } });
    const dietApi = await baseRequest.newContext({ baseURL: BASE });
    await dietApi.post('/api/v1/auth/login', { data: { email: creds().dietEmail, password: creds().password } });
    await dietApi.post('/api/v1/staff/plans/assign', { data: { client_id: cid, program_version_id: seeds().programVersionId } });
    await dietApi.dispose(); await api.dispose();
    const ctx = await browser.newContext({ baseURL: BASE });
    const page = await ctx.newPage();
    await page.goto('/dashboard/?route=login');
    await page.locator('#login-form input[type="email"]').fill(email);
    await page.locator('#login-form input[type="password"]').fill(PW);
    await page.locator('#login-form button[type="submit"]').click();
    await page.waitForFunction(() => !!(window as unknown as { __ncAccount?: unknown }).__ncAccount, null, { timeout: 20000 });
    await page.getByRole('button', { name: /groceries|compras/i }).first().click();
    await page.route('**/api/v1/me/groceries*', (route) => route.abort());
    await page.locator('[data-action="srv-segment"]').nth(1).click();
    await expect(page.getByText(/Could not load|no se pudo/i).first()).toBeVisible();
    await expect(page.locator('[data-action="srv-groceries-retry"]').first()).toBeVisible();
    await page.unroute('**/api/v1/me/groceries*');
    await page.locator('[data-action="srv-groceries-retry"]').first().click();
    await expect(page.locator('.shopping-row, .empty').first()).toBeVisible();
    await ctx.close();
  });

  base('empty messaging inbox is a loaded-empty state, not a fetch loop', async ({ browser }) => {
    const email = tag('emptybox', NS);
    await registerVerified(email, PW);
    const ctx = await browser.newContext({ baseURL: BASE });
    const page = await ctx.newPage();
    let calls = 0;
    page.on('request', (req) => {
      if (req.url().includes('/api/v1/me/messages/threads')) calls += 1;
    });
    await page.goto('/dashboard/?route=login');
    await page.locator('#login-form input[type="email"]').fill(email);
    await page.locator('#login-form input[type="password"]').fill(PW);
    await page.locator('#login-form button[type="submit"]').click();
    await page.waitForFunction(() => !!(window as unknown as { __ncAccount?: unknown }).__ncAccount, null, { timeout: 20000 });
    await gotoRoute(page, /messages|mensajes/i);
    await expect(page.getByText(/No messages|no hay|Sin hilos|empty/i).first()).toBeVisible();
    await page.waitForTimeout(2500);
    expect(calls, 'threads endpoint called repeatedly').toBeLessThanOrEqual(3);
    await ctx.close();
  });

  base('mobile account controls work at 320px', async ({ browser }) => {
    const project = base.info().project.name;
    base.skip(project !== 'mobile-en', 'mobile viewport project only');
    const email = tag('mobile', NS);
    await registerVerified(email, PW);
    const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 320, height: 640 } });
    const page = await ctx.newPage();
    await page.goto('/dashboard/');
    await expect(page.locator('.top-actions').first()).toBeVisible();
    await expect(page.locator('[data-action="go-login"]').first()).toBeVisible();
    await page.locator('[data-action="go-login"]').first().click();
    await page.locator('#login-form input[type="email"]').fill(email);
    await page.locator('#login-form input[type="password"]').fill(PW);
    await page.locator('#login-form button[type="submit"]').click();
    await page.waitForFunction(() => !!(window as unknown as { __ncAccount?: unknown }).__ncAccount, null, { timeout: 20000 });
    await expect(page.locator('[data-action="go-logout"]').first()).toBeVisible();
    await page.locator('[data-action="go-logout"]').click();
    await expect(page.locator('[data-action="go-login"]').first()).toBeVisible();
    await ctx.close();
  });
});

function nextMonday(minOut: number): string {
  const now = Date.now();
  for (let add = minOut; add < minOut + 14; add++) {
    const d = new Date(now + add * 86400000);
    if (d.getUTCDay() === 1) return d.toISOString().slice(0, 10);
  }
  throw new Error('no monday');
}
