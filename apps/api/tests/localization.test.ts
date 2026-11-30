// M6.5 S10: localization integrity — no corrupted sequences in served files.
// Runs without a database.
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const files = [
  'index.html',
  'dashboard/app.js',
  'dashboard/styles.css',
  'dashboard/index.html',
  'manage/app.js',
  'manage/styles.css',
  'manage/index.html',
];

describe('M6.5 localization integrity', () => {
  // Repo layout (apps/api/tests -> apps/static-site/site) and the staging
  // host layout (/opt/nutrichapina-staging/api/tests -> .../site).
  function siteRoot(): string {
    const candidates = [
      join(here, '..', '..', 'static-site', 'site'),
      join(here, '..', 'static-site', 'site'),
      '/opt/nutrichapina-staging/site',
    ];
    for (const c of candidates) {
      try {
        if (existsSync(join(c, 'dashboard', 'app.js'))) return c;
      } catch { /* next */ }
    }
    throw new Error('no served site directory found for localization checks');
  }
  const site = siteRoot();
  it('S10 served files are UTF-8 clean: no replacement chars or double-encoding', () => {
    for (const f of files) {
      const p = join(site, f);
      if (!existsSync(p)) continue;
      const s = readFileSync(p, 'utf8');
      expect(s.includes('�'), `${f} contains U+FFFD`).toBe(false);
      // latin-1 double-encoding artifacts of UTF-8 Spanish (Ã© Ã± Ã¡ â€œ Â¿)
      expect(/Ã[©±¡©]|Â[¿¡]|â€”|Ã¨/.test(s), `${f} looks double-encoded`).toBe(false);
    }
  });

  it('S10 Spanish copy renders: key strings present in both locales', () => {
    const dash = readFileSync(join(site, 'dashboard/app.js'), 'utf8');
    for (const needle of ['Semana', 'acompa', 'contrase', 'Día', 'Próximas', '¿']) {
      expect(dash.includes(needle), `dashboard missing ${needle}`).toBe(true);
    }
    const landing = readFileSync(join(site, 'index.html'), 'utf8');
    for (const needle of ['Acompa', 'acompa', 'Crea', 'plan de 28']) {
      expect(landing.includes(needle), `landing missing ${needle}`).toBe(true);
    }
  });

  it('S10 documents declare UTF-8', () => {
    for (const f of ['index.html', 'dashboard/index.html', 'manage/index.html']) {
      const p = join(site, f);
      if (!existsSync(p)) continue;
      const head = readFileSync(p, 'utf8').slice(0, 2000).toLowerCase();
      expect(head.includes('charset'), `${f} missing charset`).toBe(true);
    }
  });
});
