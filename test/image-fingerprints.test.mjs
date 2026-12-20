import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { fingerprintImages } from '../src/lib/image-fingerprints.ts';
import { basePath } from '../src/docs.config.ts';

const DIST = path.resolve(import.meta.dirname, '..', 'dist');
const all = () => 'aaaaaaaa';

describe('image fingerprints', () => {
  test('src, srcset and poster carry one, whatever wrote the tag', () => {
    assert.equal(
      fingerprintImages('<img alt="a > b" srcset="/x.800w.webp 800w, /x.webp 1600w" src="/x.webp">', all),
      '<img alt="a > b" srcset="/x.800w.webp?v=aaaaaaaa 800w, /x.webp?v=aaaaaaaa 1600w" src="/x.webp?v=aaaaaaaa">',
    );
    assert.equal(
      fingerprintImages('<video poster="/p.jpg"><source src="/v.mp4"></video>', all),
      '<video poster="/p.jpg?v=aaaaaaaa"><source src="/v.mp4?v=aaaaaaaa"></video>',
    );
  });

  test('a remote image, a query of its own, a code sample and an unknown file are left alone', () => {
    for (const html of [
      '<img src="https://example.test/x.png">',
      '<img src="//example.test/x.png">',
      '<img src="/x.png?w=2">',
      '<code>&#x3C;img src="/x.png"></code>',
      '<img data-src="/x.png" alt="">',
    ]) assert.equal(fingerprintImages(html, all), html);
    assert.equal(fingerprintImages('<img src="/gone.png">', () => undefined), '<img src="/gone.png">');
  });

  test('every local image in the build names the bytes it serves', () => {
    const wrong = new Set();
    for (const name of readdirSync(DIST, { recursive: true, encoding: 'utf8' }).filter(name => name.endsWith('.html'))) {
      for (const [tag] of readFileSync(path.join(DIST, name), 'utf8').matchAll(/<(?:img|source|video)\b(?:"[^"]*"|'[^']*'|[^'">])*>/g)) {
        const urls = [...tag.matchAll(/\s(?:src|poster|srcset)="([^"]*)"/g)]
          .flatMap(([, value]) => value.split(',').map(part => part.trim().split(/\s/)[0]));
        for (const url of urls) {
          const [bare, version] = url.split('?v=');
          if (!/^\/(?!\/).*\.(webp|png|jpe?g|avif|gif|svg|mp4|webm)$/i.test(bare)) continue;
          const local = basePath && bare.startsWith(`${basePath}/`) ? bare.slice(basePath.length) : bare;
          const file = path.join(DIST, decodeURIComponent(local));
          if (!existsSync(file)) continue;
          const expected = createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 8);
          if (version !== expected) wrong.add(`${name}: ${url}`);
        }
      }
    }
    assert.deepEqual([...wrong], []);
  });
});
