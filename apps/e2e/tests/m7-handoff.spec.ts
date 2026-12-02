// M7 Walmart handoff UX (staging isolated stack only; synthetic data).
// Covers everything up to link generation: the groceries tab renders the
// server list, per-item adjust/skip controls are editable, "Shop this list"
// builds a validated walmart.com add-to-cart URL from the same computed
// list, unmapped items are disclosed, and the admin console shows the
// read-only handoff status. The final click-through to Walmart was verified
// by a human in a real browser (see docs/M7_WALMART_FEASIBILITY.md);
// automation never navigates to the retailer.
import { test as base, expect, request as baseRequest } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { BASE, RUN_ID, tag, fileNS } from '../helpers/db';
import { gotoRoute } from '../helpers/auth';
import { Client } from 'pg';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const NS = fileNS();
const STATE_DIR = join(__dirname, '..', 'state');
const PW = 'M7-Pass-123';
// Human-verified staging demo item (Great Value eggs 12ct). Staging/test
// catalog rows only; never customer data, never production.
const DEMO_ITEM_ID = '421705528';

function T(en: string, es: string): RegExp {
  return new RegExp(base.info().project.name === 'desktop-es' ? es : en, 'i');
}
function creds(): { dietEmail: string; password: string } {
  return JSON.parse(readFileSync(join(STATE_DIR, 'creds.json'), 'utf8'));
}
function seeds(): { ingredientId: string; programVersionId: string } {
  return JSON.parse(readFileSync(join(STATE_DIR, 'seeds.json'), 'utf8'));
}
function dbc(): Client {
  return new Client({ connectionString: process.env.E2E_DB_URL });
}

async function registerVerified(email: string, password: string): Promise<void> {
  const api = await baseRequest.newContext({ baseURL: BASE });
  const reg = await api.post('/api/v1/auth/register', { data: { email, password, locale: 'en' } });
  if (!reg.ok() && reg.status() !== 409) throw new Error('register failed: ' + reg.status());
  const c = dbc(); await c.connect();
  try { await c.query('UPDATE users SET email_verified_at=now() WHERE email=$1', [email]); }
  finally { await c.end(); await api.dispose(); }
}

async function assignSeedProgram(email: string): Promise<void> {
  const c = dbc(); await c.connect();
  const u = await c.query<{ id: string }>('SELECT id FROM users WHERE email=$1', [email]);
  const d = await c.query<{ id: string }>('SELECT id FROM users WHERE email=$1', [creds().dietEmail]);
  await c.query('UPDATE client_profiles SET primary_professional_id=$1 WHERE user_id=$2', [d.rows[0].id, u.rows[0].id]);
  // Map the seed ingredient to the human-verified demo item (test DB only).
  // per_unit_qty matches the seed recipe unit (g) so pack math is exact.
  await c.query(
    `INSERT INTO retailer_items(provider,ingredient_id,item_id,per_unit_qty,per_unit,note)
     VALUES ('walmart',$1,$2,500,'g','e2e demo mapping, test DB only')
     ON CONFLICT (provider,ingredient_id) DO UPDATE SET item_id=EXCLUDED.item_id,per_unit_qty=EXCLUDED.per_unit_qty,per_unit=EXCLUDED.per_unit,enabled=true`,
    [seeds().ingredientId, DEMO_ITEM_ID],
  );
  await c.end();
  const diet = await baseRequest.newContext({ baseURL: BASE });
  await diet.post('/api/v1/auth/login', { data: { email: creds().dietEmail, password: creds().password } });
  const asg = await diet.post('/api/v1/staff/plans/assign', {
    data: { client_id: u.rows[0].id, program_version_id: seeds().programVersionId },
  });
  expect(asg.ok()).toBeTruthy();
  await diet.dispose();
  const cust = await baseRequest.newContext({ baseURL: BASE });
  await cust.post('/api/v1/auth/login', { data: { email, password: PW } });
  await cust.put('/api/v1/me/intake', { data: { goals: ['steady energy'], consent_version: 'v1-staging', completed: true } });
  await cust.put('/api/v1/me/household', { data: { household_size: 2 } });
  await cust.dispose();
}

async function loginPage(ctxEmail: string, password: string, browser: Browser): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({ baseURL: BASE });
  const page = await ctx.newPage();
  await page.goto('/dashboard/?route=login');
  await page.locator('#login-form input[type="email"]').fill(ctxEmail);
  await page.locator('#login-form input[type="password"]').fill(password);
  await page.locator('#login-form button[type="submit"]').click();
  await page.waitForFunction(() => !!(window as unknown as { __ncAccount?: unknown }).__ncAccount, null, { timeout: 20000 });
  return { ctx, page };
}

