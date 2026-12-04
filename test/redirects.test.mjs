import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';

import { createRedirectResolver } from '../worker/redirects.ts';
import { assertRedirectTargets } from '../scripts/check-redirects.mjs';

test('a redirect to a section lands on it, and its Markdown twin on the page', () => {
  const resolve = createRedirectResolver({ '/old': '/guides/deployment#on-cloudflare' }, '/docs');
  assert.equal(resolve('/old', '?a=1'), '/docs/guides/deployment?a=1#on-cloudflare');
  assert.equal(resolve('/old.md', ''), '/docs/guides/deployment.md');
});

test('a section that is not a heading id fails at start-up', () => {
  assert.throws(() => createRedirectResolver({ '/old': '/page#Not An Id' }, ''), /Invalid redirect section/);
  assert.throws(() => createRedirectResolver({ '/old': '/old#intro' }, ''), /must point directly/);
});

test('the build refuses a section the target page does not have', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'redirects-'));
  mkdirSync(path.join(dir, 'guide'));
  writeFileSync(path.join(dir, 'guide', 'index.html'), '<h2 id="setup">Setup</h2>');
  const directory = pathToFileURL(`${dir}/`);
  assert.doesNotThrow(() => assertRedirectTargets({ '/old': '/guide#setup' }, directory));
  assert.throws(() => assertRedirectTargets({ '/old': '/guide#missing' }, directory), /missing section "#missing"/);
  assert.throws(() => assertRedirectTargets({ '/old': '/nowhere#setup' }, directory), /missing page "\/nowhere"/);
  assert.throws(() => assertRedirectTargets({ '/old': '/guide#' }, directory), /empty "#"/);
  assert.throws(() => assertRedirectTargets({ '/guide': '/guide#setup' }, directory), /also a published page/);
});
