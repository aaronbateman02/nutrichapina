import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db.js';
import { msg } from '../i18n.js';
import { requireRole, audit, rateLimit } from '../auth.js';
import { notify } from './scheduling.js';

// M6 guided messaging + consultation notes (staging only).
// D08 scaffold: support threads are two-way; nutrition questions are
// submit-and-wait (customer cannot chat back; staff answers or routes the
// thread to a consultation). All content is human-authored; no AI replies.

const fail = (req: { locale: 'en' | 'es' }, code: string, status: number, res: { status: (n: number) => { json: (b: unknown) => void } }) =>
  res.status(status).json({ data: null, error: { code, message: msg(code, req.locale) }, request_id: (req as unknown as { id: string }).id });

async function clientLocaleOf(userId: string): Promise<'en' | 'es'> {
  const r = await query<{ locale: string }>('SELECT locale FROM users WHERE id=$1', [userId]);
  return r.rows[0]?.locale === 'es' ? 'es' : 'en';
}

async function scopedClientIds(viewerId: string, roles: string[]): Promise<string[] | null> {
  if (roles.includes('administrator')) return null;
  const r = await query<{ user_id: string }>('SELECT user_id FROM client_profiles WHERE primary_professional_id=$1', [viewerId]);
  return r.rows.map((x) => x.user_id);
}

export const QUESTION_OPEN_QUOTA_DEFAULT = 3;
// M6.5: the three-open-question quota is a configurable rule (D08). The
// default preserves current behavior until the owner approves a new policy.
export function questionOpenQuota(): number {
  const raw = Number(process.env.QUESTION_OPEN_QUOTA ?? QUESTION_OPEN_QUOTA_DEFAULT);
  if (!Number.isFinite(raw)) return QUESTION_OPEN_QUOTA_DEFAULT;
  return Math.max(1, Math.min(100, Math.floor(raw)));
}
export const QUESTION_OPEN_QUOTA = QUESTION_OPEN_QUOTA_DEFAULT;

// ---------- customer ----------
export const custMsg = Router();
custMsg.use(requireRole('customer'));

custMsg.get('/messages/threads', async (req, res) => {
  const r = await query(
    `SELECT c.id,c.kind,c.topic,c.status,c.updated_at,
       (SELECT body FROM messages WHERE conversation_id=c.id ORDER BY created_at DESC LIMIT 1) AS last_body,
       (SELECT created_at FROM messages WHERE conversation_id=c.id ORDER BY created_at DESC LIMIT 1) AS last_at
     FROM conversations c WHERE c.client_id=$1 ORDER BY c.updated_at DESC LIMIT 50`,
    [req.user!.id],
  );
  res.json({ data: r.rows, error: null, request_id: req.id });
});

custMsg.post('/messages/threads', async (req, res) => {
  if (!rateLimit(`threads:${req.user!.id}`, 10, 3600_000)) return fail(req, 'locked', 429, res);
  const p = z.object({
    kind: z.enum(['support', 'question']),
    topic: z.string().min(2).max(120),
    body: z.string().min(1).max(2000),
  }).safeParse(req.body);
  if (!p.success) return fail(req, 'invalid_input', 422, res);
  if (p.data.kind === 'question') {
    const open = await query<{ n: string }>(
      "SELECT COUNT(*)::text AS n FROM conversations WHERE client_id=$1 AND kind='question' AND status IN ('open','answered')",
      [req.user!.id],
    );
    if (Number(open.rows[0].n) >= questionOpenQuota()) return fail(req, 'conflict', 409, res);
  }
  const c = await query<{ id: string }>(
    'INSERT INTO conversations(client_id,kind,topic,status) VALUES ($1,$2,$3,$4) RETURNING id',
    [req.user!.id, p.data.kind, p.data.topic.slice(0, 120), 'open'],
  );
  await query('INSERT INTO messages(conversation_id,sender_id,body) VALUES ($1,$2,$3)',
    [c.rows[0].id, req.user!.id, p.data.body.slice(0, 2000)]);
  await audit(req.user!.id, 'conversation', c.rows[0].id, `open ${p.data.kind}`);
  res.status(201).json({ data: { id: c.rows[0].id }, error: null, request_id: req.id });
});

custMsg.get('/messages/threads/:id', async (req, res) => {
  const c = await query('SELECT id,kind,topic,status FROM conversations WHERE id=$1 AND client_id=$2', [req.params.id, req.user!.id]);
  if (!c.rowCount) return fail(req, 'not_found', 404, res);
  const m = await query('SELECT id,sender_id,body,created_at FROM messages WHERE conversation_id=$1 ORDER BY created_at ASC LIMIT 200', [req.params.id]);
  res.json({ data: { thread: c.rows[0], messages: m.rows }, error: null, request_id: req.id });
});