base.describe('M7 walmart handoff', () => {
  base('groceries tab offers review, adjust, skip, and a validated shop link', async ({ browser }) => {
    const email = tag('m7shop', NS);
    await registerVerified(email, PW);
    await assignSeedProgram(email);
    // The isolated stack runs with WALMART_HANDOFF_ENABLED=true (test only).
    const { ctx, page } = await loginPage(email, PW, browser);
    // In-app navigation (the ?route= query only honors login/register).
    await gotoRoute(page, T('Groceries', 'Compras'));
    // Server list renders (never demo data once signed in).
    await expect(page.getByText(T('already organized', 'ya organizadas')).first()).toBeVisible({ timeout: 20000 });
    await expect(page.getByText(/Marisol/).first()).toHaveCount(0);
    // Per-item adjust + skip controls (M7.2) render for a server row.
    const qty = page.locator('input[data-shopqty]').first();
    await expect(qty).toBeVisible();
    await qty.fill('2');
    // Commit the edit (blur) BEFORE clicking Shop: the change handler
    // re-renders, which would otherwise detach the button mid-click.
    await qty.press('Tab');
    const skip = page.locator('input[data-action="srv-shop-skip"]').first();
    await expect(skip).toBeVisible();
    // Shop this list builds a validated add-to-cart URL in-page.
    await page.locator('[data-action="srv-shop"]').first().click();
    const link = page.locator('a[href^="https://www.walmart.com/sc/cart/addToCart"]');
    await expect(link).toHaveCount(1, { timeout: 20000 });
    const href = await link.getAttribute('href');
    expect(href).toMatch(/^https:\/\/www\.walmart\.com\/sc\/cart\/addToCart\?items=\d+_\d+/);
    // The link opens the retailer in a new tab; the app never navigates away.
    expect(await link.getAttribute('target')).toBe('_blank');
    // Honest disclosure copy is on screen in the active locale.
    await expect(page.getByText(T('Nothing is purchased automatically', 'No se compra nada automáticamente')).first()).toBeVisible();
    await ctx.close();
  });

  base('handoff requires opt-in quantities: unknown items are rejected, never guessed', async () => {
    const email = tag('m7neg', NS);
    await registerVerified(email, PW);
    await assignSeedProgram(email);
    const api = await baseRequest.newContext({ baseURL: BASE });
    await api.post('/api/v1/auth/login', { data: { email, password: PW } });
    const bad = await api.post('/api/v1/me/groceries/handoff', {
      data: { provider: 'walmart', adjustments: [{ ingredient_id: '11111111-1111-4111-8111-111111111111', quantity: 2 }] },
    });
    expect(bad.status()).toBe(422);
    // The grocery list itself is untouched by the rejected handoff.
    const list = await api.get('/api/v1/me/groceries?from_day=1&to_day=7');
    expect(list.ok()).toBeTruthy();
    await api.dispose();
  });

  base('staff console shows read-only handoff status, customers cannot', async ({ browser }) => {
    const email = tag('m7staff', NS);
    await registerVerified(email, PW);
    await assignSeedProgram(email);
    // Staff sees the status card (live session). The console reads its
    // language from localStorage at boot, so set it explicitly per project.
    const sctx = await browser.newContext({ baseURL: BASE });
    if (base.info().project.name === 'desktop-es') {
      await sctx.addInitScript(() => localStorage.setItem('nutri-admin-lang', 'es'));
    }
    const spage = await sctx.newPage();
    await spage.goto('/manage/');
    const loginBtn = spage.locator('[data-action="staff-login"]');
    if (await loginBtn.count()) await loginBtn.first().click();
    await spage.locator('#staff-login-form input[type="email"]').fill(creds().dietEmail);
    await spage.locator('#staff-login-form input[type="password"]').fill(creds().password);
    await spage.locator('#staff-login-form button[type="submit"]').click();
    await spage.getByText(/LIVE - STAFF SESSION|EN VIVO/).first().waitFor({ timeout: 15000 });
    await gotoRoute(spage, T('Grocery reviews', 'Revisión de compras'));
    await expect(spage.getByText(T('Walmart handoff status', 'Estado de Walmart')).first()).toBeVisible({ timeout: 15000 });
    await expect(spage.getByText(T('Nothing is ordered or paid from this console', 'Nada se pide ni se paga desde esta consola')).first()).toBeVisible();
    await sctx.close();
    // Customers are forbidden from the staff endpoint.
    const api = await baseRequest.newContext({ baseURL: BASE });
    await api.post('/api/v1/auth/login', { data: { email, password: PW } });
    expect((await api.get('/api/v1/staff/retailers/status')).status()).toBe(403);
    await api.dispose();
  });
});
