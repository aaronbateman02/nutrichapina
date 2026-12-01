// E2E database helpers (Finding 1 + Finding 4).
// - Run-scoped identifiers: every row belongs to E2E_RUN_ID; cleanup only
//   touches that scope, never other staging users.
// - Identity guard: refuses to run unless connected to the expected isolated
//   test database (never production, never the operational staging DB).
// - Column audit: every table/column below was verified against
//   apps/api/migrations 001-017 (see CLEANUP_AUDIT in README).
import { Client } from 'pg';

export const BASE = process.env.STAGING_BASE_URL ?? 'http://localhost:8080';
export const RUN_ID = process.env.E2E_RUN_ID ?? `run${Date.now().toString(36)}`;
const EXPECTED_DB = process.env.E2E_DB_NAME ?? 'nutrichapina_test';
const BLOCKED_DBS = new Set(['nutrichapina', 'postgres', 'template0', 'template1']);

export function tag(suffix: string, ns: string = RUN_ID): string {
  return `e2e.${ns}.${suffix}@example.test`;
}

function db(): Client {
  const url = process.env.E2E_DB_URL;
  if (!url) throw new Error('E2E_DB_URL is required (isolated test database connection)');
  return new Client({ connectionString: url });
}

/** Fail closed unless connected to the expected isolated test database. */
export async function assertTestDatabase(c?: Client): Promise<Client> {
  const client = c ?? db();
  const own = !c;
  if (own) await client.connect();
  try {
    const r = await client.query<{ db: string }>('SELECT current_database() AS db');
    const name = r.rows[0].db;
    if (name !== EXPECTED_DB || BLOCKED_DBS.has(name)) {
      throw new Error(`refusing to run: connected to database '${name}', expected isolated '${EXPECTED_DB}'`);
    }
    return client;
  } finally {
    if (own) await client.end();
  }
}

/** Refuse to target production or the shared staging app. */
export function assertAppTarget(): void {
  if (process.env.E2E_ALLOW_BASE === '1') return;
  try {
    const u = new URL(BASE);
    const host = u.hostname;
    if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.localhost')) return;
  } catch { /* fall through to throw */ }
  throw new Error(`refusing to run browser tests against '${BASE}': set STAGING_BASE_URL to the isolated e2e stack or E2E_ALLOW_BASE=1`);
}

/** Mark a freshly registered address verified (staging has no SMTP). */
export async function verifyEmail(email: string): Promise<void> {
  const c = db();
  await c.connect();
  try {
    await assertTestDatabase(c);
    await c.query('UPDATE users SET email_verified_at=now() WHERE email=$1', [email]);
  } finally {
    await c.end();
  }
}

/**
 * Delete every row in this run's scope, in dependency order.
 * Idempotent: safe to run repeatedly and after failures.
 * Returns per-table deletion counts for evidence.
 */
