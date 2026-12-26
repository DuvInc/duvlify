/**
 * Makes every content image cheap to load and impossible to shift the layout.
 *
 * Two attributes and two numbers, applied automatically so an author never has
 * to remember them:
 *
 *   loading="lazy"     an image below the fold costs nothing until scrolled to.
 *   decoding="async"   decoding happens off the main thread, so a large
 *                      screenshot cannot delay first paint.
 *   width / height     intrinsic dimensions, read from the file itself. This is
 *                      the one that matters: without them the browser reserves
 *                      no space, and the article jumps when each image arrives.
 *                      Cumulative Layout Shift is a ranking signal, and it is
 *                      also just unpleasant to read.
 *
 * Dimensions come from the file in public/, so they cannot disagree with it.
 * A `<video>` gets the same width and height, read from its MP4 (mp4-size.ts),
 * because a screen recording jumps the page exactly as a screenshot would.
 *
 * That sentence used to be untrue, and the exception cost a real layout shift.
 * A bulk importer that re-encodes screenshots already knows the sizes it
 * produced, so it writes them to a manifest and this plugin trusted the
 * manifest ahead of the file — on the reasoning that re-deriving a number the
 * encoder already had meant parsing WebP's chunk layout for nothing.
 *
 * The flaw is that a manifest is a copy, and a copy goes stale. Replace one
 * screenshot without re-running the importer and the build keeps emitting the
 * old file's dimensions: a sibling site shipped `width="1265" height="1640"`
 * for an image that is actually 2398×1490, so the browser reserved a portrait
 * box for a landscape screenshot and the page jumped when it arrived — the
 * exact failure this plugin exists to prevent, caused by the optimisation meant
 * to serve it.
 *
 * So the file wins now, and the manifest is the fallback for anything the
 * sniffer cannot read. Parsing the chunk layout turned out to be twenty lines
 * (see `webpSize`), which is cheaper than a class of bug that only shows up as
 * a jumping page on someone else's deployment.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { basePath } from '../docs.config';
import { responsiveAttributes } from './image-variants';
import { mp4Size, type Size } from './mp4-size';
import type { Element, Root } from 'hast';

interface Parent {
  children?: unknown[];
}

const dimensions = new Map<string, Size | null>();

/** Written by the bulk importer, if there is one; absent until it has run. */
const manifest: Record<string, Size> = (() => {
  const file = path.resolve(process.cwd(), 'src/generated/image-manifest.json');
  if (!existsSync(file)) return {};
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
})();

/**
 * WebP dimensions, from whichever of the three chunk layouts the encoder used.
 *
 * Worth the twenty lines rather than a dependency, because WebP is the format
 * a screenshot should be in — and without this the plugin's whole purpose was
 * defeated for exactly those files. A hand-placed `.webp` got no width and no
 * height, so the browser reserved no space and the article jumped as each one
 * arrived. It only ever looked correct on a site whose bulk importer had left
 * an image manifest behind; the documented "sniffing the file is the fallback
 * for anything hand-placed" was true of PNG and SVG and of nothing else.
 *
 * All three layouts store width and height minus one, which is why each read
 * adds it back.
 */
function webpSize(header: Buffer): Size | null {
  const chunk = header.toString('ascii', 12, 16);

  /* Extended: 24-bit canvas dimensions, after a 1-byte flags field + 3 reserved. */
  if (chunk === 'VP8X') {
    return {
      width: header.readUIntLE(24, 3) + 1,
      height: header.readUIntLE(27, 3) + 1,
    };
  }

  /* Lossy: a 3-byte start code, then two 14-bit values with 2 scaling bits each. */
  if (chunk === 'VP8 ') {
    return {
      width: header.readUInt16LE(26) & 0x3fff,
      height: header.readUInt16LE(28) & 0x3fff,
    };
  }

  /* Lossless: 14 bits of width then 14 of height, packed into one little-endian
     word after the 1-byte signature. */
  if (chunk === 'VP8L') {
    const bits = header.readUInt32LE(21);
    return {
      width: (bits & 0x3fff) + 1,
      height: ((bits >> 14) & 0x3fff) + 1,
    };
  }

  return null;
}

