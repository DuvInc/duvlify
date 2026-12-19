import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';

import { canonicalUrlFor } from '../worker/canonical-url.ts';

const go = (href, method, basePath) => canonicalUrlFor(new URL(href), method, basePath);

test('plain http goes to https with a permanent redirect', () => {
  assert.deepEqual(go('http://docs.example.com/guides/setup?x=1'), { location: 'https://docs.example.com/guides/setup?x=1', status: 301 });
});

test('a trailing slash is dropped, the query kept', () => {
  assert.deepEqual(go('https://docs.example.com/guides/setup/?a=b'), { location: 'https://docs.example.com/guides/setup?a=b', status: 301 });
});

test('http and a trailing slash are fixed in one hop', () => {
  assert.deepEqual(go('http://docs.example.com/a/b//'), { location: 'https://docs.example.com/a/b', status: 301 });
});

test('a path that starts with // becomes a path of this site', () => {
  assert.deepEqual(go('https://docs.example.com//evil.example/guides'), { location: 'https://docs.example.com/evil.example/guides', status: 301 });
  assert.deepEqual(go('https://docs.example.com//'), { location: 'https://docs.example.com/', status: 301 });
});

test('the root, a canonical URL and local development are left alone', () => {
  assert.equal(go('https://docs.example.com/'), null);
  assert.equal(go('https://docs.example.com/a/b'), null);
  assert.deepEqual(go('http://127.0.0.1:8791/a/'), { location: 'http://127.0.0.1:8791/a', status: 301 });
  assert.equal(go('http://localhost:8791/a'), null);
  assert.equal(go('http://docs.localhost/a'), null);
});

test('a request that is not a page read keeps its method and its path', () => {
  assert.equal(go('https://docs.example.com/mcp/', 'POST'), null);
  assert.deepEqual(go('http://docs.example.com/mcp', 'POST'), { location: 'https://docs.example.com/mcp', status: 308 });
  assert.equal(go('https://docs.example.com/mcp/'), null);
  assert.equal(go('https://docs.example.com/api/docs/search/'), null);
  assert.equal(go('https://docs.example.com/.well-known/'), null);
});

test('on a subpath, the machine paths are recognised under the base', () => {
  assert.equal(go('https://example.com/docs/mcp/', 'GET', '/docs'), null);
  assert.deepEqual(go('https://example.com/docs/guides/', 'GET', '/docs'), { location: 'https://example.com/docs/guides', status: 301 });
  assert.deepEqual(go('https://example.com/docs/', 'GET', '/docs'), { location: 'https://example.com/docs', status: 301 });
});

test('with a route, wrangler dev forwards https, so the canonical redirect cannot loop locally', () => {
  /* With a route, `wrangler dev` hands the Worker the route's host over http and
     rewrites redirects back to localhost: every request went to https, and the
     rewritten redirect pointed at itself (the agent suites of five sites on this
     engine, 2026-12-04). `"dev": { "upstream_protocol": "https" }` avoids it. */
  const config = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
  if (!/"routes"\s*:/.test(config)) return;
  assert.match(config, /"upstream_protocol"\s*:\s*"https"/);
});
