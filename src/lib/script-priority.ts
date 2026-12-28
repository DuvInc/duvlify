/**
 * Asks the browser to fetch the page's JavaScript after what paints it, and in
 * one wave.
 *
 * Every script Astro emits is `type="module"`, so none of them blocks
 * rendering: they run once the document is parsed. But Chrome still fetches
 * them at High priority, alongside the stylesheet, the font and the opening
 * image, and on a slow phone connection they share the same bandwidth. The
 * text of the page then waits for bytes it does not need yet.
 *
 * `fetchpriority="low"` changes the order of downloads and nothing else: the
 * scripts still run, in the same order, as soon as they arrive. Measured on
 * the homepage under Lighthouse's mobile throttling: first paint 1.37s → 1.14s.
 *
 * Astro has no option for this attribute on the scripts it bundles, so it is
 * added to the built HTML. A script that already sets a priority is left as
 * written, and so is an inline script, which has nothing to fetch.
 *
 * One wave, because the bundler puts what two scripts share in files of their
 * own, and a browser learns of those only once it has read the scripts: one more
 * round trip before search, tabs and copy buttons answer. `modulepreload` names
 * them in the page, at the same low priority.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';

const MODULE_SCRIPT = /<script type="module"(?![^>]*\bfetchpriority=)(?=[^>]*\bsrc=)/g;

function htmlFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(item => {
    const full = path.join(dir, item.name);
    if (item.isDirectory()) return htmlFiles(full);
    return item.name.endsWith('.html') ? [full] : [];
  });
}

export const lowerScriptPriority = (html: string) =>
  html.replace(MODULE_SCRIPT, '<script type="module" fetchpriority="low"');

const MODULE_SOURCE = /<script type="module"[^>]*\bsrc="([^"]+\.js)"/g;
const STATIC_IMPORT = /\bimport\s*(?:[\w$*{}\s,]+\bfrom\s*)?["']\.\/([\w.$-]+\.js)["']/g;

/** The files a built script imports before it can run, by name. */
export const staticImports = (code: string) => [...code.matchAll(STATIC_IMPORT)].map(match => match[1]);

/** `read` gives the code of a built script from its URL, or null when it is not one of ours. */
export function preloadImports(html: string, read: (src: string) => string | null) {
  const listed = new Set([...html.matchAll(MODULE_SOURCE)].map(match => match[1]));
  const wanted: string[] = [];
  const visit = (src: string) => {
    for (const name of staticImports(read(src) ?? '')) {
      const url = src.slice(0, src.lastIndexOf('/') + 1) + name;
      if (listed.has(url)) continue;
      listed.add(url);
      wanted.push(url);
      visit(url);
    }
  };
  for (const src of [...listed]) visit(src);
  if (!wanted.length) return html;
  const links = wanted.map(url => `<link rel="modulepreload" fetchpriority="low" href="${url}">`).join('');
  return html.replace(/<script type="module"/, `${links}<script type="module"`);
}

export function lowPriorityScripts(): AstroIntegration {
  return {
    name: 'low-priority-scripts',
    hooks: {
      'astro:build:done': ({ dir }) => {
        const root = fileURLToPath(dir);
        const code = new Map<string, string | null>();
        /* By name: `/_astro/` is where it is on disk whatever the site's base path. */
        const read = (src: string) => {
          const name = src.match(/\/_astro\/([^/]+\.js)$/)?.[1];
          if (!name) return null;
          if (!code.has(name)) {
            const file = path.join(root, '_astro', name);
            code.set(name, existsSync(file) ? readFileSync(file, 'utf8') : null);
          }
          return code.get(name)!;
        };
        for (const file of htmlFiles(root)) {
          const html = readFileSync(file, 'utf8');
          const lowered = preloadImports(lowerScriptPriority(html), read);
          if (lowered !== html) writeFileSync(file, lowered);
        }
      },
    },
  };
}