/** Intrinsic size of a file in public/, or null if it cannot be determined. */
export function intrinsicSize(src: string) {
  if (dimensions.has(src)) return dimensions.get(src)!;

  let result: Size | null = null;
  /*
   * `src` is a URL and carries `basePath`; `public/` is a directory and does
   * not. On a site served under `/docs`, `/docs/screenshots/x.webp` lives at
   * `public/screenshots/x.webp`, so resolving the URL verbatim looks for a
   * `public/docs/` that has never existed — `existsSync` says no, the file is
   * never read, and every image silently falls through to whatever the manifest
   * happens to say. That is how a sibling site emitted a stale portrait size
   * for a landscape screenshot: not because the manifest was consulted first,
   * but because it was the only thing that could answer at all.
   */
  const onDisk = basePath && src.startsWith(`${basePath}/`) ? src.slice(basePath.length) : src;
  const file = path.resolve(process.cwd(), 'public', onDisk.replace(/^\//, ''));

  if (src.startsWith('/') && existsSync(file)) {
    if (file.endsWith('.svg')) {
      const source = readFileSync(file, 'utf8').slice(0, 2000);
      const rootTag = source.match(/<svg\b[^>]*>/i)?.[0] ?? '';
      const box = rootTag.match(/viewBox\s*=\s*["']\s*[\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)/);
      const width = rootTag.match(/\bwidth\s*=\s*["'](\d+(?:\.\d+)?)(?:px)?["']/i);
      const height = rootTag.match(/\bheight\s*=\s*["'](\d+(?:\.\d+)?)(?:px)?["']/i);
      if (width && height) result = { width: Math.round(Number(width[1])), height: Math.round(Number(height[1])) };
      else if (box) result = { width: Math.round(Number(box[1])), height: Math.round(Number(box[2])) };
    } else {
      const header = readFileSync(file);
      /* PNG stores its dimensions in the IHDR chunk, at a fixed offset. */
      if (header.length > 24 && header.toString('ascii', 1, 4) === 'PNG') {
        result = { width: header.readUInt32BE(16), height: header.readUInt32BE(20) };
      } else if (header.length > 30 && header.toString('ascii', 0, 4) === 'RIFF'
        && header.toString('ascii', 8, 12) === 'WEBP') {
        result = webpSize(header);
      } else if (/\.(mp4|m4v|mov)$/i.test(file)) {
        result = mp4Size(header);
      }
    }
  }

  /* Only if the file could not be read or its format is not one of those
     above. A manifest entry is a copy of what some earlier tool measured, so it
     is trusted last and never against the file's own answer. */
  result ??= manifest[src] ?? null;

  dimensions.set(src, result);
  return result;
}

/**
 * An image reaches this plugin in one of two shapes, and both occur in this
 * content set. `![alt](src)` becomes a hast element with `properties`; an
 * `<img>` written as JSX — which is how any image inside a `<Frame>` is
 * written — stays an MDX node with an `attributes` array. Handling only the
 * first silently skips exactly the images that matter most.
 */
interface JsxAttribute {
  type: string;
  name?: string;
  value?: unknown;
}
interface JsxNode {
  type: string;
  name?: string;
  attributes?: JsxAttribute[];
}

/**
 * A capture named `….2x.webp` (or png, jpg, avif) was taken on a retina screen:
 * it shows at its real size, half its pixels, capped at the column, instead of
 * being stretched to the column like every other image. A narrow panel captured
 * at 2x otherwise showed at nearly twice the size of the text around it
 * (docs.softr.io, 2026-11-06).
 */
const isRetina = (src: string) => /\.2x\.(webp|png|jpe?g|avif)$/i.test(src);
const displaySize = (src: string, size: Size | null) =>
  size && isRetina(src) ? { width: Math.round(size.width / 2), height: Math.round(size.height / 2) } : size;
const retinaStyle = (width: number) => `max-width: min(${width}px, 100%); margin-inline: auto`;

/**
 * Cloudflare's asset layer answers a path with a raw `@` (a CleanShot file
 * named `…@2x.webp`) with a 307 to the same path written `%40`: one extra round
 * trip per image (docs.softr.io, 2026-11-02). The page writes the encoded form.
 */
const encodeAt = (value: string) => value.replace(/@/g, '%40');

/** A screen recording written as an image, `![Adding a field](add-field.mp4)`. */
const isRecording = (src: string) => /\.mp4$/i.test(src);

const isJsx = (node: JsxNode, name: string) =>
  (node.type === 'mdxJsxFlowElement' || node.type === 'mdxJsxTextElement') && node.name === name;

const jsxValue = (node: JsxNode, name: string) => {
  const value = node.attributes?.find(a => a.type === 'mdxJsxAttribute' && a.name === name)?.value;
  return typeof value === 'string' ? value : undefined;
};

/**
 * A recording gets the same reserved box as a still. Its file is named either
 * on the element or on its first `<source>`, and both are common. Only the
 * size is added: `loading` and `decoding` are not video attributes, and
 * playback flags are the author's call.
 */
function applyToJsxVideo(node: JsxNode & { children?: unknown[] }) {
  if (jsxValue(node, 'width') || jsxValue(node, 'height')) return;
  const source = (node.children as JsxNode[] | undefined)?.find(child => isJsx(child, 'source'));
  const src = jsxValue(node, 'src') ?? (source && jsxValue(source, 'src'));
  const size = src && intrinsicSize(src);
  if (!size) return;
  (node.attributes ??= []).push(
    { type: 'mdxJsxAttribute', name: 'width', value: String(size.width) },
    { type: 'mdxJsxAttribute', name: 'height', value: String(size.height) },
  );
}

function applyToVideo(node: Element) {
  if (node.properties.width || node.properties.height) return;
  const source = node.children.find((child): child is Element =>
    child.type === 'element' && child.tagName === 'source');
  const src = node.properties.src ?? source?.properties.src;
  const size = typeof src === 'string' && intrinsicSize(src);
  if (!size) return;
  node.properties.width = size.width;
  node.properties.height = size.height;
}

function applyToJsx(node: JsxNode) {
  const attributes = (node.attributes ??= []);
  const named = (name: string) =>
    attributes.find(attribute => attribute.type === 'mdxJsxAttribute' && attribute.name === name);
  const set = (name: string, value: string | number) => {
    if (!named(name)) attributes.push({ type: 'mdxJsxAttribute', name, value: String(value) });
  };

  set('loading', 'lazy');
  set('decoding', 'async');

  const src = named('src')?.value;
  if (typeof src !== 'string') return;
  if (isRecording(src)) return jsxImageToVideo(node);
  const size = intrinsicSize(src);

  /* A narrower copy for phones, unless the author wrote their own srcset. */
  const responsive = !named('srcSet') && !named('srcset') && responsiveAttributes(src, size?.width);
  if (responsive) {
    set('srcset', encodeAt(responsive.srcset));
    set('sizes', responsive.sizes);
  }

  const shown = displaySize(src, size);
  if (shown && !named('width') && !named('height')) {
    set('width', shown.width);
    set('height', shown.height);
    if (shown !== size && !named('style')) set('style', retinaStyle(shown.width));
  }
  if (src.startsWith('/')) named('src')!.value = encodeAt(src);
}

/** The JSX twin of `imageToVideo`: `<img src="….mp4">` becomes a looping, silent video. */
function jsxImageToVideo(node: JsxNode) {
  const label = jsxValue(node, 'alt');
  node.name = 'video';
  node.attributes = (node.attributes ?? []).filter(a => !['alt', 'loading', 'decoding'].includes(String(a.name)));
  for (const flag of ['autoplay', 'loop', 'muted', 'playsinline']) node.attributes.push({ type: 'mdxJsxAttribute', name: flag, value: null });
  node.attributes.push({ type: 'mdxJsxAttribute', name: 'preload', value: 'metadata' });
  if (label) node.attributes.push({ type: 'mdxJsxAttribute', name: 'aria-label', value: label });
  applyToJsxVideo(node);
  /* After the size is read: the file on disk keeps its raw `@`. */
  const source = node.attributes.find(a => a.name === 'src');
  if (source && typeof source.value === 'string' && source.value.startsWith('/')) source.value = encodeAt(source.value);
}

function applyToElement(node: Element) {
  const src = node.properties.src;
  if (typeof src === 'string' && isRecording(src)) return imageToVideo(node, src);

  node.properties.loading ??= 'lazy';
  node.properties.decoding ??= 'async';
  if (typeof src !== 'string') return;
  const size = intrinsicSize(src);

  const responsive = !node.properties.srcSet && responsiveAttributes(src, size?.width);
  if (responsive) {
    node.properties.srcSet = encodeAt(responsive.srcset);
    node.properties.sizes = responsive.sizes;
  }

  const shown = displaySize(src, size);
  if (shown && !node.properties.width && !node.properties.height) {
    node.properties.width = shown.width;
    node.properties.height = shown.height;
    if (shown !== size && !node.properties.style) node.properties.style = retinaStyle(shown.width);
  }
  if (src.startsWith('/')) node.properties.src = encodeAt(src);
}

/**
 * Screen recordings are MP4 files, lighter than the GIF they replace. Written as
 * an image, one shows in the same box as a still: looping, silent, no controls,
 * and the alt text kept as its label.
 */
function imageToVideo(node: Element, src: string) {
  const label = typeof node.properties.alt === 'string' && node.properties.alt ? node.properties.alt : undefined;
  node.tagName = 'video';
  node.properties = {
    src: src.startsWith('/') ? encodeAt(src) : src,
    autoplay: true, loop: true, muted: true, playsinline: true, preload: 'metadata',
    ariaLabel: label,
  };
  const size = intrinsicSize(src);
  if (size) {
    node.properties.width = size.width;
    node.properties.height = size.height;
  }
}

interface ImageWrapperNode {
  type: string;
  tagName?: string;
  name?: string | null;
  value?: string;
  children?: ImageWrapperNode[];
}

function isImageOnly(node: ImageWrapperNode): boolean {
  const tag = node.tagName ?? node.name;
  if (tag === 'img') return true;
  if (tag !== 'p' && tag !== 'a' && tag !== 'picture') return false;
  const content = node.children?.filter(child =>
    !(child.type === 'text' && !child.value?.trim()) &&
    !(tag === 'picture' && (child.tagName ?? child.name) === 'source'),
  );
  return content?.length === 1 && isImageOnly(content[0]);
}

export function rehypeImages() {
  return (tree: Root) => {
    const visit = (node: Parent) => {
      if (!Array.isArray(node.children)) return;
      for (const child of node.children as (Element & JsxNode)[]) {
        if (!child) continue;
        if (child.type === 'element' && child.tagName === 'p' && isImageOnly(child)) {
          child.properties.dataImageOnly = true;
        }
        if (child.type === 'element' && child.tagName === 'img') applyToElement(child);
        else if (child.type === 'element' && child.tagName === 'video') applyToVideo(child);
        else if (isJsx(child, 'img')) applyToJsx(child);
        else if (isJsx(child, 'video')) applyToJsxVideo(child);
        /* Recurse regardless: most content images live inside a <Frame>, which
           is itself an MDX node rather than a plain element. */
        else visit(child as Parent);
      }
    };
    visit(tree);
  };
}
