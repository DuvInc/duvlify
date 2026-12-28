#!/usr/bin/env node
/**
 * Brings a site built on Duvlify up to a newer version of the engine.
 *
 *   npm run upgrade                      on a new branch, to the latest version
 *   npm run upgrade -- --dry-run         says what would change, on no file or branch
 *   npm run upgrade -- --keep-styles     leaves every file of src/styles/ as it is
 *   npm run upgrade -- --to v0.3.0       to a tag, a branch or a full commit hash
 *   npm run upgrade -- --from ../duvlify reads Duvlify from another address
 *
 * A site is a copy: the engine and the pages in one repository. ENGINE and SITE
 * below say which file is which. The engine moves, the site never does.
 *
 * HOW. Git already knows how to combine two edits of one file, when it is given
 * the version both started from. A copy has often lost that version, so this
 * script finds it, file by file, and writes two commits: the engine as the site
 * received it, then the engine as it is now. `git cherry-pick` of the second one
 * does the rest. Conflicts are therefore ordinary Git conflicts, with the
 * ordinary ways out: `--continue` and `--abort`.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const UPSTREAM = 'https://github.com/DuvInc/duvlify.git';
/** Written at the root of the site: the version it is on, and the files it held back. */
export const RECORD = 'duvlify.json';
const CONFIG = 'src/docs.config.ts';
/** A folder the engine renames must not carry the site's own files along. */
const MERGE = ['-c', 'merge.renames=false', '-c', 'merge.conflictStyle=zdiff3'];

const ENGINE = ['src/', 'worker/', 'scripts/', 'test/', 'public/icons/languages/', 'public/_headers', 'astro.config.ts', 'tsconfig.json', '.nvmrc'];
const SITE = [CONFIG, 'src/openapi.config.ts', 'src/logo.svg', 'src/styles/custom.css'];
/** Holds both an engine part and names or values of the site: reported, never merged. */
const TO_COMPARE = ['wrangler.jsonc', '.env.example', 'public/_redirects'];

const under = (file, entries) => entries.some(entry => (entry.endsWith('/') ? file.startsWith(entry) : file === entry));
export const isEngine = file => under(file, ENGINE) && !under(file, SITE);

/** What a reader of the summary wants to tell apart, most visible first. */
const AREAS = [
  ['What readers see', file => /^(src\/(styles|components|icon)|public\/)/.test(file)],
  ['How the page behaves', file => file.startsWith('src/scripts/')],
  ['Worker and agents', file => file.startsWith('worker/')],
  ['Build', file => /^(src|scripts)\/|^astro\.config|^tsconfig|^\.nvmrc|^package\.json/.test(file)],
  ['Tests', file => file.startsWith('test/')],
];
const areaOf = file => AREAS.find(([, holds]) => holds(file))?.[0] ?? 'Build';

class Refusal extends Error {}

/** The same content and the same right to run. */
const same = (a, b) => a?.blob === b?.blob && a?.mode === b?.mode;

/* ── package.json ───────────────────────────────────────────────────────── */

const isNumbered = version => /^[~^]?\d+(\.\d+)*(-[\w.-]+)?$/.test(version);
const numbers = version => /\d+(?:\.\d+)*/.exec(version)[0].split('.').map(Number);
const isNewer = (a, b) => {
  /* A folder, a repository, `workspace:*`: a choice, not a version to outdo. */
  if (!isNumbered(a) || !isNumbered(b)) return false;
  const [x, y] = [numbers(a), numbers(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i += 1) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  }
  return false;
};

/**
 * `package.json` by key, not by line: a site adds its own packages and commands
 * between ours, and a merge by line conflicts on each. The site's name and any
 * other field are its own.
 */
