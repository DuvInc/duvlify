/** What `<Chart>` works out from its table before it draws anything. */
import { cellNumber, columnNumbers } from './column-numbers.ts';

export const CHART_TYPES = ['bars', 'columns', 'line', 'share'] as const;
export type ChartType = (typeof CHART_TYPES)[number];

export interface ChartSeries { name: string; cells: string[]; values: number[] }
export interface ChartData { names: string[]; series: ChartSeries[]; before: string; after: string }

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", '#x27': "'", nbsp: ' ' };
const words = (html: string) => html
  .replace(/<[^>]+>/g, '')
  .replace(/&(#?\w+);/g, (whole, name: string) => ENTITIES[name] ?? whole)
  .replace(/\s+/g, ' ')
  .trim();

const LIMITS: Record<ChartType, { rows: [number, number]; series: number }> = {
  bars: { rows: [2, 12], series: 1 },
  columns: { rows: [2, 12], series: 1 },
  line: { rows: [3, 60], series: 4 },
  share: { rows: [2, 5], series: 1 },
};

/** Reads the rendered table. Every mistake is named, because a wrong chart looks right. */
export function chartData(html: string, type: ChartType, locale = 'en'): ChartData {
  const fail = (why: string): never => { throw new Error(`<Chart type="${type}"> ${why}`); };
  if (!CHART_TYPES.includes(type)) fail(`is not a chart: use ${CHART_TYPES.join(', ')}`);
  const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)]
    .map(([, row]) => [...row.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map(cell => words(cell[1])));
  const [head, ...body] = rows;
  if (!head || !body.length) return fail('needs a Markdown table: names in the first column, numbers in the next');

  const { rows: [least, most], series: limit } = LIMITS[type];
  if (body.length < least || body.length > most) fail(`takes ${least} to ${most} rows, not ${body.length}`);
  if (head.length < 2 || head.length - 1 > limit) fail(`takes ${limit === 1 ? 'one column' : `1 to ${limit} columns`} of numbers, not ${head.length - 1}`);

  const series = head.slice(1).map((name, index) => {
    const cells = body.map(row => row[index + 1] ?? '');
    const values = columnNumbers(cells, locale);
    if (!values || values.includes(undefined)) return fail(`needs a number with the same unit in every cell of "${name}"`);
    if (values.some(value => value! < 0)) fail(`draws from zero up, and "${name}" has a negative number`);
    return { name, cells, values: values as number[] };
  });
  const all = series.flatMap(({ values }) => values);
  if (!all.some(Boolean)) fail('has only zeros');
  const units = new Set(series.flatMap(({ cells }) => cells.map(cell => { const n = cellNumber(cell, locale)!; return `${n.before}|${n.after.trim()}`; })));
  if (units.size > 1) fail('has two units: draw two charts');
  if (type === 'share') {
    const sum = all.reduce((total, value) => total + value, 0);
    if (Math.abs(sum - 100) > 0.5) fail(`has parts that add up to ${Number(sum.toFixed(2))}, not 100`);
  }
  const { before, after } = cellNumber(series[0].cells[0], locale)!;
  return { names: body.map(row => row[0]), series, before, after };
}

const HUES = { orange: 21, purple: 271, green: 142, blue: 221 } as const;
export type LineHue = keyof typeof HUES;

/**
 * The colours of the second, third and fourth lines. The first wears the
 * site's accent, so the others are the hues farthest from it: next to a red
 * accent, an orange line reads as the same line. A grey accent has no hue.
 */
export function lineHues(accent: string): LineHue[] {
  const parts = accent.match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i)?.slice(1).map(part => Number.parseInt(part, 16));
  const names = Object.keys(HUES) as LineHue[];
  if (!parts) return names.slice(0, 3);
  const [r, g, b] = parts;
  const most = Math.max(r, g, b);
  const spread = most - Math.min(r, g, b);
  if (spread < 24) return names.slice(0, 3);
  const turn = most === r ? (g - b) / spread : most === g ? 2 + (b - r) / spread : 4 + (r - g) / spread;
  const away = (name: LineHue) => {
    const gap = Math.abs(HUES[name] - ((turn * 60 + 360) % 360));
    return Math.min(gap, 360 - gap);
  };
  return names.sort((one, other) => away(other) - away(one)).slice(0, 3);
}

/** The top of the scale: the first round number at or above the highest value. */
export function chartTop(highest: number): number {
  const unit = 10 ** Math.floor(Math.log10(highest));
  return Number(([1, 2, 3, 4, 5, 6, 8, 10].find(step => step * unit >= highest - unit * 1e-9)! * unit).toPrecision(12));
}

/** Heights for labels at the end of lines, `gap` apart at least, inside 0 to 100. */
export function spreadLabels(heights: number[], gap: number): number[] {
  const order = heights.map((height, index) => ({ height, index })).sort((a, b) => a.height - b.height);
  let last = -Infinity;
  for (const item of order) last = item.height = Math.max(item.height, last + gap);
  let limit = 100;
  for (const item of order.reverse()) { item.height = Math.min(item.height, limit); limit = item.height - gap; }
  const placed: number[] = [];
  for (const { height, index } of order) placed[index] = height;
  return placed;
}
