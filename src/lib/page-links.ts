/**
 * Links that must not be loaded ahead of the click: files served beside the
 * pages (Markdown twins, feeds, specs, downloads), links that open a new tab,
 * and any link the author opted out with `data-no-prerender`, on itself or on
 * an ancestor.
 *
 * One selector for the two ways a page loads early, the browser's own
 * (components/SpeculationRules.astro) and ours (scripts/prefetch.ts), so a link
 * opted out of one is out of both.
 */
export const NOT_AHEAD =
  'a[href$=".md"], a[href$=".txt"], a[href$=".json"], a[href$=".xml"], a[href$=".yaml"], a[download], a[target="_blank"], a[rel~="nofollow"], [data-no-prerender], [data-no-prerender] a';