export function mergePackage(base, site, next) {
  const merged = structuredClone(site);
  const kept = [];
  const moved = [];
  const DEPENDENCIES = ['dependencies', 'devDependencies'];

  const apply = (section, key, before, mine, after, prefersNewer) => {
    if (after === undefined) {
      if (mine !== undefined && mine === before) delete merged[section][key];
      return;
    }
    if (mine === after) return;
    if (mine === undefined) {
      /* Had and removed by the site: its choice. */
      if (before !== undefined) return;
      (merged[section] ??= {})[key] = after;
    } else if (mine === before) {
      merged[section][key] = after;
    } else if (prefersNewer && isNewer(after, mine)) {
      merged[section][key] = after;
      moved.push(`${key}: ${mine}, now ${after}`);
    } else if (before !== after) {
      kept.push(`${key}: ${mine}, where Duvlify has ${after}`);
    }
  };

  for (const section of ['scripts', 'engines', 'overrides']) {
    const keys = new Set([...Object.keys(base[section] ?? {}), ...Object.keys(next[section] ?? {})]);
    for (const key of keys) {
      apply(section, key, base[section]?.[key], site[section]?.[key], next[section]?.[key], section !== 'scripts');
    }
  }
  /* A package may sit in the other section than ours: it stays where it is. */
  const everyVersion = manifest => Object.assign({}, ...DEPENDENCIES.map(section => manifest[section]));
  const [before, mine, after] = [base, site, next].map(everyVersion);
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const section = DEPENDENCIES.find(name => site[name]?.[key]) ?? DEPENDENCIES.find(name => next[name]?.[key]) ?? DEPENDENCIES[0];
    apply(section, key, before[key], mine[key], after[key], true);
  }
  for (const section of DEPENDENCIES) {
    if (merged[section]) merged[section] = Object.fromEntries(Object.entries(merged[section]).sort(([a], [b]) => (a < b ? -1 : 1)));
  }
  return { merged, kept, moved };
}

/* ── settings ───────────────────────────────────────────────────────────── */

/**
 * The names a settings file declares: `site.notFound`, `withBase`, `theme.links`.
 * The site's file is never edited, so a setting the new engine reads and the
 * site lacks has to be said. Lists are values: their content is not looked into.
 */
export function settingsOf(source, ts) {
  const names = new Set();
  const unwrap = node => {
    while (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node)) node = node.expression;
    return node;
  };
  const visit = (node, name) => {
    names.add(name);
    const value = unwrap(node);
    if (!ts.isObjectLiteralExpression(value)) return;
    for (const property of value.properties) {
      if (!property.name) continue;
      const key = `${name}.${property.name.text ?? property.name.getText()}`;
      if (ts.isPropertyAssignment(property)) visit(property.initializer, key);
      else names.add(key);
    }
  };
  const file = ts.createSourceFile('settings.ts', source, ts.ScriptTarget.Latest, true);
  for (const statement of file.statements) {
    if (!statement.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword)) continue;
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (declaration.initializer) visit(declaration.initializer, declaration.name.getText());
      }
    } else if (statement.name) {
      names.add(statement.name.text);
    }
  }
  return names;
}

/* ── the command ────────────────────────────────────────────────────────── */

function gitIn(cwd) {
  const git = (args, options = {}) =>
    execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 1024 ** 3, stdio: ['pipe', 'pipe', 'pipe'], ...options });
  git.line = (...args) => git(args).trim();
  git.try = (...args) => {
    try {
      return git(args).trim();
    } catch {
      return null;
    }
  };
  return git;
}

/** `path → { mode, blob }` of a commit, below `prefix`. */
function filesOf(git, commit, prefix = '') {
  const files = new Map();
  for (const entry of git(['ls-tree', '-r', '-z', '--full-tree', commit, ...(prefix ? [prefix] : [])]).split('\0')) {
    const match = /^(\d+) blob ([0-9a-f]+)\t([\s\S]*)$/.exec(entry);
    if (match) files.set(match[3].slice(prefix.length), { mode: match[1], blob: match[2] });
  }
  return files;
}

