// Playwright global setup: verifies the isolated test environment, seeds
// run-scoped fixtures (staff, catalog), and captures authenticated storage
// states. Fails closed if anything points at prod or the shared staging DB.
import { chromium, FullConfig } from '@playwright/test';
import { Client } from 'pg';
import { hashSync } from 'bcryptjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, RUN_ID, tag, assertTestDatabase, assertAppTarget } from '../helpers/db';
import { seedCatalog, Seeds } from './seed';

const EXPECTED_DB = process.env.E2E_DB_NAME ?? 'nutrichapina_test';
const STATE_DIR = join(__dirname, '..', 'state');
const PASSWORD = `E2E-${RUN_ID}-pw!9`;

function db(): Client {
  const url = process.env.E2E_DB_URL;
  if (!url) throw new Error('E2E_DB_URL is required');
  return new Client({ connectionString: url });
}

async function main(): Promise<void> {
  mkdirSync(STATE_DIR, { recursive: true });
  assertAppTarget();
  // 1. Database identity: must be the isolated test database.
  const probe = db();
  await probe.connect();
  try {
    await assertTestDatabase(probe);
  } finally {
    await probe.end();
  }

  // 2. App/DB match: a probe user registered through the APP must be visible
  // through the direct DB connection (proves the same isolated database).
  const probeEmail = tag('probe');
  const reg = await fetch(`${BASE}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: probeEmail, password: PASSWORD, locale: 'en' }),
  });
  if (!reg.ok) throw new Error(`app probe register failed (${reg.status}); is BASE=${BASE} the e2e stack?`);
  const check = db();
  await check.connect();
  try {
    const r = await check.query('SELECT id FROM users WHERE email=$1', [probeEmail]);
    if (r.rowCount !== 1) throw new Error('app/DB mismatch: probe user registered via app is not visible to E2E_DB_URL');
    await check.query('DELETE FROM audit_events WHERE actor_id IN (SELECT id FROM users WHERE email=$1)', [probeEmail]);
    await check.query('DELETE FROM users WHERE email=$1', [probeEmail]);
  } finally {
    await check.end();
  }

  // 3. Seed staff (credentials live only in gitignored state/ for this run).
  const seed = db();
  await seed.connect();
  let adminEmail = '';
  let dietEmail = '';
  try {
    adminEmail = tag('admin');
    dietEmail = tag('dietitian');
    const h = hashSync(PASSWORD, 12);
    for (const [email, role] of [[adminEmail, 'administrator'], [dietEmail, 'dietitian']] as const) {
      const u = await seed.query<{ id: string }>(
        'INSERT INTO users(email,password_hash,email_verified_at,locale) VALUES ($1,$2,now(),$3) RETURNING id',
        [email, h, 'en'],
      );
      const id: string = u.rows[0].id;
      await seed.query('INSERT INTO user_roles(user_id,role) VALUES ($1,$2)', [id, role]);
      await seed.query('INSERT INTO client_profiles(user_id,display_name) VALUES ($1,$2)', [id, email]);
      await seed.query('INSERT INTO household_preferences(user_id) VALUES ($1)', [id]);
    }
    writeFileSync(join(STATE_DIR, 'creds.json'), JSON.stringify({ adminEmail, dietEmail, password: PASSWORD }));
  } finally {
    await seed.end();
  }

  // 4. Catalog fixtures (ingredient, published recipe + 28-day program,
  // E2E packages, provider + weekday availability).
  const seeds: Seeds = await seedCatalog(
    BASE,
    process.env.E2E_DB_URL as string,
    { email: adminEmail, password: PASSWORD },
    { email: dietEmail, password: PASSWORD },
  );
  writeFileSync(join(STATE_DIR, 'seeds.json'), JSON.stringify(seeds));

  // 5. Storage states via real browser login (per-test contexts reuse them).
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  try {
    const customerEmail = tag('customer');
    await fetch(`${BASE}/api/v1/auth/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: customerEmail, password: PASSWORD, locale: 'en' }),
    });
    const v = db(); await v.connect();
    try { await v.query('UPDATE users SET email_verified_at=now() WHERE email=$1', [customerEmail]); }
    finally { await v.end(); }
    const ctx = await browser.newContext({ baseURL: BASE });
    const page = await ctx.newPage();
    await page.goto('/dashboard/?route=login');
    await page.locator('#login-form input[type="email"]').fill(customerEmail);
    await page.locator('#login-form input[type="password"]').fill(PASSWORD);
    await page.locator('#login-form button[type="submit"]').click();
    await page.waitForFunction(
      (email) => (window as unknown as { __ncAccount?: { email?: string } }).__ncAccount?.email === email,
      customerEmail,
      { timeout: 15000 },
    );
    await ctx.storageState({ path: join(STATE_DIR, 'customer.json') });
    await ctx.close();
    const sctx = await browser.newContext({ baseURL: BASE });
    const spage = await sctx.newPage();
    await spage.goto('/manage/');
    const loginBtn = spage.locator('[data-action="staff-login"]');
    if (await loginBtn.count()) await loginBtn.first().click();
    await spage.locator('#staff-login-form input[type="email"]').fill(dietEmail);
    await spage.locator('#staff-login-form input[type="password"]').fill(PASSWORD);
    await spage.locator('#staff-login-form button[type="submit"]').click();
    await spage.getByText('LIVE - STAFF SESSION').first().waitFor({ timeout: 15000 });
    await sctx.storageState({ path: join(STATE_DIR, 'staff.json') });
    await sctx.close();
    writeFileSync(join(STATE_DIR, 'customer-email.txt'), customerEmail);
  } finally {
    await browser.close();
  }
  console.log(`e2e setup ok: run=${RUN_ID} db=${EXPECTED_DB} base=${BASE}`);
}

export default async function globalSetup(_config: FullConfig): Promise<void> {
  await main();
}
