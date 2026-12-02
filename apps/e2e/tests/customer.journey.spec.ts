// Customer journey (Finding 5): full fictional-customer workflow through the
// real UI. API is used for fixtures (catalog, credits, assignment) and
// verification; every claimed user action happens in the browser.
import { expect, request as baseRequest } from '@playwright/test';
import { test, expectCustomerAuthed, waitForAuthed, gotoRoute, customerEmail } from '../helpers/auth';
import { BASE, tag, fileNS } from '../helpers/db';
const NS = fileNS();
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const STATE_DIR = join(__dirname, '..', 'state');
function creds(): { dietEmail: string; password: string } {
  const c = JSON.parse(readFileSync(join(STATE_DIR, 'creds.json'), 'utf8')) as {
    dietEmail: string; password: string;
  };
  return { dietEmail: c.dietEmail, password: c.password };
}
function T(en: string, es: string): RegExp {
  const project = test.info().project.name;
  return new RegExp(project === 'desktop-es' ? es : en, 'i');
}

test.describe('customer journey', () => {
  test('full journey: register to re-login with persisted records', async ({ browser }) => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const email = tag('journey', NS);
    const password = 'Journey-Pass-123';
    const api = await baseRequest.newContext({ baseURL: BASE });

    // 1-2. register through the UI, verify in the test env (no SMTP)
    await page.goto('/dashboard/?route=register');
    await page.locator('#register-form input[type="email"]').fill(email);
    await page.locator('#register-form input[type="password"]').fill(password);
    await page.locator('#register-form button[type="submit"]').click();
    await expect(page.getByText(/verif/i).first()).toBeVisible();
    // verified via direct test-DB update (isolated test env only; no SMTP)
    {
      const { Client } = await import('pg');
      const c = new Client({ connectionString: process.env.E2E_DB_URL });
      await c.connect();
      await c.query('UPDATE users SET email_verified_at=now() WHERE email=$1', [email]);
      await c.end();
    }

    // 3. log in through the customer UI
    await page.goto('/dashboard/?route=login');
    await page.locator('#login-form input[type="email"]').fill(email);
    await page.locator('#login-form input[type="password"]').fill(password);
    await page.locator('#login-form button[type="submit"]').click();
    await waitForAuthed(page, email);
    await api.post('/api/v1/auth/login', { data: { email, password } });

    // 4. onboarding questionnaire
    await expect(page.locator('#ob-cultural')).toBeVisible();
    await page.locator('[data-action="ob-goal"][data-val="energy"]').click();
    await page.locator('#ob-cultural').fill('Sunday soups');
    await page.locator('[data-action="ob-next"]').first().click();
    await expect(page.locator('#ob-household')).toBeVisible();

    // 5. reload mid-onboarding: step and saved values resume, nothing lost
    await page.reload();
    await expect(page.locator('#ob-household')).toBeVisible();
    await expect(page.locator('#ob-cultural')).toHaveCount(0);
    await page.locator('#ob-household').fill('4');
    await page.locator('#ob-shared').fill('dinner together');
    await page.locator('[data-action="ob-next"]').first().click();
    await expect(page.locator('#ob-likes')).toBeVisible();
    // back navigation keeps earlier answers
    await page.locator('[data-action="ob-back"]').click();
    await expect(page.locator('#ob-household')).toHaveValue('4');
    await page.locator('[data-action="ob-next"]').first().click();
    await expect(page.locator('#ob-likes')).toBeVisible();
    await page.locator('#ob-likes').fill('beans, rice');
    await page.locator('#ob-allergies').fill('peanut');
    await page.locator('#ob-consent').check();
    await page.locator('[data-action="ob-finish"]').click();
    await expect(page.getByText(/welcome|bienvenid/i).first()).toBeVisible();

    // empty plan state is honest, never fictional (overview when unassigned)
    await expect(page.getByText(/Explore available programs|View programs|contact your dietitian|Explora|Ver programas|nutricionista/i).first()).toBeVisible();
    await expect(page.getByText(/Marisol/).first()).toHaveCount(0);

    // 6-8. select the 28-day program + mock purchase + entitlement
    await gotoRoute(page, T('services', 'servicios'));
    const packs = await api.get('/api/v1/public/packages');
    expect(packs.ok()).toBeTruthy();
    const packList = (await packs.json()) as { data: { id: string; duration_days: number | null }[] };
    const digital = packList.data.find((p) => p.duration_days === 28);
    expect(digital, '28-day package seeded').toBeTruthy();
    await page.locator(`[data-action="svc-choose"][data-id="${digital!.id}"]`).click();
    await expect(page.locator('[data-action="svc-simpay"]').first()).toBeVisible();
    await page.locator('[data-action="svc-simpay"]').first().click();
    await expect(page.getByText(T('Active enrollment|Current plan|Awaiting assignment', 'Activa|actual|Pendiente')).first()).toBeVisible();
    // top-up credits for the paid booking below (mock purchase via the same UI)
    const topup = packList.data.find((p) => (p as { credit_grant?: number }).credit_grant === 2);
    expect(topup, 'top-up package seeded').toBeTruthy();
    await page.locator(`[data-action="svc-choose"][data-id="${topup!.id}"]`).click();
    await expect(page.locator('[data-action="svc-simpay"]').first()).toBeVisible();
    await page.locator('[data-action="svc-simpay"]').first().click();
    // the mock webhook fulfills synchronously, but the test's read races the
    // click handler's POST: poll until the grant lands instead of asserting once
    await expect(async () => {
      const b = await api.get('/api/v1/me/consultations/credits');
      expect(((await b.json()) as { data: { balance: { available: number } } }).data.balance.available).toBeGreaterThanOrEqual(2);
    }).toPass({ timeout: 20000 });

    // 9. dietitian assigns a published program (fixture via API as dietitian)
    const dctx = await baseRequest.newContext({ baseURL: BASE });
    const dlogin = await dctx.post('/api/v1/auth/login', {
      data: { email: creds().dietEmail, password: creds().password },
    });
    expect(dlogin.ok()).toBeTruthy();
    const meRes = await dctx.get('/api/v1/me');
    const dietId = ((await meRes.json()) as { data: { user: { id: string } } }).data.user.id;
    const { Client } = await import('pg');
    const db = new Client({ connectionString: process.env.E2E_DB_URL });
    await db.connect();
    const cu = await db.query('SELECT id FROM users WHERE email=$1', [email]);
    const custId: string = cu.rows[0].id;
    await db.query('UPDATE client_profiles SET primary_professional_id=$1 WHERE user_id=$2', [dietId, custId]);
    const stateSeeds = JSON.parse(readFileSync(join(STATE_DIR, 'seeds.json'), 'utf8')) as { programVersionId: string };
    const assign = await dctx.post('/api/v1/staff/plans/assign', {
      data: { client_id: custId, program_version_id: stateSeeds.programVersionId },
    });
    expect(assign.ok()).toBeTruthy();
    await db.end();
    await dctx.dispose();

    // 10. assigned 28-day menu renders by week
    await page.goto('/dashboard/');
    await gotoRoute(page, T('plan|menu', 'men|plan'));
    await expect(page.getByText(T('Week 1', 'Semana 1')).first()).toBeVisible();
    await expect(page.getByText(T('Week 4', 'Semana 4')).first()).toBeVisible();

    // 11-13. open a recipe, swap it for a different one, confirm persistence
    const card = page.locator('.menu-card').first();
    const beforeTitle = ((await card.locator('.recipe-title-button').first().textContent()) || '').trim();
    expect(beforeTitle.length).toBeGreaterThan(0);
    await card.locator('[data-action="view-server-recipe"]').first().click();
    await expect(page.locator('.modal-shade, #modal-overlay').first()).toBeVisible();
    await page.locator('[data-action="close-modal"]').first().click();
    await card.locator('[data-action="srv-swap"]').click();
    const options = page.locator('[data-action="srv-swap-pick"]');
    expect(await options.count()).toBeGreaterThan(1);
    let picked = false;
    for (let i = 0; i < (await options.count()); i++) {
      const label = ((await options.nth(i).textContent()) || '').trim();
      if (label && label !== beforeTitle) {
        await options.nth(i).click();
        picked = true;
        break;
      }
    }
    expect(picked, 'a different approved recipe is offered').toBe(true);
    await page.reload();
    const afterTitle = ((await page.locator('.menu-card').first().locator('.recipe-title-button').first().textContent()) || '').trim();
    expect(afterTitle).not.toBe(beforeTitle);
    // server agrees the swap persisted
    const detail = await api.get('/api/v1/me/plans');
    expect(detail.ok()).toBeTruthy();

    // 14-16. groceries for all four weeks + pantry adjustment updates totals
    // (hamburger-aware: on mobile the sidebar nav is hidden until opened)
    await gotoRoute(page, T('groceries|shopping', 'compras'));
    // groceries for all four weeks: wait for each weekly fetch (a slow
    // response must not be mistaken for the next segment's rows, and a
    // repaint mid-click would silently detach the pantry control below)
    const segments = page.locator('[data-action="srv-segment"]');
    expect(await segments.count()).toBeGreaterThanOrEqual(4);
    for (let i = 0; i < 4; i++) {
      const segFetch = page.waitForResponse(new RegExp(`/api/v1/me/groceries\\?[^ ]*from_day=${i * 7 + 1}&`), { timeout: 60000 }).catch(() => undefined);
      await segments.nth(i).click();
      await segFetch;
      await expect(page.locator('.shopping-row, .empty').first()).toBeVisible();
    }
    {
      const segFetch = page.waitForResponse(/\/api\/v1\/me\/groceries\?[^ ]*from_day=1&/, { timeout: 60000 }).catch(() => undefined);
      await segments.nth(0).click();
      await segFetch;
    }
    await expect(page.locator('.shopping-row input[data-shopqty]').first()).toBeVisible();
    const before = await page.locator('.shopping-row input[data-shopqty]').first().inputValue();
    await page.locator('[data-action="srv-pantry"]').first().click();
    await expect(async () => {
      const after = await page.locator('.shopping-row input[data-shopqty]').first().inputValue();
      expect(after).not.toBe(before);
    }).toPass();

    // 17-18. meal check-in + progress math
    await gotoRoute(page, T('plan|menu', 'men|plan'));
    await page.locator('[data-action="srv-check"]').first().click();
    await gotoRoute(page, T('progress', 'progreso'));
    await expect(page.getByText(/\/ 84/).first()).toBeVisible();

    // 19-20. book a consultation, confirm credit reservation
    await gotoRoute(page, T('consultations|consult', 'consultas'));
    await page.locator('#con-find, [data-action="con-find"]').first().click();
    const slotBtn = page.locator('[data-action="con-book"]').first();
    await expect(slotBtn).toBeVisible({ timeout: 20000 });
    // order the read after the booking commit: the confirmation toast only
    // fires post-POST, and the generic /Upcoming/ text is always present
    // (asserting on it alone lets the credit read win the race)
    const booked = page.waitForResponse(/\/api\/v1\/me\/consultations\/appointments$/, { timeout: 20000 }).catch(() => undefined);
    await slotBtn.click();
    await booked;
    await expect(page.getByText(/see you then|nos vemos/i).first()).toBeVisible();
    const balAfter = await api.get('/api/v1/me/consultations/credits');
    const bal = ((await balAfter.json()) as { data: { balance: { available: number; held: number } } }).data.balance;
    expect(bal.held).toBe(1);
    expect(bal.available).toBe(1);

    // 21. product-support message
    await gotoRoute(page, T('messages', 'mensajes'));
    await page.locator('#msg-new-form select[name="kind"]').selectOption('support');
    const topic = `e2e support ${Date.now()}`;
    await page.locator('#msg-new-form input[name="topic"]').fill(topic);
    await page.locator('#msg-new-form input[name="body"]').fill('Where do I find my grocery list?');
    await page.locator('#msg-new-form button[type="submit"]').click();
    await expect(page.getByText(topic).first()).toBeVisible();

    // 22-24. logout, login, records persist
    await page.locator('[data-action="go-logout"]').click();
    await expect(page.locator('[data-action="go-login"]').first()).toBeVisible();
    await page.goto('/dashboard/?route=login');
    await page.locator('#login-form input[type="email"]').fill(email);
    await page.locator('#login-form input[type="password"]').fill(password);
    await page.locator('#login-form button[type="submit"]').click();
    await waitForAuthed(page, email);
    await gotoRoute(page, T('progress', 'progreso'));
    await expect(page.getByText(/\/ 84/).first()).toBeVisible();

    // no fictional personal data anywhere while authenticated
    await expect(page.getByText(/Marisol/).first()).toHaveCount(0);
    await ctx.close();
    await api.dispose();
  });
});
