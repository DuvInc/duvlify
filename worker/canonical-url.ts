/**
 * The one public address of a page: https, and no trailing slash.
 *
 * Cloudflare's own trailing-slash redirect (`html_handling: drop-trailing-slash`
 * in wrangler.jsonc) is a 307, a temporary redirect, where a 301 tells search
 * engines the slash form is not a separate page. And a custom hostname under
 * Cloudflare for SaaS gets no "Always Use HTTPS" from the zone: plain
 * `http://docs.softr.io/x` answered 200 (2026-11-02).
 *
 * Done in the Worker, so it applies to this site only, whatever the zone does.
 * Local development keeps http. Paths that answer clients rather than browsers
 * (the MCP endpoint, the HTTP API, `.well-known`) keep their slash: a redirect
 * there can break a client.
 *
 * Returns the URL to redirect to, or null when the request is already canonical.
 */
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\]|.+\.localhost)$/;

/** Paths that answer clients, not browsers, relative to the base path. */
const MACHINE = /^\/(mcp|api|\.well-known)(\/|$)/;

export function canonicalUrlFor(
  url: URL,
  method = 'GET',
  basePath = '',
): { location: string; status: 301 | 308 } | null {
  const target = new URL(url.href);
  const safe = method === 'GET' || method === 'HEAD';
  if (target.protocol === 'http:' && !LOCAL.test(target.hostname)) target.protocol = 'https:';
  /* `//host/page` is a path here, and another site once something resolves it as
     a URL: the canonical header of the Markdown named that site (2026-12-19). */
  if (safe && target.pathname.startsWith('//')) target.pathname = target.pathname.replace(/^\/+/, '/');
  const inside = basePath && target.pathname.startsWith(`${basePath}/`) ? target.pathname.slice(basePath.length) : target.pathname;
  if (safe && target.pathname !== '/' && target.pathname.endsWith('/') && !MACHINE.test(inside)) {
    target.pathname = target.pathname.replace(/\/+$/, '') || '/';
  }
  if (target.href === url.href) return null;
  /* 301 for a page read; 308 keeps the method of anything else (a POST to the MCP endpoint). */
  return { location: target.href, status: safe ? 301 : 308 };
}
