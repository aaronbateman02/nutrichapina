import { Router } from 'express';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { query } from '../db.js';
import { msg } from '../i18n.js';
import { requireRole, audit } from '../auth.js';

// M5 consultations: availability, atomic booking, lifecycle, credits, notifies.
// Staging only. No real calendar, no SMS, no SMTP — notification rows are the
// outbox. External calendars plug in later behind availability computation.

const fail = (req: { locale: 'en' | 'es' }, code: string, status: number, res: { status: (n: number) => { json: (b: unknown) => void } }) =>
  res.status(status).json({ data: null, error: { code, message: msg(code, req.locale) }, request_id: (req as unknown as { id: string }).id });

// ---------- time-zone-safe slot math (Intl-based, DST-aware) ----------
function tzOffsetMs(tz: string, utcMs: number): number {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const parts = Object.fromEntries(dtf.formatToParts(new Date(utcMs)).map((p) => [p.type, p.value]));
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, (+parts.hour % 24), +parts.minute, +parts.second);
  return asUtc - utcMs;
}

export function zonedToUtc(y: number, mo: number, d: number, h: number, mi: number, tz: string): Date {
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  return new Date(guess - tzOffsetMs(tz, guess - tzOffsetMs(tz, guess)));
}

function weekdayInTz(date: Date, tz: string): number {
  const wd = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short' }).format(date);
  return { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[wd] ?? 0;
}

function ymdInTz(date: Date, tz: string): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

export interface RuleRow { weekday: number; start_min: number; end_min: number; slot_minutes: number; buffer_min: number; valid_from: string | Date; valid_to: string | Date | null }
export interface ExcRow { day: string | Date; kind: string; start_min: number | null; end_min: number | null }
export interface Busy { start_utc: string; end_utc: string }

// pg returns DATE columns as strings or Date objects depending on driver
// settings; normalize to YYYY-MM-DD before any string comparison.
function normDay(d: string | Date): string {
  if (typeof d === 'string') {
    const m = d.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    return normDay(new Date(d));
  }
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const NOTICE_HOURS = 12;
export const HORIZON_DAYS = 60;

export function expandSlots(
  rules: RuleRow[], exceptions: ExcRow[], busy: Busy[], tz: string,
  fromDay: Date, toDay: Date, durationMin: number, nowMs = Date.now(),
): { start: Date; end: Date }[] {
  const out: { start: Date; end: Date }[] = [];
  const blockedDays = new Set(exceptions.filter((e) => e.kind === 'blocked').map((e) => normDay(e.day)));
  const openWins = new Map<string, { start_min: number; end_min: number }[]>();
  for (const e of exceptions) {
    if (e.kind !== 'open' || e.start_min == null || e.end_min == null) continue;
    const key = normDay(e.day);
    const arr = openWins.get(key) ?? [];
    arr.push({ start_min: e.start_min, end_min: e.end_min });
    openWins.set(key, arr);
  }
  // Covered UTC range: start instants within [fromDay 00:00Z, toDay 24:00Z).
  const fromStart = new Date(Date.UTC(fromDay.getUTCFullYear(), fromDay.getUTCMonth(), fromDay.getUTCDate()));
  const toEnd = new Date(Date.UTC(toDay.getUTCFullYear(), toDay.getUTCMonth(), toDay.getUTCDate()) + 86400000);
  const pad = (n: number) => String(n).padStart(2, '0');
  const keyOf = (y: number, mo: number, d: number) => `${y}-${pad(mo)}-${pad(d)}`;
  // Enumerate calendar days in the PROVIDER timezone: UTC dates and tz dates
  // differ (e.g. Chicago Monday 09:00 is 14:00Z Monday, but UTC midnight Monday
  // is still Sunday evening in Chicago), so iterating UTC dates mislabels days.
  const firstTz = ymdInTz(fromStart, tz);
  const lastTz = ymdInTz(new Date(toEnd.getTime() - 1), tz);
  let [cy, cmo, cd] = firstTz.split('-').map(Number);
  const stepDay = () => {
    const dt = new Date(Date.UTC(cy, cmo - 1, cd) + 86400000);
    cy = dt.getUTCFullYear(); cmo = dt.getUTCMonth() + 1; cd = dt.getUTCDate();
  };
  while (keyOf(cy, cmo, cd) <= lastTz) {
    const dayStr = keyOf(cy, cmo, cd);
    if (!blockedDays.has(dayStr)) {
      const wd = weekdayInTz(zonedToUtc(cy, cmo, cd, 12, 0, tz), tz);
      const wins = (openWins.get(dayStr) ?? []).map((w) => ({ ...w, slot_minutes: 15, buffer_min: 0 }));
      for (const r of rules) {
        if (r.weekday !== wd) continue;
        const vFrom = normDay(r.valid_from);
        const vTo = r.valid_to ? normDay(r.valid_to) : null;
        if (dayStr < vFrom || (vTo && dayStr > vTo)) continue;
        wins.push(r);
      }
      for (const w of wins) {
        const step = Math.min(w.slot_minutes, 30);
        for (let m = w.start_min; m + durationMin + w.buffer_min <= w.end_min; m += step) {
          const s = zonedToUtc(cy, cmo, cd, Math.floor(m / 60), m % 60, tz);
          const e = new Date(s.getTime() + durationMin * 60000);
          if (s < fromStart || s >= toEnd) continue;
          if (s.getTime() < nowMs + NOTICE_HOURS * 3600000) continue;
          if (s.getTime() > nowMs + HORIZON_DAYS * 86400000) continue;
          const clash = busy.some((b) => s < new Date(b.end_utc) && new Date(b.start_utc) < new Date(e.getTime() + w.buffer_min * 60000));
          if (!clash) out.push({ start: s, end: e });
        }
      }
    }
    stepDay();
  }
  out.sort((a, b) => a.start.getTime() - b.start.getTime());
  return out;
}

// ---------- credits ----------
export async function creditBalance(clientId: string): Promise<{ granted: number; held: number; used: number; available: number }> {
  const g = await query<{ s: string }>("SELECT COALESCE(SUM(delta),0)::text AS s FROM credit_ledger_entries WHERE client_id=$1 AND kind IN ('grant','adjust')", [clientId]);
  const u = await query<{ s: string }>("SELECT COALESCE(SUM(-delta),0)::text AS s FROM credit_ledger_entries WHERE client_id=$1 AND kind='use'", [clientId]);
  const h = await query<{ s: string }>("SELECT COALESCE(SUM(credits),0)::text AS s FROM credit_holds WHERE client_id=$1 AND status='active'", [clientId]);
  const granted = Number(g.rows[0].s);
  const used = Number(u.rows[0].s);
  const held = Number(h.rows[0].s);
  return { granted, held, used, available: granted - used - held };
}

// ---------- notifications (staging outbox rows, EN/ES templates) ----------
const TPL: Record<string, { en: { s: string; b: string }; es: { s: string; b: string } }> = {
  booking_confirmed: {
    en: { s: 'Consultation confirmed', b: 'Your consultation is confirmed. You will receive no further messages unless it changes.' },
    es: { s: 'Consulta confirmada', b: 'Tu consulta está confirmada. No recibirás más mensajes salvo cambios.' },
  },
  booking_canceled: {
    en: { s: 'Consultation canceled', b: 'Your consultation was canceled and reserved credits were released.' },
    es: { s: 'Consulta cancelada', b: 'Tu consulta fue cancelada y los créditos reservados fueron liberados.' },
  },
  appointment_completed: {
    en: { s: 'Consultation completed', b: 'Your consultation is marked completed. Thank you for showing up for yourself.' },
    es: { s: 'Consulta completada', b: 'Tu consulta quedó registrada como completada. Gracias por tu constancia.' },
  },
  credits_low: {
    en: { s: 'Low consultation credits', b: 'You have 1 or fewer consultation credits left. You can request more time when needed.' },
    es: { s: 'Pocos créditos de consulta', b: 'Te queda 1 crédito o menos. Puedes solicitar más tiempo cuando lo necesites.' },
  },
  message_received: {
    en: { s: 'New message', b: 'You have a new message from your care team. Sign in to read it.' },
    es: { s: 'Mensaje nuevo', b: 'Tienes un mensaje nuevo de tu equipo. Entra para leerlo.' },
  },
  needs_consultation: {
    en: { s: 'A consultation would help', b: 'Your question needs personal attention. Please book a consultation to continue.' },
    es: { s: 'Conviene una consulta', b: 'Tu pregunta necesita atención personal. Agenda una consulta para continuar.' },
  },
  intro_available: {
    en: { s: 'Your free introduction is available', b: 'Your complimentary 15-minute introduction is ready to book. It never uses paid credits.' },
    es: { s: 'Tu presentación gratuita está disponible', b: 'Tu presentación gratuita de 15 minutos está lista para agendar. Nunca usa créditos pagados.' },
  },
};

export async function notify(clientId: string, kind: keyof typeof TPL, locale: 'en' | 'es', extra = ''): Promise<void> {
  const t = TPL[kind][locale] ?? TPL[kind].en;
  await query('INSERT INTO notifications(client_id,kind,locale,subject,body) VALUES ($1,$2,$3,$4,$5)',
    [clientId, kind, locale, t.s, extra ? `${t.b} ${extra}` : t.b]);
}

async function clientLocale(clientId: string): Promise<'en' | 'es'> {
  const r = await query<{ locale: string }>('SELECT locale FROM users WHERE id=$1', [clientId]);
  return r.rows[0]?.locale === 'es' ? 'es' : 'en';
}

// ---------- atomic booking core ----------
export interface BookInput {
  clientId: string; providerId: string; startUtc: Date; durationMin: number;
  kind: 'paid' | 'intro'; idempotencyKey?: string; actorId?: string;
}

const VALID_TRANSITIONS: Record<string, string[]> = {
  requested: ['confirmed', 'canceled'],
  confirmed: ['completed', 'canceled', 'no_show'],
  canceled: [],
  completed: [],
  no_show: [],
};

export async function bookAppointment(inp: BookInput): Promise<{ id: string; duplicate: boolean }> {
  if (!['paid', 'intro'].includes(inp.kind)) throw Object.assign(new Error('bad kind'), { code: 422 });
  if (![15, 20, 30, 60, 90].includes(inp.durationMin)) throw Object.assign(new Error('bad duration'), { code: 422 });
  if (inp.kind === 'intro' && inp.durationMin !== 15) throw Object.assign(new Error('intro is 15 minutes'), { code: 422 });
  const creditsNeeded = inp.kind === 'intro' ? 0 : Math.max(1, Math.ceil(inp.durationMin / 30));
  await query('BEGIN');
  try {
    await query('SELECT pg_advisory_xact_lock(hashtext($1))', [`client:${inp.clientId}`]);
    await query('SELECT pg_advisory_xact_lock(hashtext($1))', [`slot:${inp.providerId}:${inp.startUtc.toISOString()}`]);
    if (inp.idempotencyKey) {
      const dup = await query<{ id: string }>('SELECT id FROM appointments WHERE idempotency_key=$1', [inp.idempotencyKey]);
      if (dup.rowCount) { await query('COMMIT'); return { id: dup.rows[0].id, duplicate: true }; }
    }
    const prov = await query<{ timezone: string }>('SELECT timezone FROM providers WHERE id=$1', [inp.providerId]);
    if (!prov.rowCount) throw Object.assign(new Error('no provider'), { code: 404 });
    const endUtc = new Date(inp.startUtc.getTime() + inp.durationMin * 60000);
    // slot must be inside computed availability right now
    const rules = (await query<RuleRow>('SELECT weekday,start_min,end_min,slot_minutes,buffer_min,valid_from,valid_to FROM availability_rules WHERE provider_id=$1', [inp.providerId])).rows;
    const excs = (await query<ExcRow>('SELECT day,kind,start_min,end_min FROM availability_exceptions WHERE provider_id=$1', [inp.providerId])).rows;
    const busy = (await query<Busy>("SELECT start_utc,end_utc FROM appointments WHERE provider_id=$1 AND status IN ('requested','confirmed')", [inp.providerId])).rows;
    const day = new Date(Date.UTC(inp.startUtc.getUTCFullYear(), inp.startUtc.getUTCMonth(), inp.startUtc.getUTCDate()));
    const slots = expandSlots(rules, excs, busy, prov.rows[0].timezone, day, day, inp.durationMin);
    if (!slots.some((s) => s.start.getTime() === inp.startUtc.getTime())) throw Object.assign(new Error('slot unavailable'), { code: 409 });
    let holdId: string | null = null;
    if (inp.kind === 'intro') {
      const claim = await query(
        `UPDATE intro_entitlements SET redeemed_at=now() WHERE client_id=$1 AND redeemed_at IS NULL
         AND (eligibility_expires_at IS NULL OR eligibility_expires_at > now()) RETURNING id`, [inp.clientId]);
      if (!claim.rowCount) throw Object.assign(new Error('intro not eligible'), { code: 409 });
    } else {
      const bal = await creditBalance(inp.clientId);
      if (bal.available < creditsNeeded) throw Object.assign(new Error('insufficient credits'), { code: 409 });
      const hold = await query<{ id: string }>("INSERT INTO credit_holds(client_id,credits,status) VALUES ($1,$2,'active') RETURNING id", [inp.clientId, creditsNeeded]);
      holdId = hold.rows[0].id;
    }
    const appt = await query<{ id: string }>(
      `INSERT INTO appointments(client_id,provider_id,start_utc,end_utc,kind,status,hold_id,idempotency_key)
       VALUES ($1,$2,$3,$4,$5,'confirmed',$6,$7) RETURNING id`,
      [inp.clientId, inp.providerId, inp.startUtc.toISOString(), endUtc.toISOString(), inp.kind, holdId, inp.idempotencyKey ?? null]);
    await audit(inp.actorId ?? inp.clientId, 'appointment', appt.rows[0].id, `book ${inp.kind} ${inp.durationMin}min`);
    await query('COMMIT');
    await notify(inp.clientId, 'booking_confirmed', await clientLocale(inp.clientId));
    return { id: appt.rows[0].id, duplicate: false };
  } catch (e) {
    await query('ROLLBACK');
    throw e;
  }
}

export async function transitionAppointment(apptId: string, to: string, actorId: string, reason = ''): Promise<void> {
  const cur = await query<{ status: string; client_id: string; hold_id: string | null; kind: string }>(
    'SELECT status,client_id,hold_id,kind FROM appointments WHERE id=$1', [apptId]);
  if (!cur.rowCount) throw Object.assign(new Error('not found'), { code: 404 });
  const from = cur.rows[0].status;
  if (!(VALID_TRANSITIONS[from] ?? []).includes(to)) throw Object.assign(new Error('bad transition'), { code: 409 });
  await query('BEGIN');
  try {
    await query('SELECT pg_advisory_xact_lock(hashtext($1))', [`appt:${apptId}`]);
    if (to === 'completed') {
      const hold = cur.rows[0].hold_id
        ? await query<{ id: string; credits: number; status: string }>('SELECT id,credits,status FROM credit_holds WHERE id=$1', [cur.rows[0].hold_id])
        : null;
      if (hold?.rowCount && hold.rows[0].status === 'active') {
        await query("UPDATE credit_holds SET status='settled' WHERE id=$1", [hold.rows[0].id]);
        await query("INSERT INTO credit_ledger_entries(client_id,delta,kind,idempotency_key,actor_id) VALUES ($1,$2,'use',$3,$4) ON CONFLICT (idempotency_key) DO NOTHING",
          [cur.rows[0].client_id, -hold.rows[0].credits, `settle:${hold.rows[0].id}`, actorId]);
      }
      await query("UPDATE appointments SET status='completed',completed_at=now() WHERE id=$1", [apptId]);
      await audit(actorId, 'appointment', apptId, 'complete');
      await query('COMMIT');
      await notify(cur.rows[0].client_id, 'appointment_completed', await clientLocale(cur.rows[0].client_id));
      const bal = await creditBalance(cur.rows[0].client_id);
      if (bal.available <= 1) await notify(cur.rows[0].client_id, 'credits_low', await clientLocale(cur.rows[0].client_id));
      return;
    }
    if (to === 'canceled' || to === 'no_show') {
      // Staging-friendly policy (owner decision pending): release, never forfeit.
      if (cur.rows[0].hold_id) await query("UPDATE credit_holds SET status='released' WHERE id=$1 AND status='active'", [cur.rows[0].hold_id]);
      if (cur.rows[0].kind === 'intro') {
        await query('UPDATE intro_entitlements SET redeemed_at=NULL WHERE client_id=$1', [cur.rows[0].client_id]);
      }
      await query('UPDATE appointments SET status=$2,cancel_reason=$3 WHERE id=$1', [apptId, to, reason.slice(0, 500)]);
      await audit(actorId, 'appointment', apptId, `${to} ${reason}`.slice(0, 200));
      await query('COMMIT');
      if (to === 'canceled') await notify(cur.rows[0].client_id, 'booking_canceled', await clientLocale(cur.rows[0].client_id));
      return;
    }
    await query('UPDATE appointments SET status=$2 WHERE id=$1', [apptId, to]);
    await audit(actorId, 'appointment', apptId, to);
    await query('COMMIT');
  } catch (e) {
    await query('ROLLBACK');
    throw e;
  }
}

export async function rescheduleAppointment(apptId: string, newStartUtc: Date, actorId: string): Promise<void> {
  const cur = await query<{ client_id: string; provider_id: string; start_utc: string; end_utc: string; status: string }>(
    'SELECT client_id,provider_id,start_utc,end_utc,status FROM appointments WHERE id=$1', [apptId]);
  if (!cur.rowCount) throw Object.assign(new Error('not found'), { code: 404 });
  if (!['requested', 'confirmed'].includes(cur.rows[0].status)) throw Object.assign(new Error('bad state'), { code: 409 });
  if (newStartUtc.getTime() < Date.now() + NOTICE_HOURS * 3600000) throw Object.assign(new Error('too soon'), { code: 409 });
  const row = cur.rows[0];
  const durMin = Math.round((new Date(row.end_utc).getTime() - new Date(row.start_utc).getTime()) / 60000);
  const prov = await query<{ timezone: string }>('SELECT timezone FROM providers WHERE id=$1', [row.provider_id]);
  if (!prov.rowCount) throw Object.assign(new Error('no provider'), { code: 422 });
  const ns = newStartUtc;
  const day = new Date(Date.UTC(ns.getUTCFullYear(), ns.getUTCMonth(), ns.getUTCDate()));
  const rules = (await query<RuleRow>('SELECT weekday,start_min,end_min,slot_minutes,buffer_min,valid_from,valid_to FROM availability_rules WHERE provider_id=$1', [row.provider_id])).rows;
  const excs = (await query<ExcRow>('SELECT day,kind,start_min,end_min FROM availability_exceptions WHERE provider_id=$1', [row.provider_id])).rows;
  const busy = (await query<Busy>("SELECT start_utc,end_utc FROM appointments WHERE provider_id=$1 AND status IN ('requested','confirmed') AND id<>$2", [row.provider_id, apptId])).rows;
  const ok = expandSlots(rules, excs, busy, prov.rows[0].timezone, day, day, durMin)
    .some((s) => s.start.getTime() === ns.getTime());
  if (!ok) throw Object.assign(new Error('slot unavailable'), { code: 409 });
  const ne = new Date(ns.getTime() + durMin * 60000);
  await query('UPDATE appointments SET start_utc=$2,end_utc=$3,rescheduled_from=$4 WHERE id=$1',
    [apptId, ns.toISOString(), ne.toISOString(), apptId]);
  await audit(actorId, 'appointment', apptId, `reschedule ${row.start_utc}->${ns.toISOString()}`.slice(0, 200));
  await notify(row.client_id, 'booking_confirmed', await clientLocale(row.client_id));
}

function errTo(res: { status: (n: number) => { json: (b: unknown) => void } }, req: { locale: 'en' | 'es' }, e: unknown) {
  const code = (e as { code?: number }).code;
  const status = code === 404 ? 404 : code === 422 ? 422 : code === 409 ? 409 : 500;
  const errCode = status === 500 ? 'server_error' : status === 404 ? 'not_found' : status === 409 ? 'conflict' : 'invalid_input';
  res.status(status).json({ data: null, error: { code: errCode, message: msg(errCode, req.locale) }, request_id: (req as unknown as { id: string }).id });
}

// ---------- staff routes ----------
export const staffSched = Router();
staffSched.use(requireRole('administrator', 'dietitian'));

staffSched.post('/providers/me', async (req, res) => {
  const p = z.object({ display_name: z.string().max(120).default(''), timezone: z.string().max(64).default('America/Chicago') }).safeParse(req.body ?? {});
  if (!p.success) return fail(req, 'invalid_input', 422, res);
  try { await query('SELECT * FROM providers LIMIT 0', []); } catch { /* table assumed migrated */ }
  const cur = await query<{ id: string }>('SELECT id FROM providers WHERE user_id=$1', [req.user!.id]);
  if (cur.rowCount) {
    await query('UPDATE providers SET display_name=$1,timezone=$2 WHERE user_id=$3', [p.data.display_name, p.data.timezone, req.user!.id]);
    res.json({ data: { id: cur.rows[0].id }, error: null, request_id: req.id });
    return;
  }
  const r = await query<{ id: string }>('INSERT INTO providers(user_id,display_name,timezone) VALUES ($1,$2,$3) RETURNING id', [req.user!.id, p.data.display_name, p.data.timezone]);
  await audit(req.user!.id, 'provider', r.rows[0].id, 'ensure');
  res.status(201).json({ data: { id: r.rows[0].id }, error: null, request_id: req.id });
});

const ruleBody = z.object({
  provider_id: z.string().uuid(),
  weekday: z.number().int().min(0).max(6),
  start_min: z.number().int().min(0).max(1439),
  end_min: z.number().int().min(1).max(1440),
  slot_minutes: z.enum(['15', '20', '30', '60', '90']).default('30'),
  buffer_min: z.number().int().min(0).max(60).default(0),
  valid_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default('2026-01-01'),
  valid_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
}).refine((v) => v.end_min > v.start_min, { message: 'bad window' });

async function ownProvider(reqUserId: string, roles: string[], providerId: string): Promise<boolean> {
  if (roles.includes('administrator')) return true;
  const r = await query('SELECT id FROM providers WHERE id=$1 AND user_id=$2', [providerId, reqUserId]);
  return !!r.rowCount;
}

staffSched.get('/availability', async (req, res) => {
  const p = z.object({ provider_id: z.string().uuid() }).safeParse(req.query);
  if (!p.success) return fail(req, 'invalid_input', 422, res);
  if (!(await ownProvider(req.user!.id, req.user!.roles, p.data.provider_id))) return fail(req, 'forbidden', 403, res);
  const rules = await query('SELECT * FROM availability_rules WHERE provider_id=$1 ORDER BY weekday,start_min', [p.data.provider_id]);
  const excs = await query('SELECT * FROM availability_exceptions WHERE provider_id=$1 ORDER BY day DESC LIMIT 100', [p.data.provider_id]);
  res.json({ data: { rules: rules.rows, exceptions: excs.rows }, error: null, request_id: req.id });
});

staffSched.post('/availability/rules', async (req, res) => {
  const p = ruleBody.safeParse(req.body);
  if (!p.success) return fail(req, 'invalid_input', 422, res);
  if (!(await ownProvider(req.user!.id, req.user!.roles, p.data.provider_id))) return fail(req, 'forbidden', 403, res);
  const r = await query<{ id: string }>(
    `INSERT INTO availability_rules(provider_id,weekday,start_min,end_min,slot_minutes,buffer_min,valid_from,valid_to)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [p.data.provider_id, p.data.weekday, p.data.start_min, p.data.end_min, Number(p.data.slot_minutes), p.data.buffer_min, p.data.valid_from, p.data.valid_to ?? null]);
  await audit(req.user!.id, 'availability', r.rows[0].id, 'rule_create');
  res.status(201).json({ data: { id: r.rows[0].id }, error: null, request_id: req.id });
});

staffSched.delete('/availability/rules/:id', async (req, res) => {
  const cur = await query<{ provider_id: string }>('SELECT provider_id FROM availability_rules WHERE id=$1', [req.params.id]);
  if (!cur.rowCount) return fail(req, 'not_found', 404, res);
  if (!(await ownProvider(req.user!.id, req.user!.roles, cur.rows[0].provider_id))) return fail(req, 'forbidden', 403, res);
  await query('DELETE FROM availability_rules WHERE id=$1', [req.params.id]);
  await audit(req.user!.id, 'availability', req.params.id, 'rule_delete');
  res.json({ data: { ok: true }, error: null, request_id: req.id });
});

staffSched.post('/availability/exceptions', async (req, res) => {
  const p = z.object({
    provider_id: z.string().uuid(),
    day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    kind: z.enum(['blocked', 'open']),
    start_min: z.number().int().min(0).max(1439).nullable().optional(),
    end_min: z.number().int().min(1).max(1440).nullable().optional(),
    note: z.string().max(200).default(''),
  }).safeParse(req.body);
  if (!p.success) return fail(req, 'invalid_input', 422, res);
  if (!(await ownProvider(req.user!.id, req.user!.roles, p.data.provider_id))) return fail(req, 'forbidden', 403, res);
  try {
    const r = await query<{ id: string }>(
      'INSERT INTO availability_exceptions(provider_id,day,kind,start_min,end_min,note) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
      [p.data.provider_id, p.data.day, p.data.kind, p.data.start_min ?? null, p.data.end_min ?? null, p.data.note]);
    await audit(req.user!.id, 'availability', r.rows[0].id, `exception_${p.data.kind}`);
    res.status(201).json({ data: { id: r.rows[0].id }, error: null, request_id: req.id });
  } catch {
    return fail(req, 'conflict', 409, res);
  }
});

staffSched.delete('/availability/exceptions/:id', async (req, res) => {
  const cur = await query<{ provider_id: string }>('SELECT provider_id FROM availability_exceptions WHERE id=$1', [req.params.id]);
  if (!cur.rowCount) return fail(req, 'not_found', 404, res);
  if (!(await ownProvider(req.user!.id, req.user!.roles, cur.rows[0].provider_id))) return fail(req, 'forbidden', 403, res);
  await query('DELETE FROM availability_exceptions WHERE id=$1', [req.params.id]);
  await audit(req.user!.id, 'availability', req.params.id, 'exception_delete');
  res.json({ data: { ok: true }, error: null, request_id: req.id });
});

async function scopedClientIds(viewerId: string, roles: string[]): Promise<string[] | null> {
  if (roles.includes('administrator')) return null;
  const r = await query<{ user_id: string }>('SELECT user_id FROM client_profiles WHERE primary_professional_id=$1', [viewerId]);
  return r.rows.map((x) => x.user_id);
}

staffSched.get('/appointments', async (req, res) => {
  const p = z.object({ status: z.string().max(20).optional(), upcoming: z.enum(['1', '0']).optional() }).safeParse(req.query);
  if (!p.success) return fail(req, 'invalid_input', 422, res);
  const scope = await scopedClientIds(req.user!.id, req.user!.roles);
  let sql = `SELECT a.id,a.client_id,a.provider_id,a.start_utc,a.end_utc,a.kind,a.status,u.email AS client_email
    FROM appointments a JOIN users u ON u.id=a.client_id`;
  const conds: string[] = [];
  const params: unknown[] = [];
  if (scope) { params.push(scope); conds.push(`a.client_id = ANY($${params.length})`); }
  if (p.data.status) { params.push(p.data.status); conds.push(`a.status=$${params.length}`); }
  if (p.data.upcoming === '1') conds.push(`a.start_utc > now()`);
  if (conds.length) sql += ' WHERE ' + conds.join(' AND ');
  sql += ' ORDER BY a.start_utc DESC LIMIT 200';
  const r = await query(sql, params);
  res.json({ data: r.rows, error: null, request_id: req.id });
});

staffSched.get('/appointments/:id', async (req, res) => {
  const a = await query(
    `SELECT a.*,u.email AS client_email,p.display_name AS provider_name,
      (SELECT household_size FROM household_preferences WHERE user_id=a.client_id) AS household_size
     FROM appointments a JOIN users u ON u.id=a.client_id
     LEFT JOIN providers p ON p.id=a.provider_id WHERE a.id=$1`, [req.params.id]);
  if (!a.rowCount) return fail(req, 'not_found', 404, res);
  const row = a.rows[0] as Record<string, unknown>;
  const scope = await scopedClientIds(req.user!.id, req.user!.roles);
  if (scope && !scope.includes(row.client_id as string)) return fail(req, 'forbidden', 403, res);
  const bal = await creditBalance(row.client_id as string);
  const hist = await query('SELECT id,start_utc,end_utc,kind,status FROM appointments WHERE client_id=$1 ORDER BY start_utc DESC LIMIT 20', [row.client_id]);
  res.json({ data: { appointment: row, credit_balance: bal, history: hist.rows }, error: null, request_id: req.id });
});

staffSched.post('/appointments', async (req, res) => {
  const p = z.object({
    client_id: z.string().uuid(),
    provider_id: z.string().uuid(),
    start_utc: z.string().datetime(),
    duration_min: z.number().int().min(15).max(180),
    kind: z.enum(['paid', 'intro']).default('paid'),
    idempotency_key: z.string().uuid().optional(),
  }).safeParse(req.body);
  if (!p.success) return fail(req, 'invalid_input', 422, res);
  const scope = await scopedClientIds(req.user!.id, req.user!.roles);
  if (scope && !scope.includes(p.data.client_id)) return fail(req, 'forbidden', 403, res);
  try {
    const r = await bookAppointment({
      clientId: p.data.client_id, providerId: p.data.provider_id,
      startUtc: new Date(p.data.start_utc), durationMin: p.data.duration_min,
      kind: p.data.kind, idempotencyKey: p.data.idempotency_key, actorId: req.user!.id,
    });
    res.status(201).json({ data: r, error: null, request_id: req.id });
  } catch (e) { errTo(res, req, e); }
});

staffSched.post('/appointments/:id/transition', async (req, res) => {
  const p = z.object({ to: z.enum(['confirmed', 'completed', 'canceled', 'no_show']), reason: z.string().max(500).default('') }).safeParse(req.body);
  if (!p.success) return fail(req, 'invalid_input', 422, res);
  const cur = await query<{ client_id: string }>('SELECT client_id FROM appointments WHERE id=$1', [req.params.id]);
  if (!cur.rowCount) return fail(req, 'not_found', 404, res);
  const scope = await scopedClientIds(req.user!.id, req.user!.roles);
  if (scope && !scope.includes(cur.rows[0].client_id)) return fail(req, 'forbidden', 403, res);
  try {
    await transitionAppointment(req.params.id, p.data.to, req.user!.id, p.data.reason);
    res.json({ data: { ok: true }, error: null, request_id: req.id });
  } catch (e) { errTo(res, req, e); }
});

staffSched.post('/appointments/:id/reschedule', async (req, res) => {
  const p = z.object({ start_utc: z.string().datetime() }).safeParse(req.body);
  if (!p.success) return fail(req, 'invalid_input', 422, res);
  const cur = await query<{ client_id: string }>('SELECT client_id FROM appointments WHERE id=$1', [req.params.id]);
  if (!cur.rowCount) return fail(req, 'not_found', 404, res);
  const scope = await scopedClientIds(req.user!.id, req.user!.roles);
  if (scope && !scope.includes(cur.rows[0].client_id)) return fail(req, 'forbidden', 403, res);
  try {
    await rescheduleAppointment(req.params.id, new Date(p.data.start_utc), req.user!.id);
    res.json({ data: { ok: true }, error: null, request_id: req.id });
  } catch (e) { errTo(res, req, e); }
});

staffSched.get('/credits/ledger', async (req, res) => {
  const p = z.object({ client_id: z.string().uuid() }).safeParse(req.query);
  if (!p.success) return fail(req, 'invalid_input', 422, res);
  const scope = await scopedClientIds(req.user!.id, req.user!.roles);
  if (scope && !scope.includes(p.data.client_id)) return fail(req, 'forbidden', 403, res);
  const bal = await creditBalance(p.data.client_id);
  const ledger = await query('SELECT delta,kind,idempotency_key,actor_id,created_at FROM credit_ledger_entries WHERE client_id=$1 ORDER BY created_at DESC LIMIT 100', [p.data.client_id]);
  const holds = await query("SELECT id,credits,status,created_at FROM credit_holds WHERE client_id=$1 AND status='active' ORDER BY created_at DESC", [p.data.client_id]);
  res.json({ data: { balance: bal, ledger: ledger.rows, holds: holds.rows }, error: null, request_id: req.id });
});

staffSched.post('/credits/adjust', async (req, res) => {
  const p = z.object({ client_id: z.string().uuid(), delta: z.number().int().min(-100).max(100), reason: z.string().min(2).max(300) }).safeParse(req.body);
  if (!p.success) return fail(req, 'invalid_input', 422, res);
  const scope = await scopedClientIds(req.user!.id, req.user!.roles);
  if (scope && !scope.includes(p.data.client_id)) return fail(req, 'forbidden', 403, res);
  const u = await query('SELECT id FROM users WHERE id=$1', [p.data.client_id]);
  if (!u.rowCount) return fail(req, 'not_found', 404, res);
  const key = `adjust:${randomUUID()}`;
  await query("INSERT INTO credit_ledger_entries(client_id,delta,kind,idempotency_key,actor_id) VALUES ($1,$2,'adjust',$3,$4)",
    [p.data.client_id, p.data.delta, key, req.user!.id]);
  await audit(req.user!.id, 'credits', p.data.client_id, `adjust ${p.data.delta}: ${p.data.reason}`.slice(0, 200));
  res.status(201).json({ data: { ok: true, balance: await creditBalance(p.data.client_id) }, error: null, request_id: req.id });
});

export default staffSched;

// ---------- customer routes (self-service; ownership enforced) ----------
export const custSched = Router();
custSched.use(requireRole('customer'));

custSched.get('/consultations/providers', async (req, res) => {
  const r = await query('SELECT id,display_name,timezone FROM providers ORDER BY display_name LIMIT 50');
  res.json({ data: r.rows, error: null, request_id: req.id });
});

custSched.get('/consultations/slots', async (req, res) => {
  const p = z.object({
    provider_id: z.string().uuid(),
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    duration_min: z.coerce.number().int().min(15).max(180).default(30),
  }).safeParse(req.query);
  if (!p.success || p.data.to < p.data.from) return fail(req, 'invalid_input', 422, res);
  const prov = await query<{ timezone: string }>('SELECT timezone FROM providers WHERE id=$1', [p.data.provider_id]);
  if (!prov.rowCount) return fail(req, 'not_found', 404, res);
  const rules = (await query<RuleRow>('SELECT weekday,start_min,end_min,slot_minutes,buffer_min,valid_from,valid_to FROM availability_rules WHERE provider_id=$1', [p.data.provider_id])).rows;
  const excs = (await query<ExcRow>('SELECT day,kind,start_min,end_min FROM availability_exceptions WHERE provider_id=$1', [p.data.provider_id])).rows;
  const busy = (await query<Busy>("SELECT start_utc,end_utc FROM appointments WHERE provider_id=$1 AND status IN ('requested','confirmed')", [p.data.provider_id])).rows;
  const from = new Date(`${p.data.from}T00:00:00Z`);
  const to = new Date(`${p.data.to}T00:00:00Z`);
  if (to.getTime() - from.getTime() > 62 * 86400000) return fail(req, 'invalid_input', 422, res);
  const slots = expandSlots(rules, excs, busy, prov.rows[0].timezone, from, to, p.data.duration_min);
  const credits = p.data.duration_min <= 15 ? 0 : Math.max(1, Math.ceil(p.data.duration_min / 30));
  res.json({
    data: {
      provider_id: p.data.provider_id, duration_min: p.data.duration_min,
      credits_required: credits,
      slots: slots.slice(0, 300).map((s) => ({ start_utc: s.start.toISOString(), end_utc: s.end.toISOString() })),
    },
    error: null, request_id: req.id,
  });
});

custSched.get('/consultations/credits', async (req, res) => {
  const bal = await creditBalance(req.user!.id);
  const intro = await query('SELECT redeemed_at,eligibility_expires_at FROM intro_entitlements WHERE client_id=$1 ORDER BY created_at DESC LIMIT 1', [req.user!.id]);
  const row = intro.rows[0] as { redeemed_at: string | null; eligibility_expires_at: string | null } | undefined;
  res.json({
    data: {
      balance: bal,
      intro: row
        ? { eligible: !row.redeemed_at && (!row.eligibility_expires_at || new Date(row.eligibility_expires_at).getTime() > Date.now()), redeemed_at: row.redeemed_at }
        : { eligible: false, redeemed_at: null },
    },
    error: null, request_id: req.id,
  });
});

custSched.get('/consultations/appointments', async (req, res) => {
  const p = z.object({ scope: z.enum(['upcoming', 'past', 'all']).default('all') }).safeParse(req.query);
  if (!p.success) return fail(req, 'invalid_input', 422, res);
  let sql = `SELECT a.id,a.provider_id,a.start_utc,a.end_utc,a.kind,a.status,
    (n.appointment_id IS NOT NULL) AS has_summary
    FROM appointments a LEFT JOIN consultation_notes n ON n.appointment_id=a.id AND n.shared_at IS NOT NULL
    WHERE a.client_id=$1`;
  if (p.data.scope === 'upcoming') sql += " AND start_utc > now() AND status IN ('requested','confirmed')";
  if (p.data.scope === 'past') sql += " AND (start_utc <= now() OR status IN ('completed','canceled','no_show'))";
  sql += ' ORDER BY start_utc DESC LIMIT 100';
  const r = await query(sql, [req.user!.id]);
  res.json({ data: r.rows, error: null, request_id: req.id });
});

custSched.post('/consultations/appointments', async (req, res) => {
  const p = z.object({
    provider_id: z.string().uuid(),
    start_utc: z.string().datetime(),
    duration_min: z.number().int().min(15).max(180),
    kind: z.enum(['paid', 'intro']).default('paid'),
    idempotency_key: z.string().uuid().optional(),
  }).safeParse(req.body);
  if (!p.success) return fail(req, 'invalid_input', 422, res);
  try {
    const r = await bookAppointment({
      clientId: req.user!.id, providerId: p.data.provider_id,
      startUtc: new Date(p.data.start_utc), durationMin: p.data.duration_min,
      kind: p.data.kind, idempotencyKey: p.data.idempotency_key, actorId: req.user!.id,
    });
    res.status(201).json({ data: r, error: null, request_id: req.id });
  } catch (e) { errTo(res, req, e); }
});

async function ownUpcoming(clientId: string, apptId: string): Promise<boolean> {
  const r = await query("SELECT 1 FROM appointments WHERE id=$1 AND client_id=$2 AND status IN ('requested','confirmed') AND start_utc > now()", [apptId, clientId]);
  return !!r.rowCount;
}

custSched.post('/consultations/appointments/:id/cancel', async (req, res) => {
  const p = z.object({ reason: z.string().max(500).default('') }).safeParse(req.body ?? {});
  if (!p.success) return fail(req, 'invalid_input', 422, res);
  if (!(await ownUpcoming(req.user!.id, req.params.id))) return fail(req, 'not_found', 404, res);
  try {
    await transitionAppointment(req.params.id, 'canceled', req.user!.id, p.data.reason);
    res.json({ data: { ok: true }, error: null, request_id: req.id });
  } catch (e) { errTo(res, req, e); }
});

custSched.post('/consultations/appointments/:id/reschedule', async (req, res) => {
  const p = z.object({ start_utc: z.string().datetime() }).safeParse(req.body);
  if (!p.success) return fail(req, 'invalid_input', 422, res);
  if (!(await ownUpcoming(req.user!.id, req.params.id))) return fail(req, 'not_found', 404, res);
  try {
    await rescheduleAppointment(req.params.id, new Date(p.data.start_utc), req.user!.id);
    res.json({ data: { ok: true }, error: null, request_id: req.id });
  } catch (e) { errTo(res, req, e); }
});

custSched.get('/consultations/notifications', async (req, res) => {
  const r = await query('SELECT kind,locale,subject,body,created_at FROM notifications WHERE client_id=$1 ORDER BY created_at DESC LIMIT 50', [req.user!.id]);
  res.json({ data: r.rows, error: null, request_id: req.id });
});
