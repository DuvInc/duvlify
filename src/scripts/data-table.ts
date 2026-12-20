/**
 * Sorting and export for <DataTable>. The table is the build's own Markdown
 * table, with a button already in each heading: this wires them and the two actions.
 */
import { columnNumbers } from '../lib/column-numbers';
import { $, $$, confirmCopy, copyText } from './dom';

const words = (cell: Element | undefined) => (cell?.textContent ?? '').replace(/\s+/g, ' ').trim();

const csvCell = (value: string) => (/[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);

export function initDataTables() {
  $$('[data-table]').forEach(figure => {
    const table = $<HTMLTableElement>('table', figure);
    const body = table?.tBodies[0];
    if (!table || !body) return;
    const original = [...body.rows];
    const headings = [...(table.tHead?.rows[0]?.cells ?? [])];

    if (figure.hasAttribute('data-table-sort')) {
      headings.forEach((heading, column) => {
        const button = $('.data-table-sort', heading);
        if (!button) return;
        const cells = original.map(row => words(row.cells[column]));
        const values = columnNumbers(cells, figure.dataset.tableSort);
        button.addEventListener('click', () => {
          /* Numbers open on the largest, words on A; the third press restores
             the author's order. */
          const order = values ? ['descending', 'ascending'] : ['ascending', 'descending'];
          const next = order[order.indexOf(heading.getAttribute('aria-sort') ?? '') + 1];
          headings.forEach(other => other.removeAttribute('aria-sort'));
          if (!next) return body.append(...original);
          heading.setAttribute('aria-sort', next);
          const sign = next === 'ascending' ? 1 : -1;
          const sorted = original.map((row, index) => ({ row, index })).sort((a, b) => {
            if (!values) return sign * cells[a.index].localeCompare(cells[b.index], undefined, { numeric: true });
            const [left, right] = [values[a.index], values[b.index]];
            if (left === undefined || right === undefined) return Number(left === undefined) - Number(right === undefined);
            return sign * (left - right);
          });
          body.append(...sorted.map(({ row }) => row));
        });
      });
    }

    const actions = $('.data-table-actions', figure);
    if (!actions) return;
    const rows = () => [headings, ...[...body.rows].map(row => [...row.cells])].map(row => row.map(words));
    $('[data-table-copy]', actions)?.addEventListener('click', async event => {
      const button = event.currentTarget as HTMLElement;
      /* Tabs, which a spreadsheet takes as cells. */
      if (await copyText(rows().map(row => row.join('\t')).join('\n'))) confirmCopy(button);
    });
    $('[data-table-download]', actions)?.addEventListener('click', event => {
      const name = (event.currentTarget as HTMLElement).dataset.tableDownload || 'table';
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([rows().map(row => row.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
      link.download = `${name}.csv`;
      link.click();
      confirmCopy(event.currentTarget as HTMLElement);
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    });
  });
}