export async function cleanScope(scope = RUN_ID): Promise<Record<string, number>> {
  const c = db();
  await c.connect();
  const counts: Record<string, number> = {};
  try {
    await assertTestDatabase(c);
    const like = `e2e.${scope}.%@example.test`;
    const users = '(SELECT id FROM users WHERE email LIKE $1)';
    const runProgram = `E2E ${scope} %`;
    const del = async (name: string, sql: string, params: unknown[] = [like]): Promise<void> => {
      const r = await c.query(sql, params);
      counts[name] = Number(r.rowCount ?? 0);
    };
    await c.query('BEGIN');
    await del('messages', `DELETE FROM messages WHERE conversation_id IN (SELECT id FROM conversations WHERE client_id IN ${users})`);
    // replies authored by run users anywhere (defense in depth)
    await del('messages_by_sender', `DELETE FROM messages WHERE sender_id IN ${users}`);
    await del('conversations', `DELETE FROM conversations WHERE client_id IN ${users}`);
    await del('note_revisions', `DELETE FROM consultation_note_revisions WHERE appointment_id IN (SELECT id FROM appointments WHERE client_id IN ${users})`);
    await del('note_revisions_by_author', `DELETE FROM consultation_note_revisions WHERE author_id IN ${users}`);
    await del('consultation_notes', `DELETE FROM consultation_notes WHERE appointment_id IN (SELECT id FROM appointments WHERE client_id IN ${users})`);
    await del('consultation_notes_by_author', `DELETE FROM consultation_notes WHERE author_id IN ${users}`);
    await del('notifications', `DELETE FROM notifications WHERE client_id IN ${users}`);
    await del('appointments', `DELETE FROM appointments WHERE client_id IN ${users}`);
    await del('credit_holds', `DELETE FROM credit_holds WHERE client_id IN ${users}`);
    await del('credit_ledger_entries', `DELETE FROM credit_ledger_entries WHERE client_id IN ${users}`);
    await del('credit_grants', `DELETE FROM credit_grants WHERE client_id IN ${users}`);
    await del('entitlements', `DELETE FROM entitlements WHERE client_id IN ${users}`);
    await del('intro_entitlements', `DELETE FROM intro_entitlements WHERE client_id IN ${users}`);
    await del('meal_completions', `DELETE FROM meal_completions WHERE client_id IN ${users}`);
    await del('meal_checkins', `DELETE FROM meal_checkins WHERE client_id IN ${users}`);
    await del('habit_reflections', `DELETE FROM habit_reflections WHERE client_id IN ${users}`);
    // Finding 1: these tables key on client_id, not user_id
    await del('client_pantry', `DELETE FROM client_pantry WHERE client_id IN ${users}`);
    await del('client_intake', `DELETE FROM client_intake WHERE client_id IN ${users}`);
    await del('household_preferences', `DELETE FROM household_preferences WHERE user_id IN ${users}`);
    await del('client_plan_meals', `DELETE FROM client_plan_meals WHERE plan_id IN (SELECT id FROM client_plans WHERE client_id IN ${users})`);
    await del('client_plans', `DELETE FROM client_plans WHERE client_id IN ${users}`);
    await del('payment_events', `DELETE FROM payment_events WHERE order_id IN (SELECT id FROM orders WHERE client_id IN ${users})`);
    await del('invoices', `DELETE FROM invoices WHERE client_id IN ${users}`);
    await del('orders', `DELETE FROM orders WHERE client_id IN ${users}`);
    await del('audit_events', `DELETE FROM audit_events WHERE actor_id IN ${users}`);
    await del('consent_events', `DELETE FROM consent_events WHERE user_id IN ${users}`);
    await del('email_tokens', `DELETE FROM email_verification_tokens WHERE user_id IN ${users}`);
    await del('reset_tokens', `DELETE FROM password_reset_tokens WHERE user_id IN ${users}`);
    await del('refresh_tokens', `DELETE FROM refresh_tokens WHERE user_id IN ${users}`);
    await c.query(`UPDATE client_profiles SET primary_professional_id=NULL WHERE primary_professional_id IN ${users}`, [like]);
    await c.query(`UPDATE client_profiles SET primary_professional_id=NULL WHERE user_id IN ${users}`, [like]);
    await del('client_profiles', `DELETE FROM client_profiles WHERE user_id IN ${users}`);
    await del('user_roles', `DELETE FROM user_roles WHERE user_id IN ${users}`);
    await del('availability_rules', `DELETE FROM availability_rules WHERE provider_id IN (SELECT id FROM providers WHERE user_id IN ${users})`);
    await del('availability_exceptions', `DELETE FROM availability_exceptions WHERE provider_id IN (SELECT id FROM providers WHERE user_id IN ${users})`);
    await del('providers', `DELETE FROM providers WHERE user_id IN ${users}`);
    // recipes authored by run users (contents/images/items cascade from revisions)
    await del('plan_approval_events', `DELETE FROM plan_approval_events WHERE actor_id IN ${users}`);
    await del('recipe_revisions', `DELETE FROM recipe_revisions WHERE created_by IN ${users}`);
    await del('recipes', `DELETE FROM recipes WHERE created_by IN ${users}`);
    // run-scoped ingredients (translations/conversions cascade)
    await c.query(`DELETE FROM ingredients WHERE canonical_name LIKE 'E2E ${scope} %'`);
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    await c.end();
  }
  // run-scoped programs + recipe chains (separate connection, same guard)
  await cleanRunCatalog(scope);
  return counts;
}

async function cleanRunCatalog(scope: string): Promise<void> {
  const c = db();
  await c.connect();
  try {
    await assertTestDatabase(c);
    const like = `e2e.${scope}.%@example.test`;
    const users = '(SELECT id FROM users WHERE email LIKE $1)';
    await c.query('BEGIN');
    // E2E-authored recipes (contents/images/items cascade from revisions)
    await c.query(`DELETE FROM recipe_revisions WHERE recipe_id IN (SELECT id FROM recipes WHERE created_by IN ${users})`, [like]);
    await c.query(`DELETE FROM recipes WHERE created_by IN ${users}`, [like]);
    await c.query(`DELETE FROM ingredients WHERE canonical_name LIKE 'E2E ${scope} %'`);
    await c.query(`DELETE FROM plan_approval_events WHERE actor_id IN ${users}`, [like]);
    // E2E-named program templates cascade to versions + day slots
    await c.query(`DELETE FROM program_templates WHERE name LIKE 'E2E ${scope} %'`);
    await c.query(`DELETE FROM users WHERE email LIKE $1`, [like]);
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    await c.end();
  }
}

/** Register + verify via the app so UI tests start at login. */
export async function apiRegister(email: string, password: string, locale = 'en'): Promise<void> {
  assertAppTarget();
  const r = await fetch(`${BASE}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, locale }),
  });
  if (!r.ok) throw new Error(`register failed for ${email}: ${r.status}`);
  await verifyEmail(email);
}

/** Count leftover rows in this run's scope (evidence for teardown). */
export async function scopeRowCount(scope = RUN_ID): Promise<number> {
  const c = db();
  await c.connect();
  try {
    await assertTestDatabase(c);
    const like = `e2e.${scope}.%@example.test`;
    const r = await c.query<{ n: string }>('SELECT COUNT(*)::text AS n FROM users WHERE email LIKE $1', [like]);
    return Number(r.rows[0].n);
  } finally {
    await c.end();
  }
}
