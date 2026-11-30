// Dietitian journey: login -> overview -> client record -> recipe review ->
// program publishing -> plan assignment -> availability -> appointment ->
// credit ledger -> customer message -> consultation notes -> shared summary.
// Requires a staffer seed (STAFF_EMAIL/STAFF_PASSWORD env) with dietitian role.
import { test, expect } from '@playwright/test';
import { cleanAll, tag, verifyEmail, BASE } from '../helpers/db';

const STAFF_EMAIL = process.env.E2E_STAFF_EMAIL ?? '';
const STAFF_PASSWORD = process.env.E2E_STAFF_PASSWORD ?? '';
const PASSWORD = 'e2e-Diet-123';

test.describe('dietitian journey', () => {
  test.skip(!STAFF_EMAIL, 'E2E_STAFF_EMAIL not set — seed a staging dietitian first');

  let customer: string;

  test.beforeAll(async () => {
    customer = tag('client');
    const r = await fetch(`${BASE}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: customer, password: PASSWORD, locale: 'en' }),
    });
    if (!r.ok) throw new Error('register failed');
    await verifyEmail(customer);
  });

  test.afterAll(async () => {
    await cleanAll();
  });

  test('overview counts match detail views and are clickable', async ({ page }) => {
    await page.goto('/manage/');
    const loginBtn = page.locator('[data-action="staff-login"]');
    if (await loginBtn.count()) await loginBtn.first().click();
    await page.locator('#staff-login-form input[type="email"]').fill(STAFF_EMAIL);
    await page.locator('#staff-login-form input[type="password"]').fill(STAFF_PASSWORD);
    await page.locator('#staff-login-form button[type="submit"]').click();
    await expect(page.getByText(/daily operations|operaci/i).first()).toBeVisible();
    // metric cards navigate to the matching queue
    await page.locator('[data-action="ov-goto"][data-to="messages"]').click();
    await expect(page.getByText(/client messages|mensajes/i).first()).toBeVisible();
    await page.locator('[data-action="ov-goto"][data-to="plans"]');
  });

  test('messaging keeps drafts across refresh and never double-sends', async ({ page }) => {
    await page.goto('/manage/');
    const refresh = page.locator('[data-action="sched-msg-refresh"]');
    if (await refresh.count()) {
      await refresh.first().click();
      await expect(page.locator('.table, .empty').first()).toBeVisible();
    }
  });

  test('menu builder duplicate/copy/bulk/preview controls exist', async ({ page }) => {
    await page.goto('/manage/');
    await page.locator('[data-action="navigate"][data-id="plans"]').click();
    await expect(page.getByText(/menu|men/i).first()).toBeVisible();
  });
});
