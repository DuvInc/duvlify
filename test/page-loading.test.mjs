import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { preloadImports, staticImports } from '../src/lib/script-priority.ts';

const DIST = path.resolve(import.meta.dirname, '..', 'dist');
const pages = () => readdirSync(DIST, { recursive: true }).filter(file => file.endsWith('.html')).map(file => path.join(DIST, file));

test('the files a script needs before it runs are found, the ones it may load later are not', () => {
  assert.deepEqual(staticImports('import{a as b,t}from"./shared.A1.js";import"./side.B2.js";const x=()=>import("./later.C3.js");'), ['shared.A1.js', 'side.B2.js']);
  assert.deepEqual(staticImports('import * as z from "./all.D4.js";import e,{f}from\'./both.E5.js\';'), ['all.D4.js', 'both.E5.js']);
});

test('a page names every shared file once, the ones behind other shared files included', () => {
  const files = {
    '/docs/_astro/page.js': 'import{a}from"./one.js";import{b}from"./layout.js";',
    '/docs/_astro/layout.js': 'import{a}from"./one.js";',
    '/docs/_astro/one.js': 'import{c}from"./two.js";',
    '/docs/_astro/two.js': 'import{a}from"./one.js";',
  };
  const html = '<script type="module" fetchpriority="low" src="/docs/_astro/page.js"></script><script type="module" src="/docs/_astro/layout.js"></script>';
  const named = [...preloadImports(html, src => files[src] ?? null).matchAll(/<link rel="modulepreload"[^>]*href="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(named, ['/docs/_astro/one.js', '/docs/_astro/two.js']);
});

test('a page whose scripts share nothing is left as it was', () => {
  const html = '<p>text</p><script type="module" src="/_astro/alone.js"></script>';
  assert.equal(preloadImports(html, () => 'console.log(1)'), html);
  assert.equal(preloadImports('<p>no script</p>', () => null), '<p>no script</p>');
});

test('every built page asks for all its scripts at once, and each file it names exists', t => {
  if (!existsSync(DIST)) return t.skip('nothing built');
  for (const file of pages()) {
    const html = readFileSync(file, 'utf8');
    const named = [...html.matchAll(/(?:<link rel="modulepreload"[^>]*href|<script type="module"[^>]*src)="([^"]+)"/g)].map(match => path.basename(match[1]));
    assert.equal(new Set(named).size, named.length, `${file} names a script twice`);
    for (const name of named) {
      const script = path.join(DIST, '_astro', name);
      assert.ok(existsSync(script), `${file} names ${name}, which is not built`);
      for (const needed of staticImports(readFileSync(script, 'utf8'))) {
        assert.ok(named.includes(needed), `${file}: ${needed} is found only after ${name} is read`);
      }
    }
  }
});

test('a link kept out of the browser prerender is kept out of ours too', () => {
  const read = file => readFileSync(path.resolve(DIST, '..', 'src', file), 'utf8');
  for (const file of ['components/SpeculationRules.astro', 'scripts/prefetch.ts']) {
    assert.match(read(file), /import \{[^}]*\bNOT_AHEAD\b[^}]*\} from '\.\.\/lib\/page-links'/, `${file} keeps a list of its own`);
  }
});

test('one thing loads a page ahead: Astro does not do it beside us', t => {
  if (!existsSync(DIST)) return t.skip('nothing built');
  const scripts = path.join(DIST, '_astro');
  const theirs = readdirSync(scripts).filter(name => name.endsWith('.js') && readFileSync(path.join(scripts, name), 'utf8').includes('astroPrefetch'));
  assert.deepEqual(theirs, []);
});
