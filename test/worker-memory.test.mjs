import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { ASSET_DEADLINE_MS, readAsset, withDeadline } from '../worker/agent/deadline.ts';

/**
 * No read in flight is shared between requests.
 *
 * An isolate serves many requests, and a promise that does I/O belongs to the
 * request that started it. Kept in a module variable it is awaited by the
 * others; when the first visitor leaves before the answer, it never settles, and
 * every request that awaits it fails until the isolate is gone. Keep the value
 * once it is read, never the promise.
 */
const WORKER = path.resolve(import.meta.dirname, '..', 'worker');

/** Module-level variables whose declared type holds a promise. */
const sharedPromises = source =>
  [...source.matchAll(/^(?:export )?(?:let|const|var) (\w+)([^\n]*)/gm)]
    .filter(([, , rest]) => {
      const declared = /^\s*:\s*([^=]+)=/.exec(rest)?.[1] ?? '';
      const built = /=\s*new (?:Weak)?Map<(.*)>\s*\(/.exec(rest)?.[1] ?? '';
      return /\bPromise</.test(`${declared} ${built}`);
    })
    .map(match => match[1]);

test('the guard sees the shapes that fail in production', () => {
  assert.deepEqual(sharedPromises('let manifest: Promise<Manifest> | null = null;'), ['manifest']);
  assert.deepEqual(sharedPromises('const pages = new Map<string, Promise<string | null>>();'), ['pages']);
  assert.deepEqual(sharedPromises('const pages = new Map<string, string | null>();'), []);
  assert.deepEqual(sharedPromises('export const read = async (kv: Store): Promise<string> => kv.get();'), []);
});

test('the Worker keeps no read in flight in a module variable', () => {
  const files = readdirSync(WORKER, { recursive: true }).filter(file => file.endsWith('.ts'));
  assert.ok(files.length > 5, 'files read: did the folder move?');
  const found = files.flatMap(file => sharedPromises(readFileSync(path.join(WORKER, file), 'utf8')).map(name => `${file}: ${name}`));
  assert.deepEqual(found, []);
});

test('a slow answer is given up on, a quick one is returned, a failure is passed on', async () => {
  const after = (ms, value) => new Promise(resolve => setTimeout(resolve, ms, value));
  await assert.rejects(withDeadline(after(200, 'late'), 20), /no answer after 20 ms/);
  assert.equal(await withDeadline(after(1, 'quick'), 200), 'quick');
  await assert.rejects(withDeadline(Promise.reject(new Error('down')), 200), /down/);
});

test('a failure that arrives after the deadline is not an unhandled one', async () => {
  const unhandled = [];
  const note = error => unhandled.push(error);
  process.on('unhandledRejection', note);
  const failsLate = new Promise((_, reject) => setTimeout(reject, 30, new Error('too late')));
  await assert.rejects(withDeadline(failsLate, 5), /no answer/);
  await new Promise(resolve => setTimeout(resolve, 60));
  process.off('unhandledRejection', note);
  assert.deepEqual(unhandled, []);
});

test('every file the agent tools read has a deadline', () => {
  const agent = path.join(WORKER, 'agent');
  const reads = readdirSync(agent)
    .filter(file => file.endsWith('.ts'))
    .flatMap(file => [...readFileSync(path.join(agent, file), 'utf8').matchAll(/ASSETS\.fetch\(/g)].map(() => file));
  assert.deepEqual(reads, ['deadline.ts'], 'read a file of the build through readAsset');
});

test('a file whose body never comes is given up on', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const env = { ASSETS: { fetch: async () => ({ text: () => new Promise(() => {}) }) } };
  const read = readAsset(env, 'https://docs.example', '/page.md', response => response.text());
  t.mock.timers.tick(ASSET_DEADLINE_MS);
  await assert.rejects(read, /no answer after 5000 ms/);
});
