import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

/**
 * Every language icon a page can ask for exists in public/icons/languages/.
 *
 * src/lib/language-icon.ts builds `/icons/languages/<slug>.svg`. The slugs come from
 * the API reference samples (src/lib/openapi-reference.ts) and the code-group tabs
 * (src/scripts/tabs.ts). Three products shipped without the folder: every API page
 * requested bash.svg and got a 404, and the language picker drew no icon (2026-12-06).
 */

const ROOT = path.resolve(import.meta.dirname, '..');
const read = file => readFileSync(path.join(ROOT, file), 'utf8');

function slugs() {
  const found = new Set();
  for (const [, slug] of read('src/lib/openapi-reference.ts').matchAll(/\bicon:\s*'([a-z0-9-]+)'/g)) found.add(slug);
  const map = read('src/scripts/tabs.ts').match(/const languageIcons[^{]*\{([^}]*)\}/);
  assert.ok(map, 'src/scripts/tabs.ts no longer declares languageIcons: update this test');
  for (const [, slug] of map[1].matchAll(/:\s*'([a-z0-9-]+)'/g)) found.add(slug);
  return [...found].sort();
}

test('every language icon slug has its SVG', () => {
  const all = slugs();
  assert.ok(all.includes('bash'), `expected at least bash among the slugs, got ${all.join(', ')}`);
  const missing = all.filter(slug => !existsSync(path.join(ROOT, 'public/icons/languages', `${slug}.svg`)));
  assert.deepEqual(missing, [], `Missing in public/icons/languages/: ${missing.map(s => `${s}.svg`).join(', ')}`);
});
