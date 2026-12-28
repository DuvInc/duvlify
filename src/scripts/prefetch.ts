/**
 * Asks for a page as the reader reaches for its link, in browsers that do not
 * prerender: Safari and Firefox today.
 *
 * Chromium builds the page under the pointer (SpeculationRules.astro). Elsewhere
 * the dear part of a click is not the network: a page no one nearby has opened
 * lately has to be brought to that city first. Measured on six docs sites on
 * 2026-12-28, that first visit waits up to 0.3 s on a typical page and 0.7 s on
 * a slow one; the next one waits 0.03 s. Asking as the pointer settles, or as
 * the finger lands, puts that wait before the click: with a page 0.3 s away, a
 * tap in Safari shows it after 82 ms instead of 328.
 *
 * The answer itself is thrown away. Safari never opens a page from what `fetch`
 * loaded, whatever its cache headers (tested), so there is nothing to keep.
 */
import { site } from '../docs.config';
import { NOT_AHEAD } from '../lib/page-links';

/** The pointer rests this long before a link counts as wanted. */
const HOVER_MS = 60;

export function initPrefetch() {
  /* Once per page view is enough: what was brought close stays close. */
  const asked = new Set<string>();

  const prefetch = (link: HTMLAnchorElement) => {
    if (link.origin !== location.origin || link.matches(NOT_AHEAD)) return;
    if (site.basePath && link.pathname !== site.basePath && !link.pathname.startsWith(`${site.basePath}/`)) return;
    /* This page, or a section of it. */
    if (link.pathname === location.pathname) return;

    const url = link.origin + link.pathname + link.search;
    if (asked.has(url)) return;
    asked.add(url);
    fetch(url, { headers: { Accept: 'text/html' }, priority: 'low' }).catch(() => asked.delete(url));
  };

  const linkUnder = (event: Event) => (event.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href]') ?? null;

  let resting: number | undefined;
  document.addEventListener('pointerover', event => {
    if (event.pointerType !== 'mouse') return;
    clearTimeout(resting);
    const link = linkUnder(event);
    if (link) resting = window.setTimeout(() => prefetch(link), HOVER_MS);
  });
  /* Also how the pointer leaves the window. */
  document.addEventListener('pointerout', () => clearTimeout(resting));
  /* The keyboard rests on a link by focusing it. */
  document.addEventListener('focusin', event => {
    clearTimeout(resting);
    const link = linkUnder(event);
    if (link?.matches(':focus-visible')) resting = window.setTimeout(() => prefetch(link), HOVER_MS);
  });
  document.addEventListener('pointerdown', event => {
    const link = linkUnder(event);
    if (link && event.button === 0) prefetch(link);
  });
}