custMsg.post('/messages/threads/:id/messages', async (req, res) => {
  if (!rateLimit(`msg:${req.user!.id}`, 30, 3600_000)) return fail(req, 'locked', 429, res);
  const p = z.object({ body: z.string().min(1).max(2000) }).safeParse(req.body);
  if (!p.success) return fail(req, 'invalid_input', 422, res);
  const c = await query<{ kind: string; status: string }>('SELECT kind,status FROM conversations WHERE id=$1 AND client_id=$2', [req.params.id, req.user!.id]);
  if (!c.rowCount) return fail(req, 'not_found', 404, res);
  if (c.rows[0].status === 'closed') return fail(req, 'conflict', 409, res);
  // D08: no open nutrition chat — customers cannot follow up inside question
  // threads; staff answers or the thread moves to a consultation.
  if (c.rows[0].kind === 'question') return fail(req, 'conflict', 409, res);
  await query('INSERT INTO messages(conversation_id,sender_id,body) VALUES ($1,$2,$3)',
    [req.params.id, req.user!.id, p.data.body.slice(0, 2000)]);
  await query('UPDATE conversations SET updated_at=now() WHERE id=$1', [req.params.id]);
  res.status(201).json({ data: { ok: true }, error: null, request_id: req.id });
});

// Shared visit summaries for the customer's own completed appointments.
custMsg.get('/consultations/appointments/:id/summary', async (req, res) => {
  const a = await query<{ status: string }>('SELECT status FROM appointments WHERE id=$1 AND client_id=$2', [req.params.id, req.user!.id]);
  if (!a.rowCount) return fail(req, 'not_found', 404, res);
  if (a.rows[0].status !== 'completed') return fail(req, 'not_found', 404, res);
  const n = await query('SELECT summary,goals,shared_at FROM consultation_notes WHERE appointment_id=$1 AND shared_at IS NOT NULL', [req.params.id]);
  if (!n.rowCount) return fail(req, 'not_found', 404, res);
  res.json({ data: n.rows[0], error: null, request_id: req.id });
});

// ---------- staff ----------
export const staffMsg = Router();
staffMsg.use(requireRole('administrator', 'dietitian'));

staffMsg.get('/messages/threads', async (req, res) => {
  const scope = await scopedClientIds(req.user!.id, req.user!.roles);
  let sql = `SELECT c.id,c.client_id,c.kind,c.topic,c.status,c.updated_at,u.email AS client_email,
    (SELECT body FROM messages WHERE conversation_id=c.id ORDER BY created_at DESC LIMIT 1) AS last_body
    FROM conversations c JOIN users u ON u.id=c.client_id`;
  const params: unknown[] = [];
  if (scope) { params.push(scope); sql += ` WHERE c.client_id = ANY($1)`; }
  sql += ' ORDER BY c.updated_at DESC LIMIT 100';
  const r = await query(sql, params);
  res.json({ data: r.rows, error: null, request_id: req.id });
});

staffMsg.get('/messages/threads/:id', async (req, res) => {
  const c = await query<{ client_id: string }>('SELECT id,client_id,kind,topic,status FROM conversations WHERE id=$1', [req.params.id]);
  if (!c.rowCount) return fail(req, 'not_found', 404, res);
  const scope = await scopedClientIds(req.user!.id, req.user!.roles);
  if (scope && !scope.includes(c.rows[0].client_id)) return fail(req, 'forbidden', 403, res);
  const m = await query('SELECT id,sender_id,body,created_at FROM messages WHERE conversation_id=$1 ORDER BY created_at ASC LIMIT 200', [req.params.id]);
  res.json({ data: { thread: c.rows[0], messages: m.rows }, error: null, request_id: req.id });
});

staffMsg.post('/messages/threads/:id/messages', async (req, res) => {
  const p = z.object({ body: z.string().min(1).max(2000) }).safeParse(req.body);
  if (!p.success) return fail(req, 'invalid_input', 422, res);
  const c = await query<{ client_id: string; status: string }>('SELECT client_id,status FROM conversations WHERE id=$1', [req.params.id]);
  if (!c.rowCount) return fail(req, 'not_found', 404, res);
  const scope = await scopedClientIds(req.user!.id, req.user!.roles);
  if (scope && !scope.includes(c.rows[0].client_id)) return fail(req, 'forbidden', 403, res);
  if (c.rows[0].status === 'closed') return fail(req, 'conflict', 409, res);
  await query('INSERT INTO messages(conversation_id,sender_id,body) VALUES ($1,$2,$3)',
    [req.params.id, req.user!.id, p.data.body.slice(0, 2000)]);
  await query("UPDATE conversations SET updated_at=now(),status=CASE WHEN status='open' THEN 'answered' ELSE status END WHERE id=$1", [req.params.id]);
  await audit(req.user!.id, 'conversation', req.params.id, 'staff_reply');
  await notify(c.rows[0].client_id, 'message_received', await clientLocaleOf(c.rows[0].client_id));
  res.status(201).json({ data: { ok: true }, error: null, request_id: req.id });
});

