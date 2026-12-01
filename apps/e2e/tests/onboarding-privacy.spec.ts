// Finding 1 (re-review): onboarding drafts are sensitive health data and must
// never persist in localStorage. Drafts persist through the authenticated
// intake/household endpoints (server-merged, never completed by drafts);
// localStorage keeps only non-sensitive UI prefs. Logout purges account
// state; a one-time migration purges drafts stored by older builds.
import { test as base, expect, request as baseRequest, type Page } from '@playwright/test';
import { waitForAuthed } from '../helpers/auth';
import { BASE, tag, fileNS } from '../helpers/db';
const NS = fileNS();
import { Client } from 'pg';

const PW = 'Priv-Pass-123';
const CULT = 'zebra orchard privacy';
const SHARED = 'fireside dinner privacy';
const ALLERGY = 'quince';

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

async function localStorageDump(page: Page): Promise<string> {
  return page.evaluate(() => {
    const out: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) || '';
      out.push(k + '=' + (localStorage.getItem(k) || ''));
    }
    return out.join('\n');
  });
}

async function uiLogin(page: Page, email: string): Promise<void> {
  await page.goto('/dashboard/?route=login');
  await page.locator('#login-form input[type="email"]').fill(email);
  await page.locator('#login-form input[type="password"]').fill(PW);
  await page.locator('#login-form button[type="submit"]').click();
  await waitForAuthed(page, email);
}

base.describe('onboarding draft privacy', () => {
  base('drafts persist server-side and never touch localStorage', async ({ browser }) => {
    const email = tag('privdraft', NS);
    await registerVerified(email, PW);
    const ctx = await browser.newContext({ baseURL: BASE });
    const page = await ctx.newPage();
    await uiLogin(page, email);
    await expect(page.locator('#ob-cultural')).toBeVisible();
    // step 1 answers
    await page.locator('[data-action="ob-goal"][data-val="energy"]').click();
    await page.locator('#ob-cultural').fill(CULT);
    // step 2 answers (debounced server push covers fields the step
    // buttons do not explicitly PUT)
    await page.locator('[data-action="ob-next"]').first().click();
    await expect(page.locator('#ob-household')).toBeVisible();
    await page.locator('#ob-household').fill('4');
    await page.locator('#ob-shared').fill(SHARED);
    // the draft must land on the server (never rely on local copy)
    const api = await baseRequest.newContext({ baseURL: BASE });
    const login = await api.post('/api/v1/auth/login', { data: { email, password: PW } });
    expect(login.ok()).toBeTruthy();
    await expect(async () => {
      const r = await api.get('/api/v1/me/intake');
      const data = ((await r.json()) as { data: { cultural_prefs?: string; shared_meals?: string } | null }).data;
      expect(data?.cultural_prefs).toBe(CULT);
      expect(data?.shared_meals).toBe(SHARED);
    }).toPass({ timeout: 20000 });
    // ...and never in device storage, even after typing + navigation
    const dump = await localStorageDump(page);
    expect(dump).not.toContain(CULT);
    expect(dump).not.toContain(SHARED);
    expect(dump).not.toContain('obDraftVals');
    // reload resumes from the server copy
    await page.reload();
    await expect(page.locator('#ob-household')).toBeVisible();
    await expect(page.locator('#ob-household')).toHaveValue('4');
    await expect(page.locator('#ob-shared')).toHaveValue(SHARED);
    const dump2 = await localStorageDump(page);
    expect(dump2).not.toContain(CULT);
    expect(dump2).not.toContain('obDraftVals');
    await api.dispose();
    await ctx.close();
  });

  base('logout clears local state; login resumes from the server', async ({ browser }) => {
    const email = tag('privlogout', NS);
    await registerVerified(email, PW);
    const ctx = await browser.newContext({ baseURL: BASE });
    const page = await ctx.newPage();
    await uiLogin(page, email);
    await page.locator('[data-action="ob-goal"][data-val="energy"]').click();
    await page.locator('#ob-cultural').fill(CULT);
    const api = await baseRequest.newContext({ baseURL: BASE });
    const login = await api.post('/api/v1/auth/login', { data: { email, password: PW } });
    expect(login.ok()).toBeTruthy();
    await expect(async () => {
      const r = await api.get('/api/v1/me/intake');
      expect(((await r.json()) as { data?: { cultural_prefs?: string } }).data?.cultural_prefs).toBe(CULT);
    }).toPass({ timeout: 20000 });
    await api.dispose();
    await page.locator('[data-action="go-logout"]').click();
    await expect(page.locator('[data-action="go-login"]').first()).toBeVisible();
    const dump = await localStorageDump(page);
    expect(dump).not.toContain(CULT);
    expect(dump).not.toContain('obDraftVals');
    // back in: the server copy resumes, storage stays clean
    await uiLogin(page, email);
    await expect(page.locator('#ob-cultural')).toHaveValue(CULT);
    expect(await localStorageDump(page)).not.toContain('obDraftVals');
    await ctx.close();
  });

  base('legacy localStorage drafts are purged on boot', async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: BASE });
    const page = await ctx.newPage();
    await page.goto('/dashboard/');
    await page.evaluate(({ cult, allergy }: { cult: string; allergy: string }) => {
      const v = JSON.stringify({ route: 'onboarding', obStep: 2, obDraftVals: { cultural: cult, allergies: allergy } });
      localStorage.setItem('nutri-chapina-portal-demo-v1', v);
      localStorage.setItem('nutri-chapina-portal-demo-v1::legacy@example.com', v);
    }, { cult: CULT, allergy: ALLERGY });
    await page.reload();
    await expect
      .poll(async () => localStorageDump(page), { timeout: 10000 })
      .not.toContain('obDraftVals');
    const dump = await localStorageDump(page);
    expect(dump).not.toContain(CULT);
    expect(dump).not.toContain(ALLERGY);
    // non-sensitive prefs in the same keys survive the purge
    expect(dump).toContain('obStep');
    await ctx.close();
  });
});