/** Every version each engine file has had, newest first: `path → [{ commit, blob, mode }]`. */
function versionsOf(git, tip) {
  const versions = new Map();
  let commit = '';
  /* `-m --first-parent`: a merge says what it changed, like any other commit. */
  for (const line of git(['log', '--first-parent', '-m', '--no-renames', '--raw', '--no-abbrev', '--format=%H', tip]).split('\n')) {
    if (/^[0-9a-f]{40,}$/.test(line)) commit = line;
    const change = /^:\d+ (\d+) [0-9a-f]+ ([0-9a-f]+) (\w)\t(.*)$/.exec(line);
    if (!change || !isEngine(change[4])) continue;
    if (!versions.has(change[4])) versions.set(change[4], []);
    versions.get(change[4]).push({ commit, mode: change[1], blob: change[3] === 'D' ? null : change[2] });
  }
  return versions;
}

/**
 * The version an edited file was copied from: the one that takes the fewest
 * lines to become the site's. Of two as near, `usual`, the one the rest of the
 * copy is on, then the oldest: it shows the site a conflict to settle, where the
 * newest would hide what the file lacks.
 */
function closest(git, mine, versions, usual) {
  let best;
  for (const version of versions.filter(candidate => candidate.blob).reverse()) {
    const [added, removed] = git.line('diff', '--numstat', version.blob, mine.blob).split('\t');
    const distance = added === '-' ? Infinity : Number(added) + Number(removed);
    if (!best || distance < best.distance || (distance === best.distance && version.blob === usual)) best = { ...version, distance };
  }
  return best;
}

/**
 * What Git would write over to create a file: the file itself, or a link or a
 * file where a folder should be. Git spares what it does not follow, and not
 * what it was told to ignore.
 */
function onDisk(cwd, file) {
  const parts = file.split('/');
  for (let depth = 1; depth <= parts.length; depth += 1) {
    const name = parts.slice(0, depth).join('/');
    const entry = lstatSync(path.join(cwd, name), { throwIfNoEntry: false });
    if (!entry) return null;
    if (depth === parts.length || !entry.isDirectory()) return name;
  }
  return null;
}

/** The files a merge would stop on, without touching the working tree. */
function conflictsOf(git, base, incoming) {
  try {
    git([...MERGE, 'merge-tree', '--write-tree', '--name-only', '--no-messages', '-z', `--merge-base=${base}`, 'HEAD', incoming]);
    return [];
  } catch (error) {
    if (error.status !== 1) throw new Refusal(`Git 2.40 or later is needed. This is ${git.line('--version')}.`);
    return String(error.stdout).split('\0').slice(1).filter(Boolean);
  }
}

function readRecord(source) {
  if (source === null) return {};
  let record;
  try {
    record = JSON.parse(source);
  } catch {
    /* Said below, with the same words as a version that is not one. */
  }
  if (!/^[0-9a-f]{40,64}$/.test(record?.version)) {
    throw new Refusal(`${RECORD} holds no version. Write { "version": "<commit>" }, or delete the file to have the version found again.`);
  }
  return record;
}

/** The settings the new engine knows and the site's file does not. Null when TypeScript is not installed to read them. */
function missingSettings(cwd, sources) {
  let ts;
  try {
    ts = createRequire(path.join(cwd, 'package.json'))('typescript');
  } catch {
    return null;
  }
  const [mine, theirs, had] = [sources.site, sources.next, sources.start].map(source => settingsOf(source ?? '', ts));
  const parent = name => name.slice(0, Math.max(0, name.lastIndexOf('.')));
  /* `banner: undefined` is an answer: what the banner could hold is not missing. */
  const isBranch = name => !name || [...mine].some(other => parent(other) === name);
  return [...theirs].filter(name => !mine.has(name) && !had.has(name) && isBranch(parent(name)));
}

