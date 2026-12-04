#!/usr/bin/env node
/**
 * Copies the narrow copies of wide images from dist/ into public/, next to their
 * original, so the next build only copies them instead of encoding them.
 *
 * src/lib/image-variants.ts makes these copies during `astro build`, one image
 * after another. A small site never notices. A site with 1,700 wide images spent
 * about 100 s on a laptop and 14 to 20 minutes on Workers Builds, where nothing
 * is cached and the limit is 20 (docs.softr.io, 2026-11-02). Committing the copies,
 * like the images themselves, takes that step out of the build. The build still
 * encodes any copy that is not committed yet, so forgetting this script costs
 * time, never a broken image.
 *
 *   npm run build && npm run images:variants     after adding wide images
 *
 * Only the copies a page asks for exist in dist/, because the build derives them
 * from the HTML. A copy already in public/ is left alone: after replacing an
 * image under the same name, delete its `.<width>w.` copy first.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { VARIANT_WIDTH } from '../src/lib/image-variants.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const PUBLIC = path.join(ROOT, 'public');
const NARROW = new RegExp(`\\.${VARIANT_WIDTH}w\\.(webp|avif|png|jpe?g)$`, 'i');

if (!existsSync(DIST)) {
  console.error('dist/ is missing. Run `npm run build` first.');
  process.exit(1);
}

const walk = dir => readdirSync(dir).flatMap(name => {
  const full = path.join(dir, name);
  return statSync(full).isDirectory() ? walk(full) : [full];
});

let copied = 0;
let kept = 0;
for (const file of walk(DIST).filter(name => NARROW.test(name))) {
  const target = path.join(PUBLIC, path.relative(DIST, file));
  /* Only next to an original under public/: a copy of a generated image would
     shadow the next build's own. */
  if (!existsSync(target.replace(NARROW, '.$1'))) continue;
  if (existsSync(target)) { kept++; continue; }
  mkdirSync(path.dirname(target), { recursive: true });
  copyFileSync(file, target);
  copied++;
}
console.log(`${copied} narrow copies added to public/, ${kept} already there.`);
