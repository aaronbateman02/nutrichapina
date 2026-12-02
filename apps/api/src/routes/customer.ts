import { Router } from 'express';
import { z } from 'zod';
import { createHash } from 'node:crypto';
import { query } from '../db.js';
import { msg } from '../i18n.js';
import { requireAuth, audit } from '../auth.js';
import { validateRevision } from './catalog.js';
import {
  buildWalmartCartUrl,
  walmartCacheKey,
  validateWalmartUrl,
  retailerHandoffEnabled,
  type ShoppingListRequest,
} from '../integrations/retailers/index.js';

const router = Router();
router.use(requireAuth);

const fail = (req: { locale: 'en' | 'es' }, code: string, status: number, res: { status: (n: number) => { json: (b: unknown) => void } }) =>
  res.status(status).json({ data: null, error: { code, message: msg(code, req.locale) }, request_id: (req as unknown as { id: string }).id });

const strArr = (max: number, each: number) => z.array(z.string().min(1).max(each)).max(max).default([]);
const strArrO = (max: number, each: number) => z.array(z.string().min(1).max(each)).max(max).optional();

// ---------- onboarding intake ----------
// Staging-only consent document. No owner-approved legal/medical language
// exists yet (D01/D10 open), so only this clearly-labeled staging draft is
// accepted; arbitrary client-supplied versions are rejected and real-customer
// activation stays disabled by policy.
export const ACCEPTED_CONSENT_VERSIONS = ['v1-staging'];
router.get('/intake', async (req, res) => {
  const r = await query('SELECT goals,food_likes,food_dislikes,allergies,cultural_prefs,household_notes,shared_meals,picky_eaters,meal_prep,consent_version,completed_at,updated_at FROM client_intake WHERE client_id=$1', [req.user!.id]);
  res.json({ data: r.rows[0] ?? null, error: null, request_id: req.id });
});

router.put('/intake', async (req, res) => {
  const p = z.object({
    goals: strArrO(10, 120),
    food_likes: strArrO(40, 80),
    food_dislikes: strArrO(40, 80),
    allergies: strArrO(20, 64),
    cultural_prefs: z.string().max(500).optional(),
    household_notes: z.string().max(500).optional(),
    shared_meals: z.string().max(500).optional(),
    picky_eaters: z.string().max(500).optional(),
    meal_prep: z.string().max(500).optional(),
    consent_version: z.string().max(32).optional(),
    completed: z.boolean().optional(),
  }).safeParse(req.body);
  if (!p.success) return fail(req, 'invalid_input', 422, res);
  // Merge with the stored row so each onboarding step can save on its own
  // without wiping answers from other steps (resumable onboarding).
  const cur = await query<{ goals: string[]; food_likes: string[]; food_dislikes: string[]; allergies: string[]; cultural_prefs: string; household_notes: string; shared_meals: string; picky_eaters: string; meal_prep: string; consent_version: string; completed_at: string | null }>('SELECT goals,food_likes,food_dislikes,allergies,cultural_prefs,household_notes,shared_meals,picky_eaters,meal_prep,consent_version,completed_at FROM client_intake WHERE client_id=$1', [req.user!.id]);
  const c = cur.rows[0] ?? { goals: [], food_likes: [], food_dislikes: [], allergies: [], cultural_prefs: '', household_notes: '', shared_meals: '', picky_eaters: '', meal_prep: '', consent_version: '' };
  const v = p.data;
  const norm = (a: string[] | undefined, fb: string[]) => (a ?? fb).map((x) => String(x).toLowerCase().trim()).filter(Boolean);
  const goals = v.goals ?? c.goals;
  const likes = v.food_likes ?? c.food_likes;
  const dislikes = v.food_dislikes ?? c.food_dislikes;
  const allergies = norm(v.allergies, c.allergies);
  const cultural = v.cultural_prefs ?? c.cultural_prefs;
  const hnotes = v.household_notes ?? c.household_notes;
  const shared = v.shared_meals ?? c.shared_meals;
  const picky = v.picky_eaters ?? c.picky_eaters;
  const prep = v.meal_prep ?? c.meal_prep;
  const consent = v.consent_version ?? c.consent_version;
  // Server-side completion gate: completing intake requires an approved
  // consent version. The client checkbox alone is never sufficient proof.
  const completing = v.completed === true;
  const alreadyComplete = (cur.rows[0]?.completed_at ?? null) != null;
  if (completing && !ACCEPTED_CONSENT_VERSIONS.includes(consent)) return fail(req, 'invalid_input', 422, res);
  await query(
    `INSERT INTO client_intake(client_id,goals,food_likes,food_dislikes,allergies,cultural_prefs,household_notes,shared_meals,picky_eaters,meal_prep,consent_version,completed_at,updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,CASE WHEN $12 THEN now() ELSE NULL END,now())
     ON CONFLICT (client_id) DO UPDATE SET goals=$2,food_likes=$3,food_dislikes=$4,allergies=$5,cultural_prefs=$6,household_notes=$7,shared_meals=$8,picky_eaters=$9,meal_prep=$10,consent_version=$11,completed_at=CASE WHEN $12 THEN COALESCE(client_intake.completed_at,now()) ELSE client_intake.completed_at END,updated_at=now()`,
    [req.user!.id, goals, likes, dislikes, allergies, cultural, hnotes, shared, picky, prep, consent, v.completed === true],
  );
  await audit(req.user!.id, 'intake', req.user!.id, v.completed === true ? 'complete' : 'update');
  // Auditable consent record on first completion (D10). Never invents terms:
  // only the accepted staging draft version is stored.
  if (completing && !alreadyComplete) {
    const ipHash = createHash('sha256').update(String((req as unknown as { ip?: string }).ip ?? '')).digest('hex');
    await query('INSERT INTO consent_events(user_id,document_version,locale,ip_hash) VALUES ($1,$2,$3,$4)',
      [req.user!.id, consent, req.locale, ipHash]);
  }
  res.json({ data: { ok: true }, error: null, request_id: req.id });
});