export function plan({ cwd, from = UPSTREAM, to = 'main', keepStyles = false }) {
  if (!existsSync(path.join(cwd, CONFIG))) {
    throw new Refusal('No src/docs.config.ts here. Run this at the root of a site built on Duvlify.');
  }
  let git = gitIn(cwd);
  const prefix = git.try('rev-parse', '--show-prefix');
  if (prefix === null) throw new Refusal('This folder is not in a Git repository, and an upgrade needs one to be undone.');
  git = gitIn(git.line('rev-parse', '--show-toplevel'));

  const dirty = git(['status', '--porcelain', '--untracked-files=no']).trim();
  if (dirty) throw new Refusal(`Commit or stash your changes first:\n${dirty.split('\n').slice(0, 5).join('\n')}`);

  /* Giving up on this upgrade would give up on that operation too. */
  const underway = ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'sequencer', 'rebase-merge', 'rebase-apply']
    .find(name => existsSync(git.line('rev-parse', '--path-format=absolute', '--git-path', name)));
  if (underway) throw new Refusal(`Git has an operation underway (${underway}). Finish it or give it up first: git status says how.`);

  const source = /^[./]/.test(from) ? path.resolve(cwd, from) : from;
  /* Only long enough to read its name: the commits stay reachable by it, and no
     reference is left behind, whatever happens next. */
  const reference = `refs/duvlify/upgrade-${process.pid}`;
  let target;
  try {
    git(['fetch', '--quiet', '--no-tags', '--no-write-fetch-head', '--refmap=', '--', source, `+${to}:${reference}`], { timeout: 180_000 });
    target = git.line('rev-parse', `${reference}^{commit}`);
  } catch (error) {
    throw new Refusal(`Could not read ${to} from ${source}.\n${String(error.stderr || error.message).trim()}`);
  } finally {
    git.try('update-ref', '-d', reference);
  }

  const site = filesOf(git, 'HEAD', prefix);
  const next = filesOf(git, target);
  const text = (files, file) => (files.get(file) ? git(['cat-file', 'blob', files.get(file).blob]) : null);
  const trees = new Map();
  const treeOf = commit => {
    if (!trees.has(commit)) trees.set(commit, filesOf(git, commit));
    return trees.get(commit);
  };

  const record = readRecord(text(site, RECORD));
  const known = commit => git.try('cat-file', '-e', `${commit}^{commit}`) !== null;
  if (record.version && !known(record.version)) {
    throw new Refusal(`${RECORD} says ${record.version}, which is not a version found in ${to} of ${source}. Correct it, or delete the file to have the version found again.`);
  }

  /* A clone that kept its history, and merged since, may be ahead of its record. */
  const isAncestor = (a, b) => git.try('merge-base', '--is-ancestor', a, b) !== null;
  const shared = git.try('merge-base', 'HEAD', target);
  let start = shared && (!record.version || isAncestor(record.version, shared)) ? shared : record.version;

  /* No record: the files themselves say it. One that is byte for byte a version
     of ours was copied from it, whatever the rest of the copy is on: a copy is
     often half updated by hand. An edited one is matched with the nearest. */
  const versions = record.version ? new Map() : versionsOf(git, target);
  const order = record.version ? [] : git.line('rev-list', '--first-parent', '--reverse', target).split('\n');
  const exact = new Map();
  const nearest = new Map();
  let since = start;
  for (const [file, history] of versions) {
    if (!site.has(file)) continue;
    const mine = site.get(file);
    const version = history.find(candidate => same(candidate, mine)) ?? history.find(candidate => candidate.blob === mine.blob);
    if (version) exact.set(file, version);
  }
  if (!start) {
    if (!exact.size) throw new Refusal('No file of this folder is one of Duvlify\'s, in any version.');
    since = order[Math.max(...[...exact.values()].map(version => order.indexOf(version.commit)))];
    for (const [file, history] of versions) {
      if (site.has(file) && !exact.has(file)) nearest.set(file, closest(git, site.get(file), history, treeOf(since).get(file)?.blob));
    }
    /* Every file as it was on one same day, the edited ones included: that is
       the version of the copy. One edited file from an older day is enough to
       say no. Merged from the wrong day, what it lacks would pass for a choice
       of the site, and be left out without a word. */
    const isOfThatDay = ([file, version]) => treeOf(since).get(file)?.blob === version?.blob;
    if ([...exact, ...nearest].every(isOfThatDay)) start = since;
  }
  if (start && start !== target && isAncestor(target, start)) {
    throw new Refusal(`This site is on ${start.slice(0, 7)}, which is newer than ${target.slice(0, 7)}.`);
  }
  const arrivedSince = file => order.indexOf(versions.get(file)?.at(-1).commit) > order.indexOf(since);
  const baseOf = file => {
    const held = record.held?.[file];
    if (held && known(held)) return treeOf(held).get(file);
    /* Newer than the rest: updated by hand since. Older than a known version: put
       back by the site, which is an edit like any other. */
    const copied = exact.get(file);
    if (start && !(copied && order.indexOf(copied.commit) > order.indexOf(start))) return treeOf(start).get(file);
    return copied ?? nearest.get(file);
  };

  const before = new Map();
  const after = new Map();
  const result = { git, target, start, changed: [], added: [], removed: [], held: {}, gone: [], left: [], assumed: [], inTheWay: [], packageKept: [], packageMoved: [], compare: [], missingSettings: [] };

  const everyFile = new Set([...next.keys(), ...(start ? treeOf(start).keys() : versions.keys()), ...Object.keys(record.held ?? {})]);
  for (const file of [...everyFile].sort()) {
    const [mine, theirs] = [site.get(file), next.get(file)];
    /* A file of the site is written once, the day the engine starts reading it. */
    if (!isEngine(file) && (mine || !SITE.includes(file))) continue;
    if (!mine) {
      if (!theirs) continue;
      /* Absent, and once there: removed by the site, unless the copy is too old
         to have had it. Without a record nothing proves the removal, and engine
         code may import the file: it comes back, scripts and tests excepted. */
      const removed = start ? treeOf(start).has(file) : !arrivedSince(file) && !/^(src|worker)\//.test(file);
      if (removed) {
        result.gone.push(file);
        continue;
      }
      const obstacle = onDisk(cwd, file);
      if (obstacle) {
        /* The site's own file, kept out of Git: it has it, nothing to bring. */
        if (obstacle !== file || !SITE.includes(file)) result.inTheWay.push(obstacle);
        continue;
      }
      after.set(file, theirs);
      result.added.push(file);
      continue;
    }
    if (same(mine, theirs)) continue;
    const base = baseOf(file);
    if (base && same(base, theirs)) {
      if (!start && mine.blob !== base.blob) result.assumed.push(file);
      continue;
    }
    if (keepStyles && file.startsWith('src/styles/')) {
      result.held[file] = record.held?.[file] ?? base?.commit ?? start ?? since;
      continue;
    }
    if (!theirs) {
      /* Dropped by the engine. A copy the site edited is the site's now. */
      if (same(base, mine)) {
        before.set(file, mine);
        after.set(file, null);
        result.removed.push(file);
      } else {
        result.left.push(file);
      }
      continue;
    }
    before.set(file, base ? { mode: base.mode, blob: base.blob } : null);
    after.set(file, theirs);
    result.changed.push(file);
  }

  if (!site.has(RECORD) && onDisk(cwd, RECORD)) result.inTheWay.push(RECORD);
  if (result.inTheWay.length) {
    throw new Refusal(`These files are not in Git, and Duvlify brings its own. Commit, move or delete them first:\n${[...new Set(result.inTheWay)].join('\n')}`);
  }

  const store = content => git(['hash-object', '-w', '--stdin'], { input: content }).trim();
  const json = value => `${JSON.stringify(value, null, 2)}\n`;

  if (site.has('package.json') && next.has('package.json')) {
    const mine = text(site, 'package.json');
    const theirs = JSON.parse(text(next, 'package.json'));
    /* No command for a script that is not there. */
    for (const [name, command] of Object.entries(theirs.scripts ?? {})) {
      if (result.gone.some(file => command.includes(file))) delete theirs.scripts[name];
    }
    /* Version unknown: only what the site lacks, or has older, is brought. */
    const base = JSON.parse((start && text(treeOf(start), 'package.json')) || '{}');
    const { merged, kept, moved } = mergePackage(base, JSON.parse(mine), theirs);
    /* Version unknown: what the site changed cannot be told from what is old. */
    if (start) Object.assign(result, { packageKept: kept, packageMoved: moved });
    if (json(merged) !== json(JSON.parse(mine))) {
      const indent = /^([ \t]+)"/m.exec(mine)?.[1] ?? 2;
      const { mode } = site.get('package.json');
      before.set('package.json', site.get('package.json'));
      after.set('package.json', { mode, blob: store(`${JSON.stringify(merged, null, indent)}\n`) });
      result.changed.push('package.json');
    }
  }

  for (const file of TO_COMPARE) {
    if (next.has(file) && !same(site.get(file), next.get(file)) && !same(treeOf(since).get(file), next.get(file))) result.compare.push(file);
  }

  result.missingSettings = missingSettings(cwd, {
    site: text(site, CONFIG),
    next: text(next, CONFIG),
    start: start && text(treeOf(start), CONFIG),
  });

  const nothingToSay = !result.compare.length && result.missingSettings?.length === 0;
  result.isCurrent = !before.size && !after.size && (start === target || nothingToSay);
  const newRecord = { version: target, ...(Object.keys(result.held).length ? { held: result.held } : {}) };
  if (json(newRecord) !== text(site, RECORD)) {
    if (site.has(RECORD)) before.set(RECORD, site.get(RECORD));
    after.set(RECORD, { mode: '100644', blob: store(json(newRecord)) });
  }

  const news = file => [...(file ?? '').matchAll(/<Update label="([^"]+)" title="([^"]+)"/g)].map(match => `${match[1]}: ${match[2]}`);
  const old = new Set(news(text(treeOf(since), 'content/whats-new.mdx')));
  result.news = news(text(next, 'content/whats-new.mdx')).filter(entry => !old.has(entry));

  /* The two commits. The first is HEAD with the engine as the site received it,
     the second the same with the engine as it is now: only the engine differs. */
  const index = path.join(mkdtempSync(path.join(os.tmpdir(), 'duvlify-upgrade-')), 'index');
  const env = { ...process.env, GIT_INDEX_FILE: index };
  const commit = (parent, files, message) => {
    git(['read-tree', parent], { env });
    const input = [...files].map(([file, entry]) => (entry ? `${entry.mode} ${entry.blob}\t${prefix}${file}` : `0 ${'0'.repeat(target.length)}\t${prefix}${file}`)).join('\0');
    if (input) git(['update-index', '-z', '--index-info'], { env, input: `${input}\0` });
    const tree = git(['write-tree'], { env }).trim();
    return git(['commit-tree', tree, '-p', parent, '-m', message]).trim();
  };
  try {
    const received = commit('HEAD', before, 'The Duvlify engine as this site received it');
    result.commit = commit(received, after, `Upgrade the Duvlify engine to ${target.slice(0, 7)}`);
    result.conflicts = conflictsOf(git, received, result.commit).map(file => file.slice(prefix.length));
  } finally {
    rmSync(path.dirname(index), { recursive: true, force: true });
  }
  return result;
}

