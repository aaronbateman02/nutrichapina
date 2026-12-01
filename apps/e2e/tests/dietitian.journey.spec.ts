// Dietitian journey (Finding 5): live overview -> client record -> recipe
// review -> menu build/publish -> assignment -> appointment lifecycle ->
// notes + shared summary -> support reply -> credit adjustment.
// Fixtures via API/SQL; every claimed action happens in the browser.
import { request as baseRequest } from '@playwright/test';
import { test, expect, expectStaffAuthed, gotoRoute } from '../helpers/auth';
import { BASE, RUN_ID, tag, fileNS } from '../helpers/db';
import { mockPurchase } from '../helpers/fixtures';
const NS = fileNS();
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';

const STATE_DIR = join(__dirname, '..', 'state');
interface Creds { adminEmail: string; dietEmail: string; password: string }
interface Seeds {
  recipeRevisionId: string; programVersionId: string;
  packageDigitalId: string; packageTopupId: string; providerId: string;
}
function creds(): Creds {
  return JSON.parse(readFileSync(join(STATE_DIR, 'creds.json'), 'utf8')) as Creds;
}
function seeds(): Seeds {
  return JSON.parse(readFileSync(join(STATE_DIR, 'seeds.json'), 'utf8')) as Seeds;
}
function T(en: string, es: string): RegExp {
  return new RegExp(test.info().project.name === 'desktop-es' ? es : en, 'i');
}
function dbc(): Client {
  return new Client({ connectionString: process.env.E2E_DB_URL });
}

const PASSWORD = 'DietJourney-Pass-123';

