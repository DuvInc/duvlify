import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cellNumber, columnNumbers } from '../src/lib/column-numbers.ts';
import { chartData, chartTop, lineHues, spreadLabels } from '../src/lib/chart.ts';

const table = (...rows) => `<table>${rows.map((row, i) => `<tr>${row.map(cell => (i ? `<td>${cell}</td>` : `<th style="x">${cell}</th>`)).join('')}</tr>`).join('')}</table>`;

test('a cell reads as a number in the language of the site', () => {
  const read = {
    en: [['$1,200.50', 1200.5], ['88.7%', 88.7], ['2,5 L', 2.5], ['1,234 L', 1234], ['1 200', 1200], ['30 s', 30], ['-4', -4], ['14.0×', 14], ['1,200,000', 1200000], ['1.234,56', null], ['3 of 4', null], ['', null]],
    fr: [['2,5 L', 2.5], ['1,234 L', 1.234], ['1 234,56 €', 1234.56], ['88.7 %', 88.7], ['1 200 000', 1200000]],
    de: [['1.234,56 €', 1234.56], ['1.234', 1234], ['2,5', 2.5], ['1,234.56', null]],
  };
  for (const [locale, cells] of Object.entries(read)) for (const [cell, value] of cells) {
    assert.equal(cellNumber(cell, locale)?.value ?? null, value, `${locale}: ${cell}`);
  }
  assert.deepEqual(columnNumbers(['30 s', 'n/a', '5 s']), [30, undefined, 5]);
  assert.equal(columnNumbers(['900 KB', '1.2 MB']), null);
});

test('a chart refuses a table it would draw wrong', () => {
  const bars = (...values) => () => chartData(table(['Page', 'Weight'], ...values.map((value, i) => [`p${i}`, value])), 'bars');
  assert.equal(bars('7 KB', '9 KB')().series[0].values[1], 9);
  assert.throws(bars('7 KB', '9 MB'), /same unit/);
  assert.throws(bars('7 KB', ''), /same unit/);
  assert.throws(bars('-7', '9'), /negative/);
  assert.throws(bars('0', '0'), /only zeros/);
  assert.throws(bars('7'), /2 to 12 rows/);
  assert.throws(() => chartData('<p>words</p>', 'bars'), /Markdown table/);
  assert.throws(() => chartData(table(['a', 'b'], ['x', '40%'], ['y', '50%']), 'share'), /add up to 90/);
  assert.throws(() => chartData(table(['a', 'b', 'c'], ['x', '4%', '1 s'], ['y', '5%', '1 s'], ['z', '5%', '1 s']), 'line'), /two units/);
  assert.equal(chartData(table(['a', 'b'], ['R&amp;D', '4'], ['y', '5']), 'bars').names[0], 'R&D');
});

test('the scale ends on a round number, and labels never touch or leave the plot', () => {
  for (const [highest, top] of [[172, 200], [100, 100], [0.3, 0.3], [7, 8], [1001, 2000], [88.7, 100]]) assert.equal(chartTop(highest), top);
  for (const heights of [[50, 50, 50], [98, 99, 100], [0, 1, 2], [90, 10]]) {
    const placed = spreadLabels(heights, 11).sort((a, b) => a - b);
    placed.forEach((at, i) => assert.ok(at <= 100 && at >= 0 && (!i || at - placed[i - 1] >= 10.99), `${heights} → ${placed}`));
  }
});

test('the lines of a chart stay apart from the accent of the site', () => {
  assert.deepEqual(lineHues('#000000'), ['orange', 'purple', 'green']);
  assert.deepEqual(lineHues('var(--brand)'), ['orange', 'purple', 'green']);
  assert.deepEqual(lineHues('#BF4322'), ['blue', 'green', 'purple']);
  assert.equal(lineHues('#0E5A3A').includes('green'), false);
  assert.equal(lineHues('#0f62fe').includes('blue'), false);
});
