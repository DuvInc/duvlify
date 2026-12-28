import { $$ } from './dom';

/**
 * A table wider than its card scrolls sideways. Safari gives no way to reach
 * such a box from the keyboard unless it can take the focus. Only the tables
 * that do scroll at this width get it: the others would be a stop for nothing.
 */
export function initTableScrollers() {
  const scrollers = $$('.table-scroll');
  if (!scrollers.length || !('ResizeObserver' in window)) return;
  const observer = new ResizeObserver(entries => {
    const wide = entries.map(({ target }) => target.scrollWidth > target.clientWidth);
    entries.forEach(({ target }, index) => {
      if (wide[index]) target.setAttribute('tabindex', '0');
      else target.removeAttribute('tabindex');
    });
  });
  scrollers.forEach(scroller => observer.observe(scroller));
}
