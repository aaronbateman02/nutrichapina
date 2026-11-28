// Startup smoke test for the customer dashboard (first paint, demo mode).
// Usage: `node startup.smoke.cjs` (exit 0 = page boots with zero startup errors).
const fs = require('fs');
const path = require('path');

const store = {};
global.window = {};
global.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
};
global.navigator = { language: 'en-US', clipboard: { writeText: async () => {} } };
let rendered = '';
const appEl = { set innerHTML(v) { rendered = String(v); } };
global.document = {
  documentElement: {},
  getElementById: (id) => (id === 'app' ? appEl : null),
  addEventListener() {},
  createElement: () => ({ style: {}, setAttribute() {}, append() {}, remove() {}, select() {} }),
  querySelectorAll: () => [],
  querySelector: () => null,
  body: { append() {}, style: {} },
};
global.fetch = async () => { throw new Error('offline'); };
global.window.scrollTo = () => {};

const src = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
eval(src);

const assert = require('assert');
assert.ok(rendered.length > 5000, 'first paint rendered almost nothing');
assert.ok(rendered.includes('Nutri Chapina'), 'brand missing from first paint');
console.log(`SMOKE OK: first paint rendered ${rendered.length} chars with zero startup errors`);
