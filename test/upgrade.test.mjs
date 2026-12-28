/**
 * `npm run upgrade`, on real Git repositories in a temporary folder: a small
 * engine with three versions, and sites copied from it in the ways people do.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { isEngine, mergePackage, settingsOf } from '../scripts/upgrade.mjs';

const COMMAND = fileURLToPath(new URL('../scripts/upgrade.mjs', import.meta.url));
const root = mkdtempSync(path.join(os.tmpdir(), 'upgrade-test-'));
const engine = path.join(root, 'engine');
/* The person's own Git settings (hooks, signing) have no say here. */
const env = {
  ...process.env,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  ...Object.fromEntries(['AUTHOR', 'COMMITTER'].flatMap(who => [[`GIT_${who}_NAME`, 'Test'], [`GIT_${who}_EMAIL`, 'test@example.com']])),
};
delete env.GIT_DIR;
delete env.GIT_INDEX_FILE;

const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: 'pipe' }).trim();
const read = (folder, file) => readFileSync(path.join(folder, file), 'utf8');
const lines = (...changes) => {
  const all = Array.from({ length: 30 }, (_, index) => `line ${index + 1}`);
  for (const [line, text] of changes) all[line - 1] = text;
  return `${all.join('\n')}\n`;
};
function write(folder, files) {
  for (const [file, content] of Object.entries(files)) {
    if (content === null) {
      rmSync(path.join(folder, file));
      continue;
    }
    mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
    writeFileSync(path.join(folder, file), typeof content === 'string' ? content : `${JSON.stringify(content, null, 2)}\n`);
  }
}
function save(folder, message = 'Save') {
  git(folder, 'add', '-A');
  git(folder, 'commit', '-qm', message);
  return git(folder, 'rev-parse', 'HEAD');
}

const versions = [];
const manifest = (scripts, dependencies) => ({ name: 'engine', scripts, dependencies });

before(() => {
  mkdirSync(engine);
  git(engine, 'init', '-q', '-b', 'main');
  write(engine, {
    'package.json': manifest({ build: 'astro build', check: 'node scripts/check.mjs' }, { astro: '7.0.0', zod: '4.0.0', old: '1.0.0' }),
    'src/docs.config.ts': "export const site = { name: 'Engine', banner: { content: 'Hello' } } as const;\n",
    'src/components/Card.astro': lines(),
    'src/components/Tabs.astro': lines(),
    'src/components/Gone.astro': lines(),
    'src/components/Edited then gone.astro': lines(),
    'src/styles/tokens.css': lines(),
    'src/styles/global.css': '@import "./tokens.css";\n',
    'worker/index.ts': lines(),
    'scripts/check.mjs': lines(),
    'wrangler.jsonc': '{ "name": "engine" }\n',
    'content/index.mdx': 'The engine documents itself\n',
    'content/whats-new.mdx': '<Update label="May 1" title="First">\n',
  });
  versions.push(save(engine));
  write(engine, { 'src/components/Card.astro': lines([2, 'second version']), 'worker/index.ts': lines([2, 'second version']) });
  versions.push(save(engine));
  write(engine, {
    'package.json': manifest({ build: 'astro build --new', check: 'node scripts/check.mjs --all' }, { astro: '7.5.0', zod: '4.6.0', added: '1.0.0' }),
    'src/docs.config.ts': "export const site = { name: 'Engine', width: 80, banner: { content: 'Hello', tone: 'info' } } as const;\n",
    'src/components/Card.astro': lines([2, 'second version'], [20, 'third version']),
    'src/components/Tabs.astro': lines([10, 'third version']),
    'src/components/Gone.astro': null,
    'src/components/Edited then gone.astro': null,
    'src/components/New.astro': 'new\n',
    'src/styles/tokens.css': lines([10, 'third version']),
    'src/styles/global.css': '@import "./tokens.css";\n@import "./custom.css";\n',
    'src/styles/custom.css': '/* Your styles. */\n',
    'scripts/check.mjs': lines([5, 'third version']),
    'wrangler.jsonc': '{ "name": "engine", "observability": {} }\n',
    'content/whats-new.mdx': '<Update label="May 3" title="Third">\n<Update label="May 1" title="First">\n',
  });
  chmodSync(path.join(engine, 'scripts/check.mjs'), 0o755);
  versions.push(save(engine));
});
after(() => rmSync(root, { recursive: true, force: true }));

