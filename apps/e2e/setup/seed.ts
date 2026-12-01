// Run-scoped catalog seeding for the e2e stack (isolated test DB only).
// Seeds: E2E ingredient + published recipe + published 28-day program +
// two published packages + dietitian provider + weekday availability.
// Everything is namespaced `E2E <runId>` and removed in teardown.
import { Client } from 'pg';
import { RUN_ID } from '../helpers/db';

export interface Seeds {
  ingredientId: string;
  recipeRevisionId: string;
  programVersionId: string;
  packageDigitalId: string;
  packageTopupId: string;
  packageDigitalPkg: string;
  packageTopupPkg: string;
  providerId: string;
}

class Jar {
  cookies: string[] = [];
  async req(base: string, path: string, method: string, body?: unknown): Promise<{ status: number; json: unknown }> {
    const r = await fetch(`${base}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Cookie: this.cookies.join('; ') },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookies = r.headers.getSetCookie?.() ?? [];
    for (const sc of setCookies) this.cookies.push(sc.split(';')[0]);
    let json: unknown = null;
    try { json = await r.json(); } catch { /* ignore */ }
    return { status: r.status, json };
  }
}

function idOf(res: { status: number; json: unknown }, ...keys: string[]): string {
  if (res.status !== 200 && res.status !== 201) {
    throw new Error(`seed request failed (${res.status}): ${JSON.stringify(res.json).slice(0, 300)}`);
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let cur: any = (res.json as { data: unknown }).data;
  for (const k of keys) cur = cur?.[k];
  if (typeof cur !== 'string' || !cur) throw new Error(`seed response missing id (${keys}): ${JSON.stringify(res.json).slice(0, 200)}`);
  return cur;
}

export async function seedCatalog(base: string, dbUrl: string, admin: { email: string; password: string }, diet: { email: string; password: string }): Promise<Seeds> {
  const a = new Jar();
  const d = new Jar();
  const al = await a.req(base, '/api/v1/auth/login', 'POST', { email: admin.email, password: admin.password });
  if (al.status !== 200) throw new Error('seed admin login failed');
  const dl = await d.req(base, '/api/v1/auth/login', 'POST', { email: diet.email, password: diet.password });
  if (dl.status !== 200) throw new Error('seed dietitian login failed');

  const ing = await a.req(base, '/api/v1/staff/ingredients', 'POST', {
    canonical_name: `E2E ${RUN_ID} Chicken`,
    category: 'protein',
    allergen_class: null,
    translations: { en: `E2E ${RUN_ID} Chicken`, es: `Pollo E2E ${RUN_ID}` },
  });
  const ingredientId = idOf(ing, 'id');

  const slug = `e2e-${RUN_ID.toLowerCase()}-bowl`;
  const rc = await d.req(base, '/api/v1/staff/recipes', 'POST', {
    slug,
    title_en: `E2E ${RUN_ID} Bowl`,
    title_es: `Tazón E2E ${RUN_ID}`,
    description_en: 'seeded e2e recipe',
    description_es: 'receta e2e',
    steps_en: ['Cook.'],
    steps_es: ['Cocinar.'],
    servings: 1,
    items: [{ ingredient_id: ingredientId, quantity: 500, unit: 'g' }],
  });
  const recipeRevisionId = idOf(rc, 'revision_id');
  await d.req(base, `/api/v1/staff/recipes/revisions/${recipeRevisionId}/submit`, 'POST', {});
  await d.req(base, `/api/v1/staff/recipes/revisions/${recipeRevisionId}/approve`, 'POST', { allergens_reviewed: true });
  await d.req(base, `/api/v1/staff/recipes/revisions/${recipeRevisionId}/publish`, 'POST', {});
  // second published recipe so meal-substitution journeys have an approved alternative
  const rc2 = await d.req(base, '/api/v1/staff/recipes', 'POST', {
    slug: slug + '-alt',
    title_en: `E2E ${RUN_ID} Bowl Alt`,
    title_es: `Tazón E2E ${RUN_ID} Alt`,
    description_en: 'seeded e2e alternative',
    description_es: 'alternativa e2e',
    steps_en: ['Cook.'],
    steps_es: ['Cocinar.'],
    servings: 1,
    items: [{ ingredient_id: ingredientId, quantity: 400, unit: 'g' }],
  });
  const recipeAltId = idOf(rc2, 'revision_id');
  await d.req(base, `/api/v1/staff/recipes/revisions/${recipeAltId}/submit`, 'POST', {});
  await d.req(base, `/api/v1/staff/recipes/revisions/${recipeAltId}/approve`, 'POST', { allergens_reviewed: true });
  await d.req(base, `/api/v1/staff/recipes/revisions/${recipeAltId}/publish`, 'POST', {});

  const prog = await a.req(base, '/api/v1/staff/programs', 'POST', { name: `E2E ${RUN_ID} 28-day` });
  const programId = idOf(prog, 'id');
  // newest version id for the program
  const versions = await a.req(base, `/api/v1/staff/programs/${programId}/versions`, 'GET');
  const vlist = (versions.json as { data: { id: string; status: string }[] }).data;
  const draft = vlist.filter((v) => v.status === 'draft').pop() ?? vlist[vlist.length - 1];
  if (!draft) throw new Error('no program version to fill');
  const slots: unknown[] = [];
  for (let day = 1; day <= 28; day++) {
    for (const slot of ['breakfast', 'lunch', 'dinner']) {
      slots.push({ day, slot, recipe_revision_id: recipeRevisionId, servings: 1 });
    }
  }
  const put = await a.req(base, `/api/v1/staff/programs/versions/${draft.id}/slots`, 'PUT', { slots });
  if (put.status !== 200) throw new Error('seed slots failed: ' + JSON.stringify(put.json).slice(0, 200));
  await a.req(base, `/api/v1/staff/programs/versions/${draft.id}/submit`, 'POST', {});
  await a.req(base, `/api/v1/staff/programs/versions/${draft.id}/approve`, 'POST', {});
  await a.req(base, `/api/v1/staff/programs/versions/${draft.id}/publish`, 'POST', {});

  const me = await d.req(base, '/api/v1/staff/providers/me', 'POST', { display_name: 'E2E Diet', timezone: 'UTC' });
  const providerId = idOf(me, 'id');
  for (const wd of [1, 2, 3, 4, 5]) {
    await d.req(base, '/api/v1/staff/availability/rules', 'POST', {
      provider_id: providerId, weekday: wd, start_min: 540, end_min: 1020, slot_minutes: '30',
    });
  }

  // packages via SQL (no admin package API; mirrors ops/seed-packages.sql)
  const c = new Client({ connectionString: dbUrl });
  await c.connect();
  try {
    async function pkg(nameEn: string, nameEs: string, product: string, days: number | null, grant: number, price: number): Promise<{ version: string; pkg: string }> {
      const p = await c.query<{ id: string }>('INSERT INTO service_packages DEFAULT VALUES RETURNING id');
      const v = await c.query<{ id: string }>(
        `INSERT INTO package_versions(package_id,locale_data,product_type,duration_days,credit_grant,price_minor,currency,sale_status)
         VALUES ($1,$2,$3,$4,$5,$6,'USD','published') RETURNING id`,
        [p.rows[0].id, JSON.stringify({ en: { name: nameEn, description: 'E2E fixture, staging only' }, es: { name: nameEs, description: 'Fixture E2E' } }), product, days, grant, price],
      );
      return { version: v.rows[0].id, pkg: p.rows[0].id };
    }
    const dig = await pkg(`E2E ${RUN_ID} Digital 28`, `E2E ${RUN_ID} Digital 28`, 'one_time', 28, 0, 1900);
    const top = await pkg(`E2E ${RUN_ID} Top-up 2`, `E2E ${RUN_ID} Recarga 2`, 'one_time', null, 2, 900);
    return { ingredientId, recipeRevisionId, programVersionId: draft.id, packageDigitalId: dig.version, packageTopupId: top.version, packageDigitalPkg: dig.pkg, packageTopupPkg: top.pkg, providerId };
  } finally {
    await c.end();
  }
}
