/**
 * <Chart type="line">: the numbers of the date under the pointer. They come
 * from the table under the chart, which says the same to a keyboard.
 */
import { $, $$ } from './dom';

export function initCharts() {
  $$('[data-chart="line"]').forEach(figure => {
    const plot = $('.chart-plot', figure);
    const table = $<HTMLTableElement>('.chart-data table', figure);
    if (!plot || !table?.tHead || !table.tBodies[0]) return;
    const words = (row: HTMLTableRowElement) => [...row.cells].map(cell => cell.textContent?.trim() ?? '');
    const [, ...series] = words(table.tHead.rows[0]);
    const rows = [...table.tBodies[0].rows].map(words);

    const cursor = document.createElement('span');
    const read = document.createElement('div');
    cursor.className = 'chart-cursor';
    read.className = 'chart-read';
    let shown = -1;

    const show = (event: PointerEvent) => {
      const box = plot.getBoundingClientRect();
      const part = Math.min(Math.max((event.clientX - box.left) / box.width, 0), 1);
      const index = Math.round(part * (rows.length - 1));
      if (index === shown) return;
      shown = index;
      const [date, ...values] = rows[index];
      const title = document.createElement('strong');
      title.textContent = date;
      read.replaceChildren(title, ...values.map((value, at) => {
        const line = document.createElement('span');
        const number = document.createElement('b');
        number.textContent = value;
        line.append(series[at], number);
        return line;
      }));
      if (!cursor.isConnected) plot.append(cursor, read);
      const left = (index / (rows.length - 1)) * box.width;
      cursor.style.left = `${left}px`;
      /* Centred over its line, inside the figure. Under the page's header, it
         moves into the plot, beside the line. */
      const frame = figure.getBoundingClientRect();
      const width = read.offsetWidth;
      const header = Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      const inside = box.top - read.offsetHeight - 6 < header;
      const wanted = !inside ? left - width / 2 : left > box.width / 2 ? left - width - 12 : left + 12;
      const least = frame.left - box.left + 8;
      read.classList.toggle('inside', inside);
      read.style.top = inside ? `${Math.max(8, header - box.top)}px` : '';
      read.style.left = `${Math.max(least, Math.min(wanted, frame.right - box.left - width - 8))}px`;
    };
    const hide = () => { shown = -1; cursor.remove(); read.remove(); };
    plot.addEventListener('pointermove', show);
    plot.addEventListener('pointerdown', show);
    plot.addEventListener('pointerleave', event => { if (event.pointerType === 'mouse') hide(); });
    document.addEventListener('pointerdown', event => { if (shown >= 0 && !plot.contains(event.target as Node)) hide(); });
  });
}