let count = 0;
/** A copy without the engine's history, as a template or `--orphan` makes one. */
function copy({ version = 0, folder = '', files = {}, record = false } = {}) {
  const repository = path.join(root, `site-${(count += 1)}`);
  const site = path.join(repository, folder);
  mkdirSync(site, { recursive: true });
  git(repository, 'init', '-q', '-b', 'main');
  execFileSync('tar', ['-x', '-C', site], { input: execFileSync('git', ['archive', versions[version]], { cwd: engine }) });
  write(site, {
    'content/index.mdx': 'My pages\n',
    'src/docs.config.ts': "export const site = { name: 'Mine', banner: undefined } as const;\n",
    ...(record ? { 'duvlify.json': { version: versions[version] } } : {}),
    ...files,
  });
  save(repository);
  /* The installed packages, out of Git as in a real site. */
  writeFileSync(path.join(repository, '.git/info/exclude'), 'node_modules\n');
  mkdirSync(path.join(site, 'node_modules'));
  symlinkSync(fileURLToPath(new URL('../node_modules/typescript', import.meta.url)), path.join(site, 'node_modules/typescript'));
  return site;
}
function upgrade(site, ...args) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [COMMAND, '--from', engine, ...args], { cwd: site, env, encoding: 'utf8' });
  return { status, output: stdout + stderr };
}
const branchOf = site => git(site, 'branch', '--show-current');
const refsOf = site => git(site, 'for-each-ref');

test('the engine moves, the pages and the settings do not', () => {
  const site = copy();
  const { status, output } = upgrade(site);
  assert.equal(status, 0, output);
  assert.equal(branchOf(site), `duvlify-${versions[2].slice(0, 7)}`);
  assert.equal(read(site, 'src/components/Card.astro'), read(engine, 'src/components/Card.astro'));
  assert.equal(read(site, 'src/components/New.astro'), 'new\n');
  assert.ok(!existsSync(path.join(site, 'src/components/Gone.astro')));
  assert.equal(read(site, 'content/index.mdx'), 'My pages\n');
  assert.match(read(site, 'src/docs.config.ts'), /name: 'Mine'/);
  assert.equal(read(site, 'wrangler.jsonc'), '{ "name": "engine" }\n');
  assert.deepEqual(JSON.parse(read(site, 'duvlify.json')), { version: versions[2] });
  assert.equal(git(site, 'log', '--oneline', 'main..HEAD').split('\n').length, 1, 'one commit, on its own branch');
  assert.equal(git(site, 'status', '--porcelain'), '');
  assert.match(output, new RegExp(`${versions[0].slice(0, 7)} → ${versions[2].slice(0, 7)}`), 'an untouched copy is dated without a record');
  assert.match(output, /May 3: Third/);
  assert.doesNotMatch(output, /May 1: First/);
  assert.match(output, /site\.width/);
  assert.doesNotMatch(output, /site\.banner/, 'no banner is an answer');
});

test('the file for the styles of the site arrives once, and is never written again', () => {
  const first = copy();
  upgrade(first);
  assert.equal(read(first, 'src/styles/custom.css'), '/* Your styles. */\n');
  const second = copy({ files: { 'src/styles/custom.css': 'mine\n' } });
  assert.equal(upgrade(second).status, 0);
  assert.equal(read(second, 'src/styles/custom.css'), 'mine\n');
});

test('an edit elsewhere in a file is kept beside the new lines', () => {
  const site = copy({ files: { 'src/components/Card.astro': lines([10, 'mine']) } });
  assert.equal(upgrade(site).status, 0);
  assert.equal(read(site, 'src/components/Card.astro'), lines([2, 'second version'], [10, 'mine'], [20, 'third version']));
});

