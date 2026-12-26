import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * A drawn picture, kept for the next build: share cards took 18 s of a build of 948 pages, all of
 * them the same as the day before (2026-12-26). `node_modules/.astro` is the folder Cloudflare gives
 * back to the next build. `from` is everything the picture depends on, the code that draws it
 * included: when any of it changes, the picture is drawn again.
 */
export async function keptPicture(from: unknown[], draw: () => Promise<Buffer>): Promise<Buffer> {
  const folder = path.resolve('node_modules/.astro/share-cards');
  const hash = createHash('sha256');
  for (const part of from) hash.update(Buffer.isBuffer(part) || typeof part === 'string' ? part : String(part)).update('\0');
  const file = path.join(folder, hash.digest('hex'));
  try {
    return await readFile(file);
  } catch {
    const picture = await draw();
    await mkdir(folder, { recursive: true });
    /* Under its name only once whole. */
    const part = `${file}.${process.pid}.part`;
    await writeFile(part, picture);
    await rename(part, file);
    return picture;
  }
}
