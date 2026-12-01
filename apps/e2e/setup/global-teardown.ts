// Playwright global teardown: cleans the run scope, verifies zero leftovers
// plus the out-of-scope survivor, and proves repeat cleanup is safe.
import { FullConfig } from '@playwright/test';
import { Client } from 'pg';
import { RUN_ID, cleanScope, scopeRowCount, assertTestDatabase } from '../helpers/db';
import { join } from 'node:path';

// Deliberately OUTSIDE the run cleanup pattern: proves cleanup never
// over-deletes (a buggy `e2e.%` wipe would destroy this row and fail the run).
const KEEPALIVE = `e2e.keepalive.${RUN_ID}@example.test`;

export default async function globalTeardown(_config: FullConfig): Promise<void> {
  const url = process.env.E2E_DB_URL;
  if (!url) throw new Error('E2E_DB_URL is required');
  const c = new Client({ connectionString: url });
  await c.connect();
  try {
    await assertTestDatabase(c);
    await c.query(
      "INSERT INTO users(email,password_hash,email_verified_at,locale) VALUES ($1,'!',now(),'en') ON CONFLICT DO NOTHING",
      [KEEPALIVE],
    );
  } finally {
    await c.end();
  }
  const counts = await cleanScope(RUN_ID);
  const deleted = Object.values(counts).reduce((a, b) => a + b, 0);
  console.log(`e2e cleanup deleted ${deleted} rows across ${Object.keys(counts).length} tables`);
  // seeded E2E packages (tracked by id; shared catalog untouched)
  try {
    const { readFileSync, existsSync } = await import('node:fs');
    const sp = join(__dirname, '..', 'state', 'seeds.json');
    if (existsSync(sp)) {
      const seeds = JSON.parse(readFileSync(sp, 'utf8')) as {
        packageDigitalId?: string; packageTopupId?: string;
        packageDigitalPkg?: string; packageTopupPkg?: string;
      };
      const cc = new Client({ connectionString: url });
      await cc.connect();
      try {
        await cc.query('BEGIN');
        for (const vid of [seeds.packageDigitalId, seeds.packageTopupId]) {
          if (vid) await cc.query('DELETE FROM package_versions WHERE id=$1', [vid]);
        }
        for (const pid of [seeds.packageDigitalPkg, seeds.packageTopupPkg]) {
          if (pid) await cc.query('DELETE FROM service_packages WHERE id=$1 AND NOT EXISTS (SELECT 1 FROM package_versions WHERE package_id=$1)', [pid]);
        }
        await cc.query('COMMIT');
      } catch (e) {
        await cc.query('ROLLBACK');
        throw e;
      } finally {
        await cc.end();
      }
    }
  } catch (e) {
    if ((e as Error).message.startsWith('ENOENT')) { /* no seeds file: nothing to do */ }
    else throw e;
  }
  // repeat cleanup must be safe (idempotent)
  await cleanScope(RUN_ID);
  const left = await scopeRowCount(RUN_ID);
  if (left !== 0) throw new Error(`cleanup verification failed: ${left} run rows remain`);
  // the out-of-scope survivor must be intact, then removed explicitly
  const c2 = new Client({ connectionString: url });
  await c2.connect();
  try {
    const r = await c2.query('SELECT email FROM users WHERE email=$1', [KEEPALIVE]);
    if (r.rowCount !== 1) throw new Error('cleanup over-deleted outside its scope');
    await c2.query('DELETE FROM users WHERE email=$1', [KEEPALIVE]);
    const gone = await c2.query<{ n: string }>(
      "SELECT COUNT(*)::text AS n FROM users WHERE email LIKE 'e2e.%@example.test'",
      [],
    );
    if (gone.rows[0].n !== '0') throw new Error('fictional e2e rows remain after cleanup');
  } finally {
    await c2.end();
  }
  try {
    const { rmSync } = await import('node:fs');
    rmSync(join(__dirname, '..', 'state', 'customer.json'), { force: true });
    rmSync(join(__dirname, '..', 'state', 'staff.json'), { force: true });
  } catch { /* best effort */ }
  console.log('e2e teardown ok: scope clean, survivor intact, rerun safe');
}
