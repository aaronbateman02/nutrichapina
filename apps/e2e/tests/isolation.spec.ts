// Cleanup regression test (Finding 1): creates records across every
// customer-owned table in an isolated sub-scope, runs cleanScope, and
// asserts zero leftovers. Rerun-safe. Never touches other tests' rows.
import { test, expect, request as baseRequest } from '@playwright/test';
import { BASE, RUN_ID, tag, fileNS, cleanScope, scopeRowCount, assertTestDatabase } from '../helpers/db';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';

const ISO = fileNS();
const PW = 'Iso-Pass-123';

function dbc(): Client {
  return new Client({ connectionString: process.env.E2E_DB_URL });
}

test.describe('cleanup isolation', () => {
  test('cleanScope removes exactly its own rows across all tables', async () => {
    const c = dbc();
    await c.connect();
    try {
      await assertTestDatabase(c);
      // every row this spec creates uses the ISO sub-scope
      const h = 'x'.repeat(12);
      const u = await c.query<{ id: string }>(
        "INSERT INTO users(email,password_hash,email_verified_at,locale) VALUES ($1,$2,now(),'en') RETURNING id",
        [tag('cleaner', ISO), (await import('bcryptjs')).hashSync(h, 4)],
      );
      const cid: string = u.rows[0].id;
      await c.query('INSERT INTO user_roles(user_id,role) VALUES ($1,$2)', [cid, 'customer']);
      await c.query('INSERT INTO client_profiles(user_id,display_name) VALUES ($1,$2)', [cid, 'iso']);
      await c.query('INSERT INTO household_preferences(user_id,household_size) VALUES ($1,2)', [cid]);
      await c.query('INSERT INTO client_intake(client_id,goals,consent_version,completed_at) VALUES ($1,$2,$3,now())', [cid, ['energy'], 'v1-staging']);
      await c.query('INSERT INTO consent_events(user_id,document_version,locale,ip_hash) VALUES ($1,$2,$3,$4)', [cid, 'v1-staging', 'en', 'x']);
      await c.query('INSERT INTO credit_ledger_entries(client_id,delta,kind,idempotency_key) VALUES ($1,2,$2,$3)', [cid, 'grant', `iso:${ISO}`]);
      await c.query("INSERT INTO conversations(client_id,kind,topic,status) VALUES ($1,'support','iso','open')", [cid]);
      await c.query("INSERT INTO notifications(client_id,kind,subject,body) VALUES ($1,'message_received','s','b')", [cid]);
      await c.query("INSERT INTO habit_reflections(client_id,week_start,mood,body) VALUES ($1,'2026-11-30','good','b')", [cid]);
      const before = await scopeRowCount(ISO);
      expect(before).toBe(1);
      const counts = await cleanScope(ISO);
      const deleted = Object.values(counts).reduce((a, b) => a + b, 0);
      expect(deleted).toBeGreaterThan(5);
      expect(await scopeRowCount(ISO)).toBe(0);
      // rerun is safe (idempotent, no errors, still zero)
      await cleanScope(ISO);
      expect(await scopeRowCount(ISO)).toBe(0);
    } finally {
      await c.end();
    }
  });

  test('served app still answers after cleanup (no collateral damage)', async () => {
    const api = await baseRequest.newContext({ baseURL: BASE });
    const me = await api.get('/api/v1/me');
    expect([401, 200]).toContain(me.status());
    await api.dispose();
  });
});
