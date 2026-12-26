import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

/**
 * When a page last actually changed, for `dateModified` and the sitemap.
 *
 * Read from the file's last commit rather than its mtime: a fresh `git clone`
 * in CI gives every file the checkout time, which would tell search engines the
 * whole site changed on every deploy — a freshness signal that means nothing is
 * worse than none.
 *
 * A page can override this with `updated:` in its frontmatter, for the case
 * where the commit history overstates a change (a typo fix should not reset a
 * page's age) or understates one (content moved between files).
 *
 * A commit whose message has the line `Page-dates: keep` is skipped. That is
 * for the bulk change that touches many files without changing what they say:
 * removing dead frontmatter keys from 284 migrated pages would otherwise have
 * marked all 284 as updated that day, in the sitemap, the updates feed and
 * every page's `dateModified`. On a squash merge the line must survive into the
 * final message, so check what the repository's squash setting keeps.
 */

export const KEEP_DATES_TRAILER = 'Page-dates: keep';


/**
 * A CI or Cloudflare Workers Builds checkout is usually shallow (`--depth 1`):
 * `git log` then does not fail, it gives every file the date of the clone's one
 * commit, and the sitemap claims the whole site changed that day. Seen live on
 * two sites built from this framework (one date for 114 and for 417 URLs). So
 * the history is fetched once per build (commits and trees only, no file
 * contents), and if that cannot be done, no git date is published at all.
 */
let history: boolean | undefined;
export function hasGitHistory(): boolean {
  if (history !== undefined) return history;
  const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 120_000 }).trim();
  try {
    if (git('rev-parse', '--is-shallow-repository') === 'true') {
      try {
        git('fetch', '--quiet', '--unshallow', '--filter=blob:none');
      } catch {
        git('fetch', '--quiet', '--unshallow');
      }
    }
    history = git('rev-parse', '--is-shallow-repository') === 'false';
  } catch {
    history = false;
  }
  return history;
}

/**
 * The last commit of every file under the site, read in one pass.
 *
 * One `git log` per page cost 40 of the 107 seconds of a build of 948 pages (2026-12-26): each one
 * walks the history again. Newest first, so the first date seen for a file is its last commit.
 * `--no-renames` also keeps git from downloading file contents after a blobless fetch.
 */
let dates: Map<string, Date> | undefined;
function commitDates(): Map<string, Date> {
  if (dates) return dates;
  dates = new Map();
  if (!hasGitHistory()) return dates;
  const git = (...args: string[]) =>
    execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1024 ** 3 });
  try {
    const root = git('rev-parse', '--show-cdup').trim();
    const log = git(
      'log', '-z', '--name-only', '--no-renames', '--format=%x01%cI',
      '--invert-grep', `--grep=^${KEEP_DATES_TRAILER}$`,
      '--', '.',
    );
    for (const commit of log.split('\x01').slice(1)) {
      const [iso, ...files] = commit.split(/[\0\n]+/).filter(Boolean);
      for (const file of files) {
        const absolute = path.resolve(process.cwd(), root, file);
        if (!dates.has(absolute)) dates.set(absolute, new Date(iso!));
      }
    }
  } catch {
    /* Not a git checkout, or git is unavailable. Both are fine. */
  }
  return dates;
}

/** Falls back to null, never to "now", which would be a lie. */
export function gitLastModified(contentPath: string): Date | null {
  const absolute = path.resolve(process.cwd(), contentPath);
  return existsSync(absolute) ? commitDates().get(absolute) ?? null : null;
}

/** The date to publish for an entry, in precedence order. */
export function lastModifiedFor(entry: {
  id: string;
  filePath?: string;
  data: { updated?: Date; published?: Date };
}): Date | undefined {
  return (
    entry.data.updated ??
    gitLastModified(entry.filePath ?? `content/${entry.id}.mdx`) ??
    entry.data.published ??
    undefined
  );
}