// ---------- meal swaps (published recipes only, allergy-screened) ----------
async function clientAllergies(clientId: string): Promise<string[]> {
  const r = await query<{ allergies: string[] }>('SELECT allergies FROM client_intake WHERE client_id=$1', [clientId]);
  return (r.rows[0]?.allergies ?? []).map((a) => String(a).toLowerCase());
}

router.post('/plans/:id/meals/swap', async (req, res) => {
  const p = z.object({
    day: z.number().int().min(1).max(28),
    slot: z.enum(['breakfast', 'lunch', 'dinner', 'snack']),
    recipe_revision_id: z.string().uuid(),
  }).safeParse(req.body);
  if (!p.success) return fail(req, 'invalid_input', 422, res);
  const plan = await query('SELECT id FROM client_plans WHERE id=$1 AND client_id=$2', [req.params.id, req.user!.id]);
  if (!plan.rowCount) return fail(req, 'not_found', 404, res);
  const rev = await query<{ status: string }>('SELECT status FROM recipe_revisions WHERE id=$1', [p.data.recipe_revision_id]);
  if (!rev.rowCount || rev.rows[0].status !== 'published') return fail(req, 'invalid_input', 422, res);
  const { allergens } = await validateRevision(p.data.recipe_revision_id);
  const mine = new Set(await clientAllergies(req.user!.id));
  const blocked = allergens.filter((a) => mine.has(String(a).toLowerCase()));
  if (blocked.length) {
    res.status(422).json({ data: { blocked_allergens: blocked }, error: { code: 'invalid_input', message: msg('invalid_input', req.locale) }, request_id: req.id });
    return;
  }
  await query(
    `INSERT INTO client_plan_meals(plan_id,day,slot,recipe_revision_id,servings)
     VALUES ($1,$2,$3,$4,1)
     ON CONFLICT (plan_id,day,slot) DO UPDATE SET recipe_revision_id=$4`,
    [req.params.id, p.data.day, p.data.slot, p.data.recipe_revision_id],
  );
  await query('INSERT INTO plan_approval_events(plan_id,actor_id,action,note) VALUES ($1,$2,$3,$4)',
    [req.params.id, req.user!.id, 'client_swap', `day ${p.data.day} ${p.data.slot}`]);
  await audit(req.user!.id, 'client_plan', req.params.id, 'swap');
  res.json({ data: { ok: true }, error: null, request_id: req.id });
});