staffMsg.post('/messages/threads/:id/status', async (req, res) => {
  const p = z.object({ to: z.enum(['open', 'answered', 'closed', 'needs_consultation']) }).safeParse(req.body);
  if (!p.success) return fail(req, 'invalid_input', 422, res);
  const c = await query<{ client_id: string }>('SELECT client_id FROM conversations WHERE id=$1', [req.params.id]);
  if (!c.rowCount) return fail(req, 'not_found', 404, res);
  const scope = await scopedClientIds(req.user!.id, req.user!.roles);
  if (scope && !scope.includes(c.rows[0].client_id)) return fail(req, 'forbidden', 403, res);
  await query('UPDATE conversations SET status=$2,updated_at=now() WHERE id=$1', [req.params.id, p.data.to]);
  await audit(req.user!.id, 'conversation', req.params.id, `status ${p.data.to}`);
  if (p.data.to === 'needs_consultation') {
    await notify(c.rows[0].client_id, 'needs_consultation', await clientLocaleOf(c.rows[0].client_id));
  }
  res.json({ data: { ok: true }, error: null, request_id: req.id });
});

// Consultation notes: staff-only write, customer-visible only once shared.
// Writable on completed appointments (the visit record belongs to the visit).
staffMsg.put('/appointments/:id/notes', async (req, res) => {
  const p = z.object({
    summary: z.string().max(2000).default(''),
    goals: z.array(z.string().min(1).max(200)).max(10).default([]),
    private_notes: z.string().max(2000).default(''),
    share: z.boolean().default(false),
  }).safeParse(req.body);
  if (!p.success) return fail(req, 'invalid_input', 422, res);
  const a = await query<{ client_id: string; status: string }>('SELECT client_id,status FROM appointments WHERE id=$1', [req.params.id]);
  if (!a.rowCount) return fail(req, 'not_found', 404, res);
  const scope = await scopedClientIds(req.user!.id, req.user!.roles);
  if (scope && !scope.includes(a.rows[0].client_id)) return fail(req, 'forbidden', 403, res);
  if (a.rows[0].status !== 'completed') return fail(req, 'conflict', 409, res);
  const prev = await query<{ summary: string; goals: string[]; private_notes: string; author_id: string | null; shared_at: string | null }>(
    'SELECT summary,goals,private_notes,author_id,shared_at FROM consultation_notes WHERE appointment_id=$1',
    [req.params.id],
  );
  await query(
    `INSERT INTO consultation_notes(appointment_id,summary,goals,private_notes,author_id,shared_at)
     VALUES ($1,$2,$3,$4,$5,CASE WHEN $6 THEN now() ELSE NULL END)
     ON CONFLICT (appointment_id) DO UPDATE SET summary=$2,goals=$3,private_notes=$4,author_id=$5,
       shared_at=CASE WHEN $6 THEN COALESCE(consultation_notes.shared_at,now()) ELSE NULL END,
       updated_at=now()`,
    [req.params.id, p.data.summary, p.data.goals, p.data.private_notes, req.user!.id, p.data.share],
  );
  // M6.5: auditable revision history. The pre-change snapshot is preserved so
  // un-sharing (shared -> draft) is recorded, never a silent deletion.
  const was = prev.rows[0] ?? null;
  const action = p.data.share && !was?.shared_at ? 'shared'
    : !p.data.share && was?.shared_at ? 'unshared'
    : 'draft_saved';
  await query(
    `INSERT INTO consultation_note_revisions(appointment_id,summary,goals,private_notes,author_id,shared_at,action)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [req.params.id, was?.summary ?? '', was?.goals ?? [], was?.private_notes ?? '', was?.author_id ?? req.user!.id, was?.shared_at ?? null, action],
  );
  await audit(req.user!.id, 'appointment', req.params.id, p.data.share ? 'notes_shared' : 'notes_draft');
  if (p.data.share) await notify(a.rows[0].client_id, 'appointment_completed', await clientLocaleOf(a.rows[0].client_id));
  res.json({ data: { ok: true }, error: null, request_id: req.id });
});

staffMsg.get('/appointments/:id/notes', async (req, res) => {
  const a = await query<{ client_id: string }>('SELECT client_id FROM appointments WHERE id=$1', [req.params.id]);
  if (!a.rowCount) return fail(req, 'not_found', 404, res);
  const scope = await scopedClientIds(req.user!.id, req.user!.roles);
  if (scope && !scope.includes(a.rows[0].client_id)) return fail(req, 'forbidden', 403, res);
  const n = await query<{ summary: string; goals: string[]; private_notes: string; shared_at: string | null; updated_at: string }>('SELECT summary,goals,private_notes,shared_at,updated_at FROM consultation_notes WHERE appointment_id=$1', [req.params.id]);
  if (!n.rowCount) return res.json({ data: null, error: null, request_id: req.id });
  const rev = await query(
    'SELECT action,summary,goals,shared_at,author_id,created_at FROM consultation_note_revisions WHERE appointment_id=$1 ORDER BY created_at DESC LIMIT 20',
    [req.params.id],
  );
  res.json({ data: { ...n.rows[0], revisions: rev.rows }, error: null, request_id: req.id });
});