test('an edit of the same lines is a conflict, resolved or given up with Git', () => {
  const site = copy({ files: { 'src/components/Tabs.astro': lines([10, 'mine']) } });
  const start = git(site, 'rev-parse', 'HEAD');
  const preview = upgrade(site, '--dry-run');
  assert.equal(preview.status, 0);
  assert.match(preview.output, /Conflicts[^\n]*\n {2}src\/components\/Tabs\.astro/);
  const { status, output } = upgrade(site);
  assert.equal(status, 1);
  assert.match(output, /1 file waits/);
  assert.match(read(site, 'src/components/Tabs.astro'), /<<<<<<<[^]*mine[^]*third version[^]*>>>>>>>/);
  assert.equal(read(site, 'src/components/New.astro'), 'new\n', 'the rest is in place');

  git(site, 'cherry-pick', '--abort');
  git(site, 'switch', '-q', 'main');
  git(site, 'branch', '-D', `duvlify-${versions[2].slice(0, 7)}`);
  assert.equal(git(site, 'rev-parse', 'HEAD'), start);
  assert.equal(git(site, 'status', '--porcelain'), '');

  upgrade(site);
  write(site, { 'src/components/Tabs.astro': lines([10, 'both']) });
  git(site, 'add', '-u');
  git(site, '-c', 'core.editor=true', 'cherry-pick', '--continue');
  const again = upgrade(site);
  assert.match(again.output, /Up to date/);
  assert.equal(again.status, 0);
});

test('a preview leaves no branch, no reference and no file', () => {
  const site = copy();
  const before = refsOf(site);
  assert.equal(upgrade(site, '--dry-run').status, 0);
  assert.equal(refsOf(site), before);
  assert.equal(git(site, 'status', '--porcelain'), '');
});

test('a site in a folder of a larger repository, in a path with a space', () => {
  const site = copy({ folder: 'apps/my docs' });
  const repository = path.join(site, '../..');
  write(repository, { 'src/components/Card.astro': 'another app\n' });
  save(repository);
  assert.equal(upgrade(site).status, 0);
  assert.equal(read(site, 'src/components/New.astro'), 'new\n');
  assert.equal(read(repository, 'src/components/Card.astro'), 'another app\n');
  assert.deepEqual(readdirSync(repository).sort(), ['.git', 'apps', 'src']);
});

test('a copy updated by hand in places is matched file by file, and nothing is left out in silence', () => {
  /* Card is on the second version, Worker an edit of the first one. */
  const site = copy({
    files: { 'src/components/Card.astro': lines([2, 'second version']), 'worker/index.ts': lines([25, 'mine']) },
  });
  const { status, output } = upgrade(site);
  assert.equal(status, 0, output);
  assert.match(output, /several versions/);
  assert.equal(read(site, 'worker/index.ts'), lines([2, 'second version'], [25, 'mine']));
  assert.equal(read(site, 'src/components/Card.astro'), read(engine, 'src/components/Card.astro'));

  /* An edit of the third version among files of the first: said, not guessed in silence. */
  const ported = copy({ files: { 'src/components/Card.astro': lines([2, 'second version'], [20, 'third version'], [28, 'mine']) } });
  assert.match(upgrade(ported).output, /left as they are[^\n]*\n {2}src\/components\/Card\.astro/);
});

test('a clone that kept the history of the engine', () => {
  const site = path.join(root, `site-${(count += 1)}`);
  git(root, 'clone', '-q', engine, site);
  git(site, 'reset', '-q', '--hard', versions[1]);
  write(site, { 'worker/index.ts': lines([2, 'second version'], [25, 'mine']) });
  save(site);
  assert.equal(upgrade(site).status, 0);
  assert.equal(read(site, 'src/components/Tabs.astro'), read(engine, 'src/components/Tabs.astro'));
  assert.equal(read(site, 'worker/index.ts'), lines([2, 'second version'], [25, 'mine']));
});