// ---------- groceries (server-derived, pantry-aware) ----------
async function convertQty(ingredientId: string, qty: number, fromUnit: string, toUnit: string): Promise<number | null> {
  if (fromUnit === toUnit) return qty;
  const fwd = await query<{ factor: string }>(
    'SELECT factor FROM ingredient_unit_conversions WHERE ingredient_id=$1 AND from_unit=$2 AND to_unit=$3 ORDER BY effective_from DESC LIMIT 1',
    [ingredientId, fromUnit, toUnit]);
  if (fwd.rowCount) return qty * Number(fwd.rows[0].factor);
  const rev = await query<{ factor: string }>(
    'SELECT factor FROM ingredient_unit_conversions WHERE ingredient_id=$1 AND from_unit=$2 AND to_unit=$3 ORDER BY effective_from DESC LIMIT 1',
    [ingredientId, toUnit, fromUnit]);
  if (rev.rowCount && Number(rev.rows[0].factor) !== 0) return qty / Number(rev.rows[0].factor);
  return null;
}

export interface GroceryItem { ingredient_id: string; name: string; quantity: number; unit: string; category: string; pantry_applied: boolean; unconverted: boolean }
export interface GroceryList { plan_id: string; programVersionId: string; from_day: number; to_day: number; household_size: number; items: GroceryItem[]; recipeRevisionIds: string[] }
/**
 * Shared grocery computation (M7.1). The customer list view AND the
 * retailer handoff both build from this function, so servings, household
 * scaling, pantry deductions and substitutions can never drift between
 * what the customer reviews and what gets shopped. Returns null when the
 * customer has no active plan. programVersionId carries the assignment
 * snapshot id (client_plans.id — every assignment inserts a fresh plan
 * row), so re-assignments bust downstream caches.
 */
export async function computeGroceryList(clientId: string, fromDay: number, toDay: number, locale: 'en' | 'es'): Promise<GroceryList | null> {
  const plans = await query<{ id: string }>("SELECT id FROM client_plans WHERE client_id=$1 AND status='active' ORDER BY created_at DESC LIMIT 1", [clientId]);
  if (!plans.rowCount) return null;
  const hh = await query<{ household_size: number }>('SELECT household_size FROM household_preferences WHERE user_id=$1', [clientId]);
  const hhSize = Math.max(1, Math.min(12, Number(hh.rows[0]?.household_size ?? 1)));
  const meals = await query<{ day: number; slot: string; recipe_revision_id: string; servings: number }>(
    'SELECT day,slot,recipe_revision_id,servings FROM client_plan_meals WHERE plan_id=$1 AND day BETWEEN $2 AND $3',
    [plans.rows[0].id, fromDay, toDay]);
  const agg = new Map<string, { ingredient_id: string; quantity: number; unit: string }>();
  for (const m of meals.rows) {
    const mult = m.slot === 'dinner' ? hhSize : 1;
    const items = await query<{ ingredient_id: string | null; quantity: string; unit: string }>(
      'SELECT ingredient_id,quantity,unit FROM recipe_ingredients WHERE revision_id=$1', [m.recipe_revision_id]);
    for (const it of items.rows) {
      if (!it.ingredient_id) continue;
      const k = it.ingredient_id;
      const cur = agg.get(k) ?? { ingredient_id: k, quantity: 0, unit: it.unit };
      cur.quantity += Number(it.quantity) * (m.servings || 1) * mult;
      agg.set(k, cur);
    }
  }
  const recipeRevisionIds = [...new Set(meals.rows.map((m) => m.recipe_revision_id))];
  const pantry = await query<{ ingredient_id: string; quantity: string; unit: string }>(
    'SELECT ingredient_id,quantity,unit FROM client_pantry WHERE client_id=$1', [clientId]);
  const pantryById = new Map(pantry.rows.map((x) => [x.ingredient_id, x]));
  const out: GroceryItem[] = [];
  for (const a of agg.values()) {
    let qty = Math.round(a.quantity * 100) / 100;
    let unconverted = false;
    const pan = pantryById.get(a.ingredient_id);
    if (pan) {
      const conv = await convertQty(a.ingredient_id, Number(pan.quantity), pan.unit, a.unit);
      if (conv == null) unconverted = true;
      else qty = Math.max(0, Math.round((qty - conv) * 100) / 100);
    }
    const meta = await query<{ canonical_name: string; category: string; name: string | null }>(
      `SELECT i.canonical_name,i.category,t.name FROM ingredients i
       LEFT JOIN ingredient_translations t ON t.ingredient_id=i.id AND t.locale=$2 WHERE i.id=$1`,
      [a.ingredient_id, locale]);
    out.push({
      ingredient_id: a.ingredient_id,
      name: meta.rows[0]?.name ?? meta.rows[0]?.canonical_name ?? '?',
      quantity: qty, unit: a.unit,
      category: meta.rows[0]?.category ?? 'produce',
      pantry_applied: !!pan, unconverted,
    });
  }
  out.sort((x, y) => String(x.category).localeCompare(String(y.category)));
  return { plan_id: plans.rows[0].id, programVersionId: plans.rows[0].id, from_day: fromDay, to_day: toDay, household_size: hhSize, items: out, recipeRevisionIds };
}

