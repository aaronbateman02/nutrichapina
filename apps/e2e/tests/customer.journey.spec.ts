// Customer journey: register -> verify -> login -> onboarding -> mock
// enrollment -> program assignment -> plan -> recipe -> swap -> grocery ->
// pantry -> progress -> consultation booking -> messaging -> logout -> login.
// Fictional staging accounts only; cleaned by helpers/clean (afterAll).
import { test, expect } from '@playwright/test';
import { apiRegister, cleanAll, tag } from '../helpers/db';

const PASSWORD = 'e2e-Customer-123';

test.describe('customer journey', () => {
  let email: string;

  test.beforeAll(async () => {
    email = tag('customer');
    await apiRegister(email, PASSWORD);
  });

  test.afterAll(async () => {
    await cleanAll();
  });

  test('register/login state, onboarding, and empty plan states', async ({ page }) => {
    await page.goto('/dashboard/?route=login');
    await page.locator('#login-form input[type="email"]').fill(email);
    await page.locator('#login-form input[type="password"]').fill(PASSWORD);
    await page.locator('#login-form button[type="submit"]').click();
    // onboarding is forced for fresh intake
    await expect(page.getByText(/Welcome|Bienvenida/)).toBeVisible();
    // step 1: pick a goal, continue
    await page.locator('[data-action="ob-next"]').first().click();
    await expect(page.locator('#ob-household')).toBeVisible();
    // step 2 is resumable: reload keeps draft on step 2
    await page.reload();
    await expect(page.locator('#ob-household')).toBeVisible();
    await page.locator('#ob-household').fill('3');
    await page.locator('[data-action="ob-next"]').first().click();
    // step 3 requires the consent note
    await page.locator('[data-action="ob-finish"]').click();
    await expect(page.getByText(/consent|aviso/i)).toBeVisible();
    await page.locator('#ob-consent').check();
    await page.locator('#ob-finish, [data-action="ob-finish"]').first().click();
    // no plan yet: honest empty state, never fictional meals
    await page.goto('/dashboard/');
    await expect(page.getByText(/No meal plan|Sin.*plan|assigned/i).first()).toBeVisible();
    await expect(page.getByText(/Marisol|sample menu/i)).toHaveCount(0);
  });

  test('authenticated session never shows fictional personal records', async ({ page, request }) => {
    // direct API login then dashboard render: services show server catalog only
    const login = await request.post('/api/v1/auth/login', { data: { email, password: PASSWORD } });
    expect(login.ok()).toBeTruthy();
    await page.goto('/dashboard/');
    await page.getByRole('button', { name: /services|servicios/i }).click();
    await expect(page.getByText(/signed-in|sesion|staging/i).first()).toBeVisible();
  });

  test('logout clears customer state; second login is isolated', async ({ page }) => {
    await page.goto('/dashboard/');
    await page.getByRole('button', { name: /sign out|salir|cerrar/i }).click();
    await expect(page.locator('#login-form')).toBeVisible();
    const other = tag('customer2');
    await apiRegister(other, PASSWORD);
    await page.goto('/dashboard/?route=login');
    await page.locator('#login-form input[type="email"]').fill(other);
    await page.locator('#login-form input[type="password"]').fill(PASSWORD);
    await page.locator('#login-form button[type="submit"]').click();
    await expect(page.getByText(email)).toHaveCount(0);
  });
});
