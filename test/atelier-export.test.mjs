import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { builtinModules } from 'node:module';
import path from 'node:path';
import test from 'node:test';

const ROOT = path.resolve(import.meta.dirname, '..');
const SCRIPT = path.join(ROOT, 'scripts', 'prepare-atelier.mjs');

test('the export for Atelier201 builds, with the packages it names', t => {
  if (!existsSync(SCRIPT)) return t.skip('this distribution has no Atelier201 export');
  /* Nothing built it for a while: a step added to our own build reached the
     export too, and every site prepared from it failed to build. */
  const site = execFileSync(process.execPath, [SCRIPT], { cwd: ROOT, encoding: 'utf8' }).trim();
  t.after(() => rmSync(site, { recursive: true, force: true }));

  /* The build below borrows our node_modules, so a package the export forgets to name is looked for here. */
  const { dependencies } = JSON.parse(readFileSync(path.join(site, 'package.json'), 'utf8'));
  /* An exact version is refused by a host that is a patch behind us. */
  assert.deepEqual(Object.entries(dependencies).filter(([, version]) => !/^\^(\d+\.0|0\.\d+)\.0$/.test(version)), []);
  const code = ['src', 'scripts', 'worker']
    .flatMap(dir => readdirSync(path.join(site, dir), { recursive: true }).map(file => path.join(dir, file)))
    .filter(file => /\.(ts|mjs|astro)$/.test(file) && !file.includes('vendor'));
  const missing = new Set();
  for (const file of [...code, 'astro.config.ts']) {
    for (const [, name] of readFileSync(path.join(site, file), 'utf8').matchAll(/^\s*(?:import|export)\s(?!type\b)(?:[^'";]*\sfrom\s)?['"]([^'".][^'"]*)['"]/gm)) {
      const own = name.split('/').slice(0, name.startsWith('@') ? 2 : 1).join('/');
      if (/^(node|astro|virtual):/.test(name) || builtinModules.includes(own) || own in dependencies) continue;
      missing.add(`${own} (${file})`);
    }
  }
  assert.deepEqual([...missing], []);

  symlinkSync(path.join(ROOT, 'node_modules'), path.join(site, 'node_modules'));
  execFileSync(process.execPath, [path.join(ROOT, 'node_modules/astro/bin/astro.mjs'), 'build'], { cwd: site, encoding: 'utf8', stdio: 'pipe' });
  assert.ok(existsSync(path.join(site, 'dist', 'index.html')));
});