router.get('/groceries', async (req, res) => {
  const p = z.object({
    from_day: z.coerce.number().int().min(1).max(28).default(1),
    to_day: z.coerce.number().int().min(1).max(28).default(7),
  }).safeParse(req.query);
  if (!p.success || p.data.to_day < p.data.from_day) return fail(req, 'invalid_input', 422, res);
  const list = await computeGroceryList(req.user!.id, p.data.from_day, p.data.to_day, req.locale);
  if (!list) return fail(req, 'not_found', 404, res);
  const { recipeRevisionIds: _r, programVersionId: _p, ...rest } = list;
  void _r; void _p;
  res.json({ data: rest, error: null, request_id: req.id });
});

// ---------- retailer handoff (M7.1, Walmart only; gated by env flag) ----------
// Server builds a validated add-to-cart URL from the SAME computed grocery
// list the customer reviews (computeGroceryList). No provider calls are
// made: the URL is deterministic, cacheable, and opened in the customer's
// own browser. Disabled unless WALMART_HANDOFF_ENABLED=true (staging and
// production default off; D12 governs commercial activation).
// In-memory handoff cache keyed by the normalized request (see
// walmartCacheKey). Stores the full outcome so cached responses are
// identical to fresh ones. Process-local only.
const walmartHandoffCache = new Map<string, { url: string; excluded: Array<{ ingredientId: string; reason: string }>; sentCount: number; at: number }>();
const WALMART_HANDOFF_TTL_MS = 24 * 3600 * 1000;
/** Test hook: reset the in-memory handoff cache between cases. */
export function clearWalmartHandoffCache(): void {
  walmartHandoffCache.clear();
}

