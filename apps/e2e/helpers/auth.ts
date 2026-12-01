// Shared authenticated fixtures (Finding 3).
// Storage states are captured once in global setup via real UI login;
// every test gets a FRESH browser context with that state plus an explicit
// assertion that the session belongs to the intended account.
import { test as base, expect, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const STATE_DIR = join(__dirname, '..', 'state');

function stateFile(name: string): string {
  return join(STATE_DIR, name);
}

export async function expectCustomerAuthed(page: Page, email: string): Promise<void> {
  const authed = await page.evaluate(
    (want) => (window as unknown as { __ncAccount?: { email?: string } }).__ncAccount?.email === want,
    email,
  );
  expect(authed, `browser is not authenticated as ${email}`).toBe(true);
  // guard against passing via the fictional guest/demo interface
  await expect(page.getByText(/Marisol/).first()).toHaveCount(0);
}

export async function expectStaffAuthed(page: Page): Promise<void> {
  await expect(page.getByText(/LIVE - STAFF SESSION|EN VIVO/).first()).toBeVisible();
  await expect(page.getByText(/STAFF DEMO|DEMO INTERNA/).first()).toHaveCount(0);
}

export async function gotoRoute(page: Page, name: string | RegExp): Promise<void> {
  const ham = page.locator(".hamburger");
  try {
    if (await ham.isVisible({ timeout: 1500 })) {
      // open the drawer nav and prove it opened: a click that lands on a
      // repainted (detached) node is a silent no-op leaving nav off-canvas
      await ham.click();
      const opened = await page.locator('#sidebar.open, .sidebar.open').waitFor({ state: 'visible', timeout: 3000 }).then(() => true).catch(() => false);
      if (!opened) {
        await ham.click();
        await page.locator('#sidebar.open, .sidebar.open').waitFor({ state: 'visible', timeout: 5000 }).catch(() => undefined);
      }
    }
  } catch (e) { /* desktop: no hamburger */ }
  await page.getByRole("button", { name }).first().click();
}

export async function waitForAuthed(page: Page, email: string): Promise<void> {
  await page.waitForFunction(
    (want) => (window as unknown as { __ncAccount?: { email?: string } }).__ncAccount?.email === want,
    email,
    { timeout: 20000 },
  );
  await expectCustomerAuthed(page, email);
}

export function customerEmail(): string {
  return readFileSync(join(STATE_DIR, 'customer-email.txt'), 'utf8').trim();
}

type Fixtures = {
  customerPage: Page;
  staffPage: Page;
};

export const test = base.extend<Fixtures>({
  customerPage: async ({ browser }, use) => {
    const ctx = await browser.newContext({ storageState: stateFile('customer.json') });
    const page = await ctx.newPage();
    await page.goto('/dashboard/');
    await expectCustomerAuthed(page, customerEmail());
    await use(page);
    await ctx.close();
  },
  staffPage: async ({ browser }, use, testInfo) => {
    const ctx = await browser.newContext({ storageState: stateFile('staff.json') });
    // The manage console reads its language from localStorage at boot (it
    // does not follow the browser locale), so set it explicitly per project.
    // This makes desktop-es exercise the real Spanish UI, not English.
    if (testInfo.project.name === 'desktop-es') {
      await ctx.addInitScript(() => localStorage.setItem('nutri-admin-lang', 'es'));
    }
    const page = await ctx.newPage();
    await page.goto('/manage/');
    await expectStaffAuthed(page);
    await use(page);
    await ctx.close();
  },
});

export { expect };