/** An upgrade left unfinished is said. One already merged leaves its name taken, and stops nothing. */
function freeBranch(git, name) {
  for (let count = 1; ; count += 1) {
    const branch = count === 1 ? name : `${name}-${count}`;
    if (!git.try('rev-parse', '--verify', '--quiet', `refs/heads/${branch}`)) return branch;
    if (git.try('merge-base', '--is-ancestor', branch, 'HEAD') === null) {
      throw new Refusal(`The branch ${branch} exists already. Finish that upgrade, or delete it: git branch -D ${branch}`);
    }
  }
}

function describe(result, { keepStyles }) {
  const { start, target, changed, added, removed, conflicts } = result;
  const lines = [`Duvlify ${start ? start.slice(0, 7) : '(several versions, found file by file)'} → ${target.slice(0, 7)}`];
  const list = (title, items) => {
    if (items.length) lines.push('', title, ...items.map(item => `  ${item}`));
  };
  list('What is new', result.news);
  const moved = [...changed, ...added, ...removed];
  const counts = AREAS.map(([area]) => [area, moved.filter(file => areaOf(file) === area).length]);
  list('Engine files that change', counts.filter(([, count]) => count).map(([area, count]) => `${area.padEnd(22)}${count}`));
  list('To look at in a browser', moved.filter(file => areaOf(file) === AREAS[0][0]));
  list('Conflicts: you and Duvlify changed the same lines', conflicts);
  list('Kept as they are, at your request', Object.keys(result.held));
  list('Not brought back, because you removed them', result.gone);
  list('No longer part of Duvlify, left to you because you edited them', result.left);
  list('Edited by you, and nearest to the version that arrives: left as they are, to check against Duvlify if one misbehaves', result.assumed);
  list('Your changes in package.json, kept', result.packageKept);
  list('Packages you had changed, brought to the newer version of Duvlify', result.packageMoved);
  list(`New settings, absent from your ${CONFIG}. The build says which ones it needs`, result.missingSettings ?? []);
  if (!result.missingSettings) lines.push('', 'New settings were not looked for: the packages are not installed. Run npm install first to have them listed.');
  list('Changed in Duvlify, to compare by hand', result.compare);
  if (keepStyles) lines.push('', 'Your styles are kept. A new or changed component may need the style that came with it.');
  return lines.join('\n');
}