router.post('/groceries/handoff', async (req, res) => {
  const p = z.object({
    from_day: z.coerce.number().int().min(1).max(28).default(1),
    to_day: z.coerce.number().int().min(1).max(28).default(7),
    provider: z.string().default('walmart'),
    store_id: z.string().max(64).optional(),
    ap: z.string().max(128).optional(),
    // Customer corrections to the computed list. Validated strictly:
    // ids must belong to THIS list, quantities finite and non-negative.
    // qty 0 behaves like exclusion (the adapter skips non-positive lines).
    adjustments: z.array(z.object({ ingredient_id: z.string().uuid(), quantity: z.number().finite().min(0).max(100000) })).max(200).optional(),
    exclude: z.array(z.string().uuid()).max(200).optional(),
  }).safeParse(req.body ?? {});
  if (!p.success || p.data.to_day < p.data.from_day) return fail(req, 'invalid_input', 422, res);
  if (p.data.provider !== 'walmart' || !retailerHandoffEnabled('walmart')) {
    return fail(req, 'forbidden', 403, res);
  }
  const list = await computeGroceryList(req.user!.id, p.data.from_day, p.data.to_day, req.locale);
  if (!list) return fail(req, 'not_found', 404, res);
  const listIds = new Set(list.items.map((i) => i.ingredient_id));
  const excludedIds = new Set(p.data.exclude ?? []);
  for (const id of excludedIds) if (!listIds.has(id)) return fail(req, 'invalid_input', 422, res);
  const adjusted = new Map((p.data.adjustments ?? []).map((a) => [a.ingredient_id, a.quantity]));
  for (const id of adjusted.keys()) if (!listIds.has(id)) return fail(req, 'invalid_input', 422, res);
  const items = list.items
    .filter((i) => !excludedIds.has(i.ingredient_id))
    .map((i) => (adjusted.has(i.ingredient_id)
      ? { ...i, quantity: adjusted.get(i.ingredient_id) as number }
      : i));
  const pantryRows = await query('SELECT ingredient_id,quantity,unit FROM client_pantry WHERE client_id=$1 ORDER BY ingredient_id,quantity,unit', [req.user!.id]);
  const pantryHash = createHash('sha256').update(JSON.stringify(pantryRows.rows)).digest('hex');
  const handoffReq: ShoppingListRequest = {
    clientId: req.user!.id,
    planId: list.plan_id,
    programVersionId: list.programVersionId,
    fromDay: list.from_day,
    toDay: list.to_day,
    householdSize: list.household_size,
    locale: req.locale,
    pantryHash,
    recipeRevisionIds: list.recipeRevisionIds,
    adjustments: [...adjusted.entries()].map(([id, q]) => ({ ingredientId: id, quantity: q })),
    excludedIds: [...excludedIds],
    items: items.map((i) => ({ ingredientId: i.ingredient_id, name: i.name, quantity: i.quantity, unit: i.unit })),
  };
  const key = walmartCacheKey(handoffReq);
  const hit = walmartHandoffCache.get(key);
  if (hit && Date.now() - hit.at < WALMART_HANDOFF_TTL_MS) {
    return res.json({ data: { url: hit.url, cached: true, excluded: hit.excluded, sentCount: hit.sentCount }, error: null, request_id: req.id });
  }
  const catalog = await query<{ ingredient_id: string; item_id: string; per_unit_qty: string; per_unit: string }>(
    'SELECT ingredient_id,item_id,per_unit_qty,per_unit FROM retailer_items WHERE provider=$1 AND enabled', ['walmart']);
  const byId = new Map(catalog.rows.map((r) => [r.ingredient_id, r]));
  const out = buildWalmartCartUrl(handoffReq, {
    resolveItem: (id) => {
      const r = byId.get(id);
      if (!r) return null;
      return { itemId: r.item_id, perUnitQty: Number(r.per_unit_qty), perUnit: r.per_unit };
    },
    storeId: p.data.store_id,
    ap: p.data.ap,
  });
  if (!out.ok || !out.url) return fail(req, 'invalid_input', 422, res);
  const safe = validateWalmartUrl(out.url);
  if (!safe) return fail(req, 'invalid_input', 422, res);
  walmartHandoffCache.set(key, { url: safe, excluded: out.excluded, sentCount: out.sentCount ?? 0, at: Date.now() });
  await audit(req.user!.id, 'retailer_handoff', list.plan_id, `walmart ${out.sentCount ?? 0} items`);
  return res.json({ data: { url: safe, cached: false, excluded: out.excluded, sentCount: out.sentCount }, error: null, request_id: req.id });
});

router.get('/pantry', async (req, res) => {
  const r = await query(
    `SELECT p.ingredient_id,p.quantity,p.unit,i.canonical_name FROM client_pantry p
     JOIN ingredients i ON i.id=p.ingredient_id WHERE p.client_id=$1 ORDER BY i.canonical_name`, [req.user!.id]);
  res.json({ data: r.rows, error: null, request_id: req.id });
});

router.put('/pantry', async (req, res) => {
  const p = z.object({
    items: z.array(z.object({
      ingredient_id: z.string().uuid(),
      quantity: z.number().nonnegative().finite(),
      unit: z.string().min(1).max(16),
    })).max(200),
  }).safeParse(req.body);
  if (!p.success) return fail(req, 'invalid_input', 422, res);
  for (const it of p.data.items) {
    const ing = await query('SELECT id FROM ingredients WHERE id=$1', [it.ingredient_id]);
    if (!ing.rowCount) return fail(req, 'invalid_input', 422, res);
  }
  await query('DELETE FROM client_pantry WHERE client_id=$1', [req.user!.id]);
  for (const it of p.data.items.filter((x) => x.quantity > 0)) {
    await query('INSERT INTO client_pantry(client_id,ingredient_id,quantity,unit) VALUES ($1,$2,$3,$4)',
      [req.user!.id, it.ingredient_id, it.quantity, it.unit]);
  }
  res.json({ data: { ok: true, items: p.data.items.filter((x) => x.quantity > 0).length }, error: null, request_id: req.id });
});

