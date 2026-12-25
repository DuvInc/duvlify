import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { contrastRatio, textOn } from '../src/lib/contrast.ts';
import { placePages } from '../src/lib/place-pages.ts';

const tabs = [
  { label: 'Docs', groups: [{ label: 'Start', pages: ['start', 'guides/a'] }, { label: 'Guides', pages: ['guides/b'] }] },
  { label: 'API', groups: [{ label: 'Endpoints', pages: ['api/list'] }] },
];
const place = (files, config = tabs) => {
  const { menu, notes } = placePages(config, files, id => files.includes(id));
  return { menu: menu.map(tab => tab.groups.map(group => group.pages)), notes };
};
const all = ['start', 'guides/a', 'guides/b', 'api/list'];

test('a complete menu is left as it is', () => {
  const before = structuredClone(tabs);
  assert.deepEqual(place(all), { menu: [[['start', 'guides/a'], ['guides/b']], [['api/list']]], notes: [] });
  place([...all, 'guides/new']);
  assert.deepEqual(tabs, before, 'the config must not be changed in place');
});

test('a new page joins the last group of its folder, or of the nearest folder above', () => {
  const { menu, notes } = place([...all, 'guides/new', 'guides/deep/er', 'elsewhere/x']);
  assert.deepEqual(menu, [[['start', 'guides/a', 'elsewhere/x'], ['guides/b', 'guides/new', 'guides/deep/er']], [['api/list']]]);
  assert.equal(notes.length, 3);
});

test('a deleted page leaves the menu, with the tab it empties', () => {
  const { menu, notes } = place(['start', 'guides/a', 'guides/b']);
  assert.deepEqual(menu, [[['start', 'guides/a'], ['guides/b']]]);
  assert.match(notes[0], /api\/list/);
});

test('a typo in the config loses no page', () => {
  const { menu, notes } = place(['start', 'guides/a', 'guides/b', 'api/lists']);
  assert.ok(menu.flat(2).includes('api/lists'));
  assert.equal(notes.length, 2);
});

test('a site whose pages were all replaced still gets a menu', () => {
  assert.deepEqual(place(['welcome', 'help/one']).menu, [[['welcome', 'help/one']]]);
});

test('a tab declared with no pages stays, so the build can refuse it', () => {
  assert.equal(placePages([...tabs, { label: 'Empty', groups: [{ label: 'E', pages: [] }] }], all, id => all.includes(id)).menu.length, 3);
});

test('text on a solid fill can always be read', () => {
  assert.equal(textOn('#e5e5e5', '#000000'), '#000000', 'a brand colour that reads is kept');
  for (const [fill, brand] of [['#f5763c', '#c2410c'], ['#4cc187', '#0e5a3a'], ['#78a9ff', '#0f62fe'], ['#fd47a3', '#c90065'], ['#1f3a8a', '#1e293b'], ['#777777', '#888888']]) {
    assert.ok(contrastRatio(textOn(fill, brand), fill) >= 4.2, `${brand} on ${fill}`);
  }
  assert.equal(textOn('var(--x)', '#123456'), '#123456', 'a fill that cannot be measured keeps the brand colour');
});

/* "No results for x": the word took the block of a result's title, and the sentence broke in three. */
test('the searched word stays inside the sentence of an empty search', () => {
  const css = readFileSync(new URL('../src/styles/shell.css', import.meta.url), 'utf8');
  assert.match(css, /\.search-content \.search-empty strong \{[^}]*display: inline/);
});
