import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { basePath } from '../src/docs.config.ts';

/* A link to a section that does not exist opens the page at its top, and nothing says so. */
const dist = join(import.meta.dirname, '../dist');
const base = basePath ?? '';

test('every link to a section finds it on the page it opens', () => {
  const pages = readdirSync(dist, { recursive: true }).map(String).filter(file => file.endsWith('.html'));
  const html = new Map(pages.map(file => [`/${file}`.replace(/(\/index)?\.html$/, ''), readFileSync(join(dist, file), 'utf8')]));
  const lost = [];
  for (const [page, text] of html) {
    for (const [, href] of text.matchAll(/<a\b[^>]*?\shref="([^"]*#[^"]+)"/g)) {
      const [to, hash] = href.split('#');
      if (to && !(to === base || to.startsWith(`${base}/`))) continue;
      const target = html.get(to ? to.slice(base.length).replace(/\/$/, '') : page);
      const id = decodeURIComponent(hash).replaceAll('&#38;', '&');
      if (target && !target.includes(` id="${id}"`)) lost.push(`${page || '/'}: ${href}`);
    }
  }
  assert.deepEqual([...new Set(lost)], []);
});