// ---------- tracking ----------
router.post('/completions', async (req, res) => {
  const p = z.object({
    plan_id: z.string().uuid(),
    day: z.number().int().min(1).max(28),
    slot: z.enum(['breakfast', 'lunch', 'dinner', 'snack']),
  }).safeParse(req.body);
  if (!p.success) return fail(req, 'invalid_input', 422, res);
  const plan = await query('SELECT id FROM client_plans WHERE id=$1 AND client_id=$2', [p.data.plan_id, req.user!.id]);
  if (!plan.rowCount) return fail(req, 'not_found', 404, res);
  await query(
    'INSERT INTO meal_completions(client_id,plan_id,day,slot) VALUES ($1,$2,$3,$4) ON CONFLICT (client_id,plan_id,day,slot) DO NOTHING',
    [req.user!.id, p.data.plan_id, p.data.day, p.data.slot]);
  res.status(201).json({ data: { ok: true }, error: null, request_id: req.id });
});

router.delete('/completions', async (req, res) => {
  const p = z.object({
    plan_id: z.string().uuid(),
    day: z.number().int().min(1).max(28),
    slot: z.enum(['breakfast', 'lunch', 'dinner', 'snack']),
  }).safeParse(req.body);
  if (!p.success) return fail(req, 'invalid_input', 422, res);
  await query('DELETE FROM meal_completions WHERE client_id=$1 AND plan_id=$2 AND day=$3 AND slot=$4',
    [req.user!.id, p.data.plan_id, p.data.day, p.data.slot]);
  res.json({ data: { ok: true }, error: null, request_id: req.id });
});

router.get('/progress', async (req, res) => {
  const completions = await query(
    'SELECT plan_id,day,slot,completed_at FROM meal_completions WHERE client_id=$1 ORDER BY completed_at DESC LIMIT 500', [req.user!.id]);
  const reflections = await query(
    'SELECT week_start,mood,body,created_at FROM habit_reflections WHERE client_id=$1 ORDER BY week_start DESC LIMIT 52', [req.user!.id]);
  // Finding 10: the authoritative active plan id so clients never mix
  // unrelated historical completions into current-program metrics.
  const active = await query<{ id: string }>(
    "SELECT id FROM client_plans WHERE client_id=$1 AND status='active' ORDER BY created_at DESC LIMIT 1", [req.user!.id]);
  res.json({ data: { completions: completions.rows, reflections: reflections.rows, active_plan_id: active.rows[0]?.id ?? null }, error: null, request_id: req.id });
});

router.post('/reflections', async (req, res) => {
  const p = z.object({
    week_start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    mood: z.enum(['great', 'good', 'okay', 'tough', 'reset']),
    body: z.string().max(1000).default(''),
  }).safeParse(req.body);
  if (!p.success) return fail(req, 'invalid_input', 422, res);
  await query(
    `INSERT INTO habit_reflections(client_id,week_start,mood,body) VALUES ($1,$2,$3,$4)
     ON CONFLICT (client_id,week_start) DO UPDATE SET mood=$3,body=$4`,
    [req.user!.id, p.data.week_start, p.data.mood, p.data.body]);
  res.status(201).json({ data: { ok: true }, error: null, request_id: req.id });
});

// List of published recipes (titles only) for the meal-swap picker. Full detail
// stays gated by plan assignment (GET /recipes/:revisionId).
router.get('/recipes', async (req, res) => {
  const r = await query(
    `SELECT rv.id AS revision_id, c.title FROM recipe_revisions rv
     JOIN recipe_contents c ON c.revision_id=rv.id AND c.locale=$1
     WHERE rv.status='published' ORDER BY c.title LIMIT 200`, [req.locale]);
  res.json({ data: r.rows, error: null, request_id: req.id });
});

export default router;