test('a file the site removed stays removed, with the command that ran it', () => {
  const site = copy({ record: true, files: { 'scripts/check.mjs': null, 'src/components/Tabs.astro': null, 'package.json': manifest({ build: 'astro build' }, { astro: '7.0.0', zod: '4.0.0' }) } });
  const { output } = upgrade(site);
  assert.match(output, /because you removed them\n {2}scripts\/check\.mjs\n {2}src\/components\/Tabs\.astro/);
  assert.ok(!existsSync(path.join(site, 'src/components/Tabs.astro')));
  assert.equal(JSON.parse(read(site, 'package.json')).scripts.check, undefined);
});

test('a file the engine drops goes, unless the site had edited it', () => {
  const file = 'src/components/Edited then gone.astro';
  const site = copy({ files: { [file]: lines([3, 'mine']) } });
  assert.match(upgrade(site).output, /left to you because you edited them\n {2}src\/components\/Edited then gone\.astro/);
  assert.equal(read(site, file), lines([3, 'mine']));
  assert.ok(!existsSync(path.join(site, 'src/components/Gone.astro')));
});

test('--keep-styles holds the styles back, and a later upgrade brings them whole', () => {
  const site = copy({ files: { 'src/styles/tokens.css': lines([25, 'mine']) } });
  const { status, output } = upgrade(site, '--keep-styles');
  assert.equal(status, 0, output);
  assert.equal(read(site, 'src/styles/tokens.css'), lines([25, 'mine']));
  assert.equal(read(site, 'src/components/Tabs.astro'), read(engine, 'src/components/Tabs.astro'));
  assert.match(output, /Your styles are kept/);

  git(site, 'switch', '-qc', 'work');
  git(site, 'branch', '-D', `duvlify-${versions[2].slice(0, 7)}`);
  assert.equal(upgrade(site).status, 0);
  assert.equal(read(site, 'src/styles/tokens.css'), lines([10, 'third version'], [25, 'mine']));
  assert.deepEqual(JSON.parse(read(site, 'duvlify.json')), { version: versions[2] });
});

test('a file of the site that Git ignores is not written over', () => {
  const site = copy();
  writeFileSync(path.join(site, '.git/info/exclude'), 'node_modules\ncustom.css\n');
  write(site, { 'src/styles/custom.css': 'mine\n' });
  assert.equal(upgrade(site).status, 0);
  assert.equal(read(site, 'src/styles/custom.css'), 'mine\n');

  const others = copy();
  writeFileSync(path.join(others, '.git/info/exclude'), 'node_modules\nduvlify.json\nsrc/new\n');
  symlinkSync('elsewhere', path.join(others, 'src/new'));
  writeFileSync(path.join(others, 'duvlify.json'), 'mine\n');
  git(engine, 'switch', '-qc', 'folder', versions[2]);
  write(engine, { 'src/new/file.ts': 'new\n' });
  save(engine);
  git(engine, 'switch', '-q', 'main');
  const { output } = upgrade(others, '--to', 'folder');
  assert.match(output, /not in Git[^]*src\/new\nduvlify\.json/);
  assert.equal(read(others, 'duvlify.json'), 'mine\n');
  assert.ok(lstatSync(path.join(others, 'src/new')).isSymbolicLink());
});

test('an operation underway in Git is not given up with the upgrade', () => {
  const site = copy();
  git(site, 'switch', '-qc', 'other');
  write(site, { 'content/index.mdx': 'theirs\n' });
  save(site);
  git(site, 'switch', '-q', 'main');
  git(site, 'update-ref', 'CHERRY_PICK_HEAD', 'other');
  assert.match(upgrade(site).output, /operation underway/);
  assert.equal(branchOf(site), 'main');
});

test('a preview from a remote of the site moves none of its references', () => {
  const site = path.join(root, `site-${(count += 1)}`);
  git(root, 'clone', '-q', engine, site);
  git(site, 'reset', '-q', '--hard', versions[0]);
  git(site, 'update-ref', 'refs/remotes/origin/main', versions[0]);
  const before = refsOf(site);
  spawnSync(process.execPath, [COMMAND, '--from', 'origin', '--dry-run'], { cwd: site, env });
  assert.equal(refsOf(site), before);
});

