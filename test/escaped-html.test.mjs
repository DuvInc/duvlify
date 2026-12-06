import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';

/**
 * No HTML tag escaped into the text of a page.
 *
 * `&lt;a href="...">Learn more&lt;/a>` renders as the raw tag, URL included, in
 * the middle of a sentence. Two of them came from an import into the Softr docs changelog
 * (2026-12-06): readers saw the code, and the long URL widened the page on a
 * phone. Write a Markdown link instead: `[Learn more](/some/page)`.
 */

const ROOT = path.resolve(import.meta.dirname, '..');
/* A tag with attributes, or a closing tag left half escaped (`&lt;/a>`). Naming a tag
   on purpose (`an HTML &lt;a&gt; tag`) stays allowed. */
const ESCAPED_TAG = /&lt;[a-z]+\s+[a-z-]+=|&lt;\/[a-z]+>/i;

function walk(dir) {
  const full = path.join(ROOT, dir);
  if (!existsSync(full)) return [];
  return readdirSync(full, { withFileTypes: true }).flatMap(item => {
    const rel = path.join(dir, item.name);
    if (item.isDirectory()) return walk(rel);
    return /\.mdx?$/.test(item.name) ? [rel] : [];
  });
}

test('no page shows an escaped HTML tag as text', () => {
  const found = [];
  for (const file of walk('content')) {
    readFileSync(path.join(ROOT, file), 'utf8').split('\n').forEach((line, i) => {
      if (ESCAPED_TAG.test(line)) found.push(`${file}:${i + 1}: ${line.trim().slice(0, 100)}`);
    });
  }
  assert.deepEqual(found, [], `Write a Markdown link or the element itself:\n${found.join('\n')}`);
});
