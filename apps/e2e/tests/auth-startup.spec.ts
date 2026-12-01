// Finding 2 (re-review): no fictional content before auth resolves.
// Boot must show a neutral loading state while the session check is in
// flight, distinguish signed-out visitors from failed checks, and offer a
// retry instead of silently rendering guest mode.
import { test as base, expect, request as baseRequest, type Page } from '@playwright/test';
import { waitForAuthed } from '../helpers/auth';
import { BASE, tag, fileNS } from '../helpers/db';
const NS = fileNS();
import { Client } from 'pg';

const PW = 'AuthStart-123';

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

/** Delay (or fail) only the exact session probe, letting all other API calls through. */
async function slowProbe(page: Page, delayMs: number): Promise<void> {
  let first = true;
  await page.route('**/api/v1/me', async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname !== '/api/v1/me') return route.continue();
    if (first) {
      first = false;
      await new Promise((r) => setTimeout(r, delayMs));
    }
    return route.continue();
  });
}

async function failProbe(page: Page): Promise<void> {
  await page.route('**/api/v1/me', async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname !== '/api/v1/me') return route.continue();
    return route.abort('failed');
  });
}

const LOADING = /Checking your session|Comprobando tu sesión/i;
const FAILED = /Could not reach your account|No pudimos acceder/i;

base.describe('auth startup', () => {
  base('slow session check shows loading, never demo content', async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: BASE });
    const page = await ctx.newPage();
    await slowProbe(page, 2500);
    await page.goto('/dashboard/');
    // neutral loading state while the check is in flight...
    await expect(page.getByText(LOADING).first()).toBeVisible();
    // ...with no fictional guest content and no signed-in UI
    await expect(page.getByText(/Marisol/).first()).toHaveCount(0);
    await expect(page.locator('.demo-pill').first()).toHaveCount(0);
    // ...resolving into honest signed-out mode (not stuck on loading)
    await expect(page.locator('[data-action="go-login"]').first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(LOADING).first()).toHaveCount(0);
    await ctx.close();
  });

  base('returning customer sees loading, never the guest demo', async ({ browser }) => {
    const email = tag('authreturn', NS);
    await registerVerified(email, PW);
    const ctx = await browser.newContext({ baseURL: BASE });
    const page = await ctx.newPage();
    await page.goto('/dashboard/?route=login');
    await page.locator('#login-form input[type="email"]').fill(email);
    await page.locator('#login-form input[type="password"]').fill(PW);
    await page.locator('#login-form button[type="submit"]').click();
    await waitForAuthed(page, email);
    await slowProbe(page, 2500);
    await page.reload();
    await expect(page.getByText(LOADING).first()).toBeVisible();
    await expect(page.getByText(/Marisol/).first()).toHaveCount(0);
    // back in as themselves (server state resumes), never the demo;
    // the loading state must be gone, not just covered
    await waitForAuthed(page, email);
    await expect(page.getByText(LOADING).first()).toHaveCount(0);
    await expect(page.locator('#ob-cultural')).toBeVisible();
    await expect(page.getByText(/Marisol/).first()).toHaveCount(0);
    await ctx.close();
  });

  base('unreachable session check shows an error with retry, not silent demo', async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: BASE });
    const page = await ctx.newPage();
    await failProbe(page);
    await page.goto('/dashboard/');
    await expect(page.getByText(FAILED).first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Marisol/).first()).toHaveCount(0);
    await expect(page.locator('[data-action="go-login"]').first()).toHaveCount(0);
    // retry with a working backend lands in honest signed-out mode
    await page.unroute('**/api/v1/me');
    await page.locator('[data-action="auth-retry"]').click();
    await expect(page.locator('[data-action="go-login"]').first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(FAILED).first()).toHaveCount(0);
    await ctx.close();
  });
});
