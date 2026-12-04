/** A redirect target may end with a section: `/page#section`. Sections use heading ids. */
const SECTION = /^[a-z0-9][a-z0-9_-]*$/;

/** Split a redirect target into its page path and its optional section. */
export function splitRedirectTarget(target: string): { page: string; section: string } {
  const hash = target.indexOf('#');
  return hash === -1 ? { page: target, section: '' } : { page: target.slice(0, hash), section: target.slice(hash + 1) };
}

/** Compile permanent page moves once. Never accept an external destination. */
export function createRedirectResolver(moves: Readonly<Record<string, string>>, basePath: string) {
  for (const [from, to] of Object.entries(moves)) {
    const { page, section } = splitRedirectTarget(to);
    if (to.includes('#') && !SECTION.test(section)) {
      throw new Error(`Invalid redirect section in "${to}". Use a heading id: lowercase letters, digits and hyphens.`);
    }
    for (const path of [from, page]) {
      if (!path.startsWith('/') || path.startsWith('//') || /[?#\\]/.test(path)
        || (path !== '/' && path.endsWith('/')) || path.endsWith('.md')
        || new URL(path, 'https://redirect.invalid').pathname !== path) {
        throw new Error(`Invalid redirect path "${path}". Use a page path without a base, query, trailing slash or .md.`);
      }
    }
    if (from === page || Object.hasOwn(moves, page)) {
      throw new Error(`Redirect "${from}" must point directly to its final page, not "${to}".`);
    }
  }

  return (path: string, search = ''): string | null => {
    const markdown = path.endsWith('.md');
    const bare = (markdown ? path.slice(0, -3) : path).replace(/\/+$/, '') || '/';
    const directory = markdown && bare.endsWith('/index') ? bare.slice(0, -6) || '/' : bare;
    const target = Object.hasOwn(moves, bare) ? moves[bare]
      : Object.hasOwn(moves, directory) ? moves[directory] : undefined;
    if (target === undefined) return null;
    const { page, section } = splitRedirectTarget(target);
    const destination = page === '/' ? (markdown ? '/index.md' : '/') : `${page}${markdown ? '.md' : ''}`;
    /* The Markdown copy has no heading anchors, so it gets the page only. */
    const fragment = section && !markdown ? `#${section}` : '';
    return `${basePath}${destination}${search}${fragment}`;
  };
}
