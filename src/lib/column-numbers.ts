const SPACES = /[\u0020\u00a0\u202f]/g;

/**
 * A cell as a number and what surrounds it, or null: `$1,200.50`, `88.7%`, and
 * `1 234,5 Ko` on a French site. Only the language tells `1,234` the thousand
 * from `1,234` the decimal, so it settles every case another one could read
 * differently. `2,5` has a single reading, and is understood everywhere.
 */
export function cellNumber(cell: string, locale = 'en'): { value: number; before: string; after: string } | null {
  const found = cell.trim().match(/^([^\d\s.,-]*)\s*(-?)(\d(?:[\d.,\u0020\u00a0\u202f]*\d)?)(\s*[^\d\s]\D*)?$/);
  if (!found) return null;
  const [, before, sign, digits, after = ''] = found;
  const decimal = new Intl.NumberFormat(locale).formatToParts(0.5).find(part => part.type === 'decimal')?.value === ',' ? ',' : '.';
  const group = decimal === ',' ? '.' : ',';
  const grouped = new RegExp(`^\\d{1,3}(?:([\\${group}\\u0020\\u00a0\\u202f])\\d{3}(?:\\1\\d{3})*)(?:\\${decimal}\\d+)?$`);
  const plain = grouped.test(digits) ? digits.replace(SPACES, '').replaceAll(group, '')
    : new RegExp(`^\\d+(?:\\${decimal}\\d+)?$`).test(digits) || /^\d+[.,](?:\d{1,2}|\d{4,})$/.test(digits) ? digits
      : null;
  return plain === null ? null : { value: Number(sign + plain.replace(',', '.')), before, after };
}

/**
 * A table column as numbers, or null when it is not one. Every filled cell must
 * be a number, with the same unit: `900 KB` and `1.2 MB` would sort wrong, so
 * such a column sorts as text. An empty cell or `n/a` is a missing value.
 *
 * Shared by the build, which aligns and draws the column, and the page, which
 * sorts it.
 */
export function columnNumbers(cells: string[], locale = 'en'): (number | undefined)[] | null {
  const units = new Set<string>();
  const values = cells.map(cell => {
    if (!cell || /^n\/a$/i.test(cell)) return undefined;
    const number = cellNumber(cell, locale);
    if (!number) return Number.NaN;
    units.add(`${number.before}|${number.after.trim()}`);
    return number.value;
  });
  return units.size === 1 && !values.some(value => Number.isNaN(value)) ? values : null;
}
