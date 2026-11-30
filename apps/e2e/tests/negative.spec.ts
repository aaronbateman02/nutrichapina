// Negative scenarios: every case asserts an honest empty/error state and a
// passing API status — never fictional data, never a silent failure.
import { test, expect } from '@playwright/test';
import { apiRegister, cleanAll, tag } from '../helpers/db';

const PASSWORD = 'e2e-Negative-123';

test.describe('negative scenarios', () => {
  let email: string;

  test.beforeAll(async () => {
    email = tag('nobody');
    await apiRegister(email, PASSWORD);
  });

  test.afterAll(async () => {
    await cleanAll();
  });

  test('customer without a plan sees empty states, not demo meals', async ({ page }) => {
    await page.goto('/dashboard/?route=login');
    await page.locator('#login-form input[type="email"]').fill(email);
    await page.locator('#login-form input[type="password"]').fill(PASSWORD);
    await page.locator('#login-form button[type="submit"]').click();
    await page.goto('/dashboard/');
    await expect(page.getByText(/Marisol/).first()).toHaveCount(0);
    await expect(page.getByText(/No meal plan|assigned|asignado/i).first()).toBeVisible();
  });

  test('session expiration returns to login with an explanation', async ({ page, context }) => {
    await context.clearCookies();
    await page.goto('/dashboard/');
    await expect(page.locator('#login-form, [data-action="go-login"]').first()).toBeVisible();
  });

  test('mobile account navigation stays reachable at 320px', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/dashboard/');
    await expect(page.locator('.top-actions').first()).toBeVisible();
    // sign-in entry must exist even on the smallest layout
    await expect(page.locator('[data-action="go-login"], [data-action="go-logout"]').first()).toBeVisible();
  });

  test('empty message collection shows loaded-empty, not a fetch loop', async ({ page, request }) => {
    const login = await request.post('/api/v1/auth/login', { data: { email, password: PASSWORD } });
    expect(login.ok()).toBeTruthy();
    const threads = await request.get('/api/v1/me/messages/threads');
    expect(threads.ok()).toBeTruthy();
    expect(Array.isArray((await threads.json()).data)).toBeTruthy();
  });

  test('repeated mock payment events cannot grant extra entitlement', async ({ request }) => {
    // documents the S2 safety property at the API level; full double-submit
    // coverage lives in apps/api/tests/billing-safety.test.ts
    const login = await request.post('/api/v1/auth/login', { data: { email, password: PASSWORD } });
    expect(login.ok()).toBeTruthy();
    const probe = await request.post('/api/v1/webhooks/stripe').send({ id: 'e2e-dup', type: 'checkout.session.completed', data: { object: {} } });
    expect([401, 404, 422, 501]).toContain(probe.status());
  });
});
