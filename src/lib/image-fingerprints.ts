/**
 * A replaced image shows at once, although its file keeps its name.
 *
 * Images in public/ are cached a day, then a week of stale grace
 * (public/_headers), under the name the author gave them. So a screenshot
 * replaced today stayed the old one for a returning reader, and reloading the
 * page did not help. After the build, every local image and video URL in the
 * HTML gets the first characters of its file's hash: `/images/x.webp?v=3f2a91c0`.
 * New bytes, new URL; the same bytes keep the URL, and the cache with it.
 *
 * Done on the built HTML rather than where each image is written, so a
 * component that writes an `<img>` of its own is covered without knowing it.
 * Only the query changes: the file, the Markdown twin and a link someone shared
 * keep their address. `astro dev` is untouched, since it caches nothing.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';

const MEDIA = /\.(?:webp|png|jpe?g|avif|gif|svg|mp4|webm)$/i;

/** A tag, quoted values included, so a `>` inside an alt text does not end it. */
const TAG = /<(?:img|source|video)\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi;

/** `html` with a fingerprint on each URL that `hash` knows; the others are left alone. */
export function fingerprintImages(html: string, hash: (url: string) => string | undefined) {
  const stamp = (url: string) => {
    if (!url.startsWith('/') || url.startsWith('//') || !MEDIA.test(url)) return url;
    const version = hash(url);
    return version ? `${url}?v=${version}` : url;
  };
  return html.replace(TAG, tag =>
    tag.replace(/(\s(src|poster|srcset)=")([^"]*)"/gi, (_, start: string, name: string, value: string) =>
      `${start}${name.toLowerCase() === 'srcset' ? value.replace(/[^\s,]+/g, stamp) : stamp(value)}"`));
}

/** Runs after `imageVariants`, which writes the narrow copies this one reads. */
export function imageFingerprints({ basePath = '' }: { basePath?: string } = {}): AstroIntegration {
  return {
    name: 'image-fingerprints',
    hooks: {
      'astro:build:done': ({ dir, logger }) => {
        const dist = fileURLToPath(dir);
        const known = new Map<string, string | undefined>();
        const hash = (url: string) => {
          if (known.has(url)) return known.get(url);
          const inDist = basePath && url.startsWith(`${basePath}/`) ? url.slice(basePath.length) : url;
          let file: string | undefined;
          try {
            file = path.join(dist, decodeURIComponent(inDist));
          } catch { /* a malformed escape names no file */ }
          const version = file && existsSync(file) && statSync(file).isFile()
            ? createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 8)
            : undefined;
          known.set(url, version);
          return version;
        };

        for (const name of readdirSync(dist, { recursive: true, encoding: 'utf8' })) {
          if (!name.endsWith('.html')) continue;
          const file = path.join(dist, name);
          const html = readFileSync(file, 'utf8');
          const stamped = fingerprintImages(html, hash);
          if (stamped !== html) writeFileSync(file, stamped);
        }
        logger.info(`${[...known.values()].filter(Boolean).length} images and videos carry their fingerprint`);
      },
    },
  };
}
