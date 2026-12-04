import assert from 'node:assert/strict';
import test from 'node:test';

import { fusePages } from '../worker/agent/fusion.ts';

test('a page both rankings return comes first', () => {
  assert.deepEqual(fusePages(['a', 'b', 'c'], ['x', 'b', 'a']).slice(0, 2).sort(), ['a', 'b']);
});

test('a page only one ranking finds still shows', () => {
  assert.deepEqual(fusePages([], ['airtable', 'other']), ['airtable', 'other']);
  assert.deepEqual(fusePages(['semantic-only'], []), ['semantic-only']);
});

test('the top of a list counts for more than its tail', () => {
  const fused = fusePages(['top', 'p2', 'p3', 'p4'], ['q1', 'q2', 'q3', 'top2']);
  assert.ok(fused.indexOf('top') < fused.indexOf('p4'));
});