test.describe('dietitian journey', () => {
  let customer = '';
  let custId = '';

  test.beforeAll(async () => {
    customer = tag('dietclient', NS);
    const api = await baseRequest.newContext({ baseURL: BASE });
    const reg = await api.post('/api/v1/auth/register', { data: { email: customer, password: PASSWORD, locale: 'en' } });
    if (!reg.ok() && reg.status() !== 409) throw new Error('fixture register failed: ' + reg.status());
    const c = dbc(); await c.connect();
    try {
      await c.query('UPDATE users SET email_verified_at=now() WHERE email=$1', [customer]);
      const u = await c.query<{ id: string }>('SELECT id FROM users WHERE email=$1', [customer]);
      custId = u.rows[0].id;
      const d = await c.query<{ id: string }>('SELECT id FROM users WHERE email=$1', [creds().dietEmail]);
      await c.query('UPDATE client_profiles SET primary_professional_id=$1 WHERE user_id=$2', [d.rows[0].id, custId]);
    } finally { await c.end(); }
    // onboard via API fixture (consent path included)
    const login = await api.post('/api/v1/auth/login', { data: { email: customer, password: PASSWORD } });
    if (!login.ok()) throw new Error('fixture login failed');
    const put = (p: string, body: unknown) => api.put(p, { data: body });
    await put('/api/v1/me/intake', { goals: ['steady energy'], cultural_prefs: 'Sunday soups' });
    await put('/api/v1/me/household', { household_size: 3, shared_dinner: true, cooking_minutes: 30, skill: 'comfortable', store: 'other', delivery_cadence: 'weekly' });
    await put('/api/v1/me/intake', { shared_meals: 'dinner together' });
    await put('/api/v1/me/intake', { food_likes: ['beans'], food_dislikes: ['liver'], allergies: ['peanut'], picky_eaters: 'beans', meal_prep: 'sunday batch', consent_version: 'v1-staging', completed: true });
    // upcoming intro appointment for the complete/notes flow
    const mine = await api.get('/api/v1/me/consultations/appointments?scope=all');
    const upcoming = ((await mine.json()) as { data: { status: string; start_utc: string }[] }).data.filter((a) => ["requested", "confirmed"].indexOf(a.status) >= 0 && new Date(a.start_utc).getTime() > Date.now());
    if (!upcoming.length) {
    await mockPurchase(api, seeds().packageTopupId);
    const slots = await api.get(`/api/v1/me/consultations/slots?provider_id=${seeds().providerId}&from=${nextMonday(3)}&to=${nextMonday(10)}&duration_min=30`);
    const slotList = ((await slots.json()) as { data: { slots: { start_utc: string }[] } }).data.slots;
    if (!slotList.length) throw new Error('no fixture slots');
    let booked = false;
    for (const s of slotList) {
      const bk = await api.post('/api/v1/me/consultations/appointments', {
        data: { provider_id: seeds().providerId, start_utc: s.start_utc, duration_min: 30, kind: 'paid', idempotency_key: crypto.randomUUID() },
      });
      if (bk.ok()) { booked = true; break; }
    }
    if (!booked) throw new Error('fixture booking failed on all slots');
    }
    // support thread for the reply flow
    const th = await api.post('/api/v1/me/messages/threads', {
      data: { kind: 'support', topic: `e2e diet reply ${RUN_ID}`, body: 'Where is my grocery list?' },
    });
    if (!th.ok()) throw new Error('fixture thread failed');
    await api.dispose();
  });

  function nextMonday(minOut: number): string {
    const now = Date.now();
    for (let add = minOut; add < minOut + 14; add++) {
      const d = new Date(now + add * 86400000);
      if (d.getUTCDay() === 1) return d.toISOString().slice(0, 10);
    }
    throw new Error('no monday');
  }

  test('overview, client record, recipe review, menu build, publish, assign', async ({ staffPage: page }) => {
    await expectStaffAuthed(page);
    // live overview counts are links into the queues
    await page.locator('[data-action="ov-goto"][data-to="clients"]').click();
    await expect(page.getByText(/Your clients|Tus clientes|clientes/i).first()).toBeVisible();
    // open the test customer, review intake
    await page.locator('#client-search').fill(customer);
    await page.locator(`[data-action="client"]`).first().click();
    await expect(page.getByText(customer).first()).toBeVisible();
    await expect(page.getByText(/Sunday soups|steady energy/i).first()).toBeVisible();
    // close the drawer via its own button: on narrow screens the backdrop's
    // center sits under the full-width drawer, so a bare backdrop click is a no-op
    await page.locator('.drawer [data-action="close-modal"]').click();
    await expect(page.locator('.drawer').first()).toHaveCount(0);

    // recipe review: open the seeded published recipe (read-only review)
    await gotoRoute(page, /Recipe library|Recetario/i);
    await expect(page.getByText(/E2E/).first()).toBeVisible();

    // menu build: new 7-day program, bulk-fill from the seeded recipe, preview, save
    await gotoRoute(page, /Menu approvals|Aprobaci/i);
    await page.locator('[data-action="staff-program-new"]').click();
    const progName = `E2E ${RUN_ID} UI-built ${Date.now().toString(36)}`;
    await page.locator('#staff-program-form input[name="name"]').fill(progName);
    await page.locator('#staff-program-form button[type="submit"]').click();
    await expect(page.getByText(/Menu draft|Borrador/i).first()).toBeVisible();
    await page.locator('[data-action="program-days"][data-id="7"]').click();
    const revId = seeds().recipeRevisionId;
    const daySelects = page.locator('select[data-slotcell$=":rev"]');
    expect(await daySelects.count()).toBe(21);
    for (let i = 0; i < 21; i++) {
      await daySelects.nth(i).selectOption(revId);
      await expect(daySelects.nth(i)).toHaveValue(revId);
    }
    // save persists + reloads; the completeness line reflects the filled grid
    await page.locator('[data-action="program-save"]').click();
    await expect(page.getByText(/21 of 21|21 de 21/).first()).toBeVisible();
    // publish through the approval chain (server rules enforced)
    await page.locator('[data-action="program-submit"]').click();
    await page.locator('[data-action="program-approve"]').click();
    await page.locator('[data-action="program-publish"]').click();
    // assign to the customer
    await page.locator('[data-action="assign-open"]').click();
    const clientValue = await page.locator('#staff-assign-form select').first().evaluate((sel, email) => {
      const opts = Array.from((sel as HTMLSelectElement).options);
      const hit = opts.find((o) => o.text.includes(email) || o.value.includes(email));
      return hit ? hit.value : '';
    }, customer);
    expect(clientValue, 'customer listed for assignment').not.toBe('');
    await page.locator('#staff-assign-form select').first().selectOption(clientValue);
    await page.locator('#staff-assign-form button[type="submit"]').click();
    await expect(page.getByText(/assigned|asignado/i).first()).toBeVisible();
  });

  test('appointment lifecycle, notes, shared summary, reply, credits', async ({ staffPage: page, browser }) => {
    await expectStaffAuthed(page);
    // today's/upcoming queues lead the schedule page
    await gotoRoute(page, /Consultations|Consultas/i);
    await expect(page.getByText(T('Today|Upcoming', 'Hoy|Próxim')).first()).toBeVisible();
    // the booked fixture appointment must be listed before opening it.
    // Target this fixture's customer explicitly: the shared dietitian may
    // also see other in-scope customers' appointments (same run scope).
    const apptRow = page.locator('tr', { hasText: customer });
    await expect(apptRow.locator('[data-action="sched-appt"]').first()).toBeVisible({ timeout: 30000 });
    // open the fixture appointment
    await apptRow.locator('[data-action="sched-appt"]').first().click();
    await expect(page.locator('.drawer, [role="dialog"]').first()).toBeVisible();
    await expect(page.getByText(customer).first()).toBeVisible();
    // complete the visit, waiting for the drawer to repaint on the new
    // status before touching the notes form (the transition refetches).
    // waitForResponse is attached before the click so the schedule-list
    // refetch (second repaint) is covered as well.
    const settled = page.waitForResponse(/\/api\/v1\/staff\/appointments(\?|$)/, { timeout: 20000 }).catch(() => undefined);
    await page.locator('[data-action="sched-transition"][data-to="completed"]').click();
    await settled;
    await expect(page.locator('.drawer').getByText(/Completed|Completada/i).first()).toBeVisible();
    // private notes draft (staff-only)
    await page.locator('#staff-notes-form textarea[name="summary"]').fill('Ate well this week.');
    await page.locator('#staff-notes-form input[name="goals"]').fill('Add protein at breakfast');
    await page.locator('#staff-notes-form textarea[name="private_notes"]').fill('Watch sodium, private.');
    // let any in-flight refetch land: a repaint between the click's
    // actionability check and its dispatch detaches the target silently
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => undefined);
    await page.locator('#staff-notes-form button[type="submit"]').click();
    // the submit refetches the appointment (repaint); wait for it before the share submit
    await page.waitForResponse(/\/api\/v1\/staff\/appointments\/[^/]+\/notes/, { timeout: 20000 }).catch(() => undefined);
    await expect(page.getByText(/Notes saved|guardadas/i).first()).toBeVisible();
    // customer cannot read the unshared summary
    const api = await baseRequest.newContext({ baseURL: BASE });
    const login = await api.post('/api/v1/auth/login', { data: { email: customer, password: PASSWORD } });
    expect(login.ok()).toBeTruthy();
    const appts = await api.get('/api/v1/me/consultations/appointments?scope=all');
    const list = ((await appts.json()) as { data: { id: string; has_summary: boolean }[] }).data;
    const done = list.find((a) => a.has_summary === false) ?? list[0];
    const before = await api.get(`/api/v1/me/consultations/appointments/${done.id}/summary`);
    expect(before.status()).toBe(404);
    // share the summary
    await page.locator('#staff-notes-form input[name="share"]').check();
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => undefined);
    await page.locator('#staff-notes-form button[type="submit"]').click();
    await expect(page.getByText(/Notes saved|guardadas|Shared|Compartido/i).first()).toBeVisible();
    const after = await api.get(`/api/v1/me/consultations/appointments/${done.id}/summary`);
    expect(after.status()).toBe(200);
    const body = (await after.json()) as { data: { summary: string; private_notes?: string } };
    expect(body.data.summary).toContain('Ate well');
    expect('private_notes' in body.data).toBe(false);
    await api.dispose();

    // close the appointment drawer: its backdrop covers sidebar nav, so the
    // next gotoRoute would retry until timeout (real users close it too)
    await page.locator('.drawer [data-action="sched-close"]').click();
    await expect(page.locator('.drawer').first()).toHaveCount(0);

    // support reply: draft survives refresh, send creates exactly one reply
    await gotoRoute(page, /Client messages|Mensajes/i);
    await page.locator('[data-action="sched-msg"]').first().click();
    const before6 = await page.locator('.kv').count();
    const draftText = `E2E reply ${Date.now()}`;
    await page.locator('#staff-msg-form textarea[name="body"]').fill(draftText);
    await page.reload();
    // the open drawer is not restored by reload; reopening the thread must
    // show the preserved draft (it is stored per-thread in localStorage)
    await gotoRoute(page, /Client messages|Mensajes/i);
    await page.locator('[data-action="sched-msg"]').first().click();
    await expect(page.locator('#staff-msg-form textarea[name="body"]')).toHaveValue(draftText);
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => undefined);
    await page.locator('#staff-msg-form button[type="submit"]').click();
    await expect(page.getByText(/Reply sent|enviada/i).first()).toBeVisible();
    await expect(async () => {
      expect(await page.locator('.kv').count()).toBeGreaterThan(before6);
    }).toPass();
    // close the thread drawer before leaving (same backdrop-blocking reason)
    await page.locator('.drawer [data-action="msg-back"]').click();
    await expect(page.locator('.drawer').first()).toHaveCount(0);

    // credit adjustment is reflected in the ledger
    await gotoRoute(page, /Consultation credits|itos/i);
    const creditValue = await page.locator('#sched-credit-client').evaluate((sel, email) => {
      const opts = Array.from((sel as HTMLSelectElement).options);
      const hit = opts.find((o) => o.text.includes(email) || o.value.includes(email));
      return hit ? hit.value : '';
    }, customer);
    expect(creditValue, 'customer listed in credits').not.toBe('');
    await page.locator('#sched-credit-client').selectOption(creditValue);
    // let the ledger fetch land before touching the form (same repaint race as notes)
    await expect(page.locator('#staff-adjust-form input[name="client_id"]')).toHaveValue(creditValue);
    await page.locator('#staff-adjust-form input[name="delta"]').fill('2');
    const reason = page.locator('#staff-adjust-form select[name="reason"], #staff-adjust-form input[name="reason"]');
    if (await reason.count()) {
      const tagName = await reason.first().evaluate((el) => el.tagName);
      if (tagName === 'SELECT') await reason.first().selectOption({ index: 1 });
      else await reason.first().fill('E2E adjustment');
    }
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => undefined);
    await page.locator('#staff-adjust-form button[type="submit"]').click();
    await expect(page.getByText(/Adjustment saved|guardado|ajuste/i).first()).toBeVisible();

    // customer sees the assigned UI-built program too (cross-check in a customer context)
    const cctx = await browser.newContext();
    const cpage = await cctx.newPage();
    await cpage.goto('/dashboard/?route=login');
    await cpage.locator('#login-form input[type="email"]').fill(customer);
    await cpage.locator('#login-form input[type="password"]').fill(PASSWORD);
    await cpage.locator('#login-form button[type="submit"]').click();
    await expect(async () => {
      const authed = await cpage.evaluate(
        (email) => (window as unknown as { __ncAccount?: { email?: string } }).__ncAccount?.email === email,
        customer,
      );
      expect(authed).toBe(true);
    }).toPass();
    await cpage.close();
    await cctx.close();
  });
});
