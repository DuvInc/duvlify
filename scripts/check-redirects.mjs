import { existsSync, readFileSync, statSync } from 'node:fs';

/**
 * A permanent redirect to a typo is cached by browsers. Validate against the
 * actual build, which also excludes draft pages and respects homePageId.
 *
 * A target may end with `#section`, for a page merged into a section of
 * another: the section must be a heading id of that page.
 *
 * The source must not be a published page either. One of the two is dead: the
 * Worker answers the redirect, and the page stays listed in the sitemap, the
 * agent manifest, llms.txt and the search index, so agents follow a URL that
 * answers 301 (found on a 330-page site, 2026-11-06). Delete the page, or the
 * redirect.
 * @param {Readonly<Record<string, string>>} moves
 * @param {URL} directory
 */
export function assertRedirectTargets(moves, directory) {
  const builtFile = path => (path === '/' ? ['index.html'] : [`.${path}/index.html`, `.${path}.html`])
    .map(candidate => new URL(candidate, directory))
    .find(file => existsSync(file) && statSync(file).isFile());
  const ids = new Map();
  for (const [from, target] of Object.entries(moves)) {
    const hash = target.indexOf('#');
    const page = hash === -1 ? target : target.slice(0, hash);
    const section = hash === -1 ? '' : target.slice(hash + 1);
    if (hash !== -1 && !section) {
      throw new Error(`Redirect "${from}" ends with an empty "#". Name a heading of "${page}" or drop the "#".`);
    }
    const file = builtFile(page);
    if (!file) {
      throw new Error(`Redirect "${from}" points to missing page "${page}". Choose a page published in this build.`);
    }
    if (builtFile(from)) {
      throw new Error(`Redirect "${from}" is also a published page. Delete the page or the redirect: the page is listed everywhere and never reached.`);
    }
    if (!section) continue;
    if (!ids.has(file.href)) {
      ids.set(file.href, new Set([...readFileSync(file, 'utf8').matchAll(/\sid="([^"]+)"/g)].map(match => match[1])));
    }
    if (!ids.get(file.href).has(section)) {
      throw new Error(`Redirect "${from}" points to missing section "#${section}" of "${page}". Choose a heading of that page.`);
    }
  }
}