export function main(argv = process.argv.slice(2), cwd = process.cwd()) {
  const { values } = parseArgs({
    args: argv,
    options: {
      from: { type: 'string' },
      to: { type: 'string' },
      'keep-styles': { type: 'boolean' },
      'dry-run': { type: 'boolean' },
    },
  });
  const keepStyles = values['keep-styles'] ?? false;
  const result = plan({ cwd, from: values.from, to: values.to, keepStyles });
  if (result.isCurrent) {
    console.log(`Up to date with Duvlify ${result.target.slice(0, 7)}.`);
    return 0;
  }
  console.log(describe(result, { keepStyles }));
  if (values['dry-run']) {
    console.log('\nNothing was changed. Run it without --dry-run to apply this on a new branch.');
    return 0;
  }

  const { git, conflicts } = result;
  const current = git.try('symbolic-ref', '--short', 'HEAD');
  const previous = { name: current ?? git.line('rev-parse', 'HEAD'), detached: !current };
  const branch = freeBranch(git, `duvlify-${result.target.slice(0, 7)}`);
  try {
    git(['switch', '--quiet', '-c', branch]);
    git([...MERGE, 'cherry-pick', result.commit]);
  } catch (error) {
    if (!git.try('ls-files', '--unmerged')) {
      /* A hook that refuses, a file in the way: nothing half done stays. */
      git.try('cherry-pick', '--abort');
      git.try('switch', '--quiet', previous.detached ? '--detach' : '--no-guess', previous.name);
      git.try('branch', '--quiet', '-D', branch);
      throw new Refusal(`Git refused, and you are back on ${previous.name}.\n${String(error.stderr || error.message).trim()}`);
    }
    console.log(
      `\nOn the branch ${branch}, ${conflicts.length} ${conflicts.length === 1 ? 'file waits' : 'files wait'} for you.\n` +
        '  1. In each, choose between the lines marked <<<<<<< (yours) and >>>>>>> (Duvlify).\n' +
        '  2. git add -u && git cherry-pick --continue\n' +
        '  3. npm install && npm test\n' +
        `To give up: git cherry-pick --abort && git switch ${previous.detached ? '--detach ' : ''}${previous.name} && git branch -D ${branch}`,
    );
    return 1;
  }
  console.log(`\nDone, on the branch ${branch}. Next: npm install && npm test, then look at the site before you merge.`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    process.exitCode = main();
  } catch (error) {
    if (!(error instanceof Refusal) && !error.stderr) throw error;
    console.error(`upgrade: ${error instanceof Refusal ? error.message : String(error.stderr).trim()}`);
    process.exitCode = 1;
  }
}
