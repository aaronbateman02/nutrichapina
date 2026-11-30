// Shared E2E helpers. All walkthrough accounts use fictional e2e.play.*
// addresses and are removed by cleanup.sql (or helpers/clean.ts).
import { Client } from 'pg';

export const BASE = process.env.STAGING_BASE_URL ?? 'http://localhost:8080';

export function tag(suffix: string): string {
  return `e2e.play.${Date.now().toString(36)}.${suffix}@example.test`;
}

function db(): Client {
  const url = process.env.E2E_DB_URL;
  if (!url) throw new Error('E2E_DB_URL is required (staging test database connection)');
  return new Client({ connectionString: url });
}

/** Mark a freshly registered address verified (staging has no SMTP). */
export async function verifyEmail(email: string): Promise<void> {
  const c = db();
  await c.connect();
  try {
    await c.query('UPDATE users SET email_verified_at=now() WHERE email=$1', [email]);
  } finally {
    await c.end();
  }
}

/** Delete every e2e.play.* row in dependency order. Safe to run repeatedly. */
export async function cleanAll(): Promise<void> {
  const c = db();
  await c.connect();
  try {
    const like = 'e2e.play.%';
    const users = '(SELECT id FROM users WHERE email LIKE $1)';
    await c.query('BEGIN');
    await c.query(`DELETE FROM messages WHERE conversation_id IN (SELECT id FROM conversations WHERE client_id IN ${users})`, [like]);
    await c.query(`DELETE FROM conversations WHERE client_id IN ${users}`, [like]);
    await c.query(`DELETE FROM consultation_note_revisions WHERE appointment_id IN (SELECT id FROM appointments WHERE client_id IN ${users})`, [like]);
    await c.query(`DELETE FROM consultation_notes WHERE appointment_id IN (SELECT id FROM appointments WHERE client_id IN ${users})`, [like]);
    await c.query(`DELETE FROM notifications WHERE client_id IN ${users}`, [like]);
    await c.query(`DELETE FROM appointments WHERE client_id IN ${users}`, [like]);
    await c.query(`DELETE FROM credit_holds WHERE client_id IN ${users}`, [like]);
    await c.query(`DELETE FROM credit_ledger_entries WHERE client_id IN ${users}`, [like]);
    await c.query(`DELETE FROM credit_grants WHERE client_id IN ${users}`, [like]);
    await c.query(`DELETE FROM entitlements WHERE client_id IN ${users}`, [like]);
    await c.query(`DELETE FROM intro_entitlements WHERE client_id IN ${users}`, [like]);
    await c.query(`DELETE FROM meal_completions WHERE client_id IN ${users}`, [like]);
    await c.query(`DELETE FROM meal_checkins WHERE client_id IN ${users}`, [like]);
    await c.query(`DELETE FROM habit_reflections WHERE client_id IN ${users}`, [like]);
    await c.query(`DELETE FROM client_pantry WHERE user_id IN ${users}`, [like]);
    await c.query(`DELETE FROM client_intake WHERE user_id IN ${users}`, [like]);
    await c.query(`DELETE FROM household_preferences WHERE user_id IN ${users}`, [like]);
    await c.query(`DELETE FROM client_plan_meals WHERE plan_id IN (SELECT id FROM client_plans WHERE client_id IN ${users})`, [like]);
    await c.query(`DELETE FROM client_plans WHERE client_id IN ${users}`, [like]);
    await c.query(`DELETE FROM payment_events WHERE order_id IN (SELECT id FROM orders WHERE client_id IN ${users})`, [like]);
    await c.query(`DELETE FROM invoices WHERE client_id IN ${users}`, [like]);
    await c.query(`DELETE FROM orders WHERE client_id IN ${users}`, [like]);
    await c.query(`DELETE FROM audit_events WHERE actor_id IN ${users}`, [like]);
    await c.query(`UPDATE client_profiles SET primary_professional_id=NULL WHERE primary_professional_id IN ${users}`, [like]);
    await c.query(`UPDATE client_profiles SET primary_professional_id=NULL WHERE user_id IN ${users}`, [like]);
    await c.query(`DELETE FROM client_profiles WHERE user_id IN ${users}`, [like]);
    await c.query(`DELETE FROM user_roles WHERE user_id IN ${users}`, [like]);
    await c.query(`DELETE FROM availability_rules WHERE provider_id IN (SELECT id FROM providers WHERE user_id IN ${users})`, [like]);
    await c.query(`DELETE FROM availability_exceptions WHERE provider_id IN (SELECT id FROM providers WHERE user_id IN ${users})`, [like]);
    await c.query(`DELETE FROM providers WHERE user_id IN ${users}`, [like]);
    // program_day_slots + program_versions cascade from program_templates
    await c.query(`DELETE FROM program_templates WHERE name LIKE 'E2E %'`, []);
    await c.query(`DELETE FROM users WHERE email LIKE $1`, [like]);
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    await c.end();
  }
}

/** Register + verify via the API so UI tests start at login. */
export async function apiRegister(email: string, password: string, locale = 'en'): Promise<void> {
  const r = await fetch(`${BASE}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, locale }),
  });
  if (!r.ok) throw new Error(`register failed for ${email}: ${r.status}`);
  await verifyEmail(email);
}