test('a file the site put back to an older version is an edit, when the history says so', () => {
  const site = path.join(root, `site-${(count += 1)}`);
  git(root, 'clone', '-q', engine, site);
  git(site, 'reset', '-q', '--hard', versions[1]);
  write(site, { 'src/components/Card.astro': lines() });
  save(site);
  assert.equal(upgrade(site).status, 0);
  assert.equal(read(site, 'src/components/Card.astro'), lines([20, 'third version']), 'line 2 stays as the site put it back');
});

test('the right to run a script follows the engine, and that of the site is kept', () => {
  const site = copy({ record: true });
  chmodSync(path.join(site, 'worker/index.ts'), 0o755);
  save(site);
  assert.equal(upgrade(site).status, 0);
  assert.match(git(site, 'ls-files', '-s', 'worker/index.ts'), /^100755/);
  assert.match(git(site, 'ls-files', '-s', 'scripts/check.mjs'), /^100755/);
});

test('settling a conflict takes in nothing else', () => {
  const site = copy({ files: { 'src/components/Tabs.astro': lines([10, 'mine']) } });
  write(site, { 'content/draft.mdx': 'draft\n' });
  const { output } = upgrade(site);
  write(site, { 'src/components/Tabs.astro': lines([10, 'both']) });
  assert.match(output, /git add -u && git cherry-pick --continue/);
  git(site, 'add', '-u');
  git(site, '-c', 'core.editor=true', 'cherry-pick', '--continue');
  assert.equal(git(site, 'status', '--porcelain'), '?? content/draft.mdx');
});

test('a version that only changes what is compared by hand is said, once', () => {
  const site = copy({ version: 2, record: true });
  git(engine, 'switch', '-qc', 'settings', versions[2]);
  write(engine, { 'wrangler.jsonc': '{ "name": "engine", "limits": {} }\n' });
  save(engine);
  git(engine, 'switch', '-q', 'main');
  const { status, output } = upgrade(site, '--to', 'settings');
  assert.equal(status, 0, output);
  assert.match(output, /to compare by hand\n {2}wrangler\.jsonc/);
  assert.match(upgrade(site, '--to', 'settings').output, /Up to date/);

  const bare = copy({ version: 2, record: true });
  rmSync(path.join(bare, 'node_modules'), { recursive: true });
  assert.match(upgrade(bare, '--to', 'settings').output, /New settings were not looked for/);
});

test('styles held back are followed up, even those the engine drops, and a merged branch stops nothing', () => {
  const site = copy();
  upgrade(site, '--keep-styles');
  git(site, 'switch', '-q', 'main');
  git(site, 'merge', '-q', '--ff-only', `duvlify-${versions[2].slice(0, 7)}`);
  git(engine, 'switch', '-qc', 'dropped', versions[2]);
  write(engine, { 'src/styles/tokens.css': null });
  save(engine);
  git(engine, 'switch', '-q', 'main');
  assert.equal(upgrade(site).status, 0);
  assert.equal(branchOf(site), `duvlify-${versions[2].slice(0, 7)}-2`);
  git(site, 'switch', '-q', 'main');
  assert.equal(upgrade(site, '--to', 'dropped').status, 0);
  assert.ok(!existsSync(path.join(site, 'src/styles/tokens.css')));
});

test('it refuses, and changes nothing, when it cannot be undone or understood', () => {
  const dirty = copy();
  write(dirty, { 'content/index.mdx': 'half written\n' });
  assert.match(upgrade(dirty).output, /Commit or stash/);
  assert.equal(read(dirty, 'content/index.mdx'), 'half written\n');

  /* With a conflict on top: the refusal comes first, and no conflict is announced. */
  const inTheWay = copy({ files: { 'src/components/Tabs.astro': lines([10, 'mine']) } });
  write(inTheWay, { 'src/components/New.astro': 'not committed\n' });
  const before = refsOf(inTheWay);
  const refused = upgrade(inTheWay);
  assert.equal(refused.status, 1);
  assert.match(refused.output, /not in Git[^]*src\/components\/New\.astro/);
  assert.equal(branchOf(inTheWay), 'main');
  assert.equal(refsOf(inTheWay), before);
  assert.equal(read(inTheWay, 'src/components/New.astro'), 'not committed\n');

  const hooked = copy();
  writeFileSync(path.join(hooked, '.git/hooks/post-checkout'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  assert.match(upgrade(hooked).output, /back on main/);
  assert.equal(branchOf(hooked), 'main');
  assert.equal(refsOf(hooked).split('\n').length, 1);

  assert.match(upgrade(copy({ files: { 'duvlify.json': 'not json' } })).output, /holds no version/);
  assert.match(upgrade(copy({ files: { 'duvlify.json': { version: 'a'.repeat(40) } } })).output, /is not a version found in/);
  assert.match(upgrade(copy(), '--to', 'nowhere').output, /Could not read nowhere/);
  const ahead = copy();
  upgrade(ahead);
  assert.match(upgrade(ahead, '--to', versions[0]).output, /newer than/);
  assert.match(upgrade(root).output, /No src\/docs\.config\.ts here/);

  const noGit = path.join(root, 'no-git');
  cpSync(path.join(engine, 'src'), path.join(noGit, 'src'), { recursive: true });
  assert.match(upgrade(noGit).output, /not in a Git repository/);

  const twice = copy();
  upgrade(twice);
  git(twice, 'switch', '-q', 'main');
  assert.match(upgrade(twice).output, /exists already/);
});

test('package.json is merged by key: the site keeps its name, its commands and its newer versions', () => {
  const base = { scripts: { build: 'a', test: 't', dropped: 'd' }, dependencies: { astro: '7.0.0', zod: '4.0.0', unused: '1.0.0', gone: '1.0.0' } };
  const site = { name: 'mine', scripts: { build: 'mine && a', test: 't', dropped: 'd', own: 'o' }, dependencies: { astro: '7.0.0', zod: '5.0.0', gone: '1.0.0', own: 'github:me/own#v1' }, devDependencies: {} };
  const next = { name: 'engine', scripts: { build: 'a2', test: 't2', fresh: 'f' }, dependencies: { astro: '7.10.0', zod: '4.6.0', unused: '2.0.0', added: '1.0.0' }, overrides: { ws: '^8' } };
  const { merged, kept } = mergePackage(base, site, next);
  assert.deepEqual(merged, {
    name: 'mine',
    scripts: { build: 'mine && a', test: 't2', own: 'o', fresh: 'f' },
    dependencies: { added: '1.0.0', astro: '7.10.0', own: 'github:me/own#v1', zod: '5.0.0' },
    devDependencies: {},
    overrides: { ws: '^8' },
  });
  assert.deepEqual(kept, ['build: mine && a, where Duvlify has a2', 'zod: 5.0.0, where Duvlify has 4.6.0']);

  const local = { dependencies: { astro: '1astro/astro', zod: 'workspace:*', unused: '1.5.0' } };
  const second = mergePackage(base, local, { dependencies: { astro: '7.10.0', zod: '4.6.0', unused: '2.0.0' } });
  assert.deepEqual(second.merged.dependencies, { astro: '1astro/astro', unused: '2.0.0', zod: 'workspace:*' });
  assert.equal(second.kept.length, 2);
  assert.deepEqual(second.moved, ['unused: 1.5.0, now 2.0.0']);
});

test('settings are named without reading lists as settings', () => {
  const source = "export const a = { b: 1, c: { d: [ { e: 1 } ] }, 'f-g': undefined } as const;\nexport const h = () => 1;\nexport interface I { j: string }\nconst hidden = 1;\n";
  assert.deepEqual([...settingsOf(source, ts)], ['a', 'a.b', 'a.c', 'a.c.d', 'a.f-g', 'h', 'I']);
});

test('the pages, the settings and the names of a site are never part of the engine', () => {
  for (const file of ['content/index.mdx', 'handbook/README.md', 'src/docs.config.ts', 'src/openapi.config.ts', 'src/logo.svg', 'src/styles/custom.css', 'wrangler.jsonc', 'public/favicon.svg', 'README.md', '.env']) {
    assert.ok(!isEngine(file), file);
  }
  for (const file of ['src/styles/tokens.css', 'worker/index.ts', 'astro.config.ts', 'scripts/upgrade.mjs']) assert.ok(isEngine(file), file);
});
