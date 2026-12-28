import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

import { codeMarks } from '../src/lib/code-marks.ts';
import { cssColor, cssCounter, cssCustomProperties, cssNumber } from '../src/lib/css-value.ts';
import { mp4Size } from '../src/lib/mp4-size.ts';
import { ROUTE_HEADERS, routeHeaderRules } from '../src/lib/route-headers.ts';
import { rehypeInlineLinks } from '../src/lib/rehype-inline-links.ts';
import { rehypeWrapTables } from '../src/lib/rehype-wrap-tables.ts';
import { slugify } from '../src/lib/slug.ts';

/**
 * A `_headers` rule as Cloudflare matches it: `:name` is one path segment and
 * the trailing `*` is the rest of the path. Not only a trailing splat: a rule
 * such as `/:section/images/*` is valid, and a test that only understood
 * `/prefix/*` reported it as matching nothing.
 */
const headerRuleRegex = rule =>
  new RegExp(
    `^${rule
      .split(/(:[A-Za-z_]\w*|\*)/)
      .map(part => (part === '*' ? '.*' : part.startsWith(':') ? '[^/]+' : part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')))
      .join('')}$`,
  );

/** `/*.webp`: every file with that extension, at any depth. */
const isExtensionRule = rule => /^\/\*\.[a-z0-9]+$/i.test(rule);

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC = path.join(ROOT, 'src');
const distDir = path.join(ROOT, 'dist');
/* The page that renders the whole component vocabulary, and therefore the one
   worth asserting against: if a primitive stops emitting what the interface
   scripts look for, it breaks here first. Point these at your own gallery if you
   replace this site's content — the tests skip cleanly when the page is absent
   rather than failing a site that has no such page. */
const htmlPath = path.join(ROOT, 'dist', 'reference', 'components', 'index.html');
const markdownPath = path.join(ROOT, 'dist', 'reference', 'components.md');

const sourceFiles = (dir = SRC) =>
  readdirSync(dir, { withFileTypes: true }).flatMap(item => {
    const next = path.join(dir, item.name);
    if (item.isDirectory()) return sourceFiles(next);
    return /\.(astro|ts)$/.test(item.name) ? [next] : [];
  });

const relative = file => path.relative(ROOT, file);

test('the gallery renders image-only Markdown frames with and without captions', { skip: !existsSync(htmlPath) }, () => {
  const html = readFileSync(htmlPath, 'utf8');
  const frames = [...html.matchAll(/<div class="frame-content"><p data-image-only(?:="[^"]*")?><img[^>]*src="[^"]*\/(frame-demo|frame-dashboard)\.svg(?:\?v=\w+)?"[^>]*><\/p><\/div>\s*(<figcaption[^>]*>)?/g)];
  assert.deepEqual(frames.map(frame => [frame[1], Boolean(frame[2])]), [
    ['frame-demo', true],
    ['frame-dashboard', false],
  ]);
});

test('every API endpoint renders its response details once without an authored component', () => {
  const manifest = JSON.parse(readFileSync(path.join(distDir, 'agent-manifest.json'), 'utf8'));
  for (const page of manifest.pages.filter(page => page.type === 'api-endpoint')) {
    const html = readFileSync(path.join(distDir, page.id, 'index.html'), 'utf8');
    assert.equal([...html.matchAll(/<section[^>]*data-api-response-details/g)].length, 1, page.id);
    assert.match(html, /data-api-central-response-panel=/, page.id);
  }
});

/*
 * The unit tests below cover the logic that has no markup: what a component
 * accepts, and what it refuses. The build-output tests after them cover what
 * only exists once Astro has run. Both matter — a sanitiser that is correct in
 * isolation is still worthless if no component calls it, which is what the
 * source guards at the end check.
 */

describe('css-value: what a page is allowed to put in a style attribute', () => {
  test('accepts every notation a colour is legitimately written in', () => {
    for (const value of [
      '#fff',
      '#8b5cf6',
      '#8b5cf680',
      'rebeccapurple',
      'rgb(139 92 246 / 0.5)',
      'hsl(258, 90%, 66%)',
      'oklch(62% 0.21 292)',
      'var(--accent)',
      'color-mix(in srgb, var(--accent) 40%, transparent)',
    ]) {
      assert.equal(cssColor(value), value, `${value} should be accepted`);
    }
  });

  test('refuses a value that could become a second declaration', () => {
    /* The whole point: a `;` ends the colour and starts a property the author
       never wrote, and everything after it applies to the same element. */
    assert.equal(cssColor('red;position:fixed;inset:0'), undefined);
    assert.equal(cssColor('red;background:black'), undefined);
  });

  test('refuses a value that would fetch from another server', () => {
    assert.equal(cssColor('url(https://example.test/pixel.png)'), undefined);
    assert.equal(cssColor('URL ( https://example.test )'), undefined);
  });

  test('refuses markup, quotes and anything that is not a string', () => {
    assert.equal(cssColor('"><script>alert(1)</script>'), undefined);
    assert.equal(cssColor("red'"), undefined);
    assert.equal(cssColor(''), undefined);
    assert.equal(cssColor('   '), undefined);
    assert.equal(cssColor(undefined), undefined);
    assert.equal(cssColor(42), undefined);
    assert.equal(cssColor('#' + 'a'.repeat(120)), undefined, 'an absurd length is not a colour');
  });

  test('trims, so an author\'s stray whitespace is not a rejection', () => {
    assert.equal(cssColor('  #8b5cf6 '), '#8b5cf6');
  });

  test('cssCounter quotes an integer and drops everything else', () => {
    assert.equal(cssCounter(5), "'5'");
    assert.equal(cssCounter('7'), "'7'");
    assert.equal(cssCounter(3.9), "'3'");
    assert.equal(cssCounter(undefined), undefined);
    assert.equal(cssCounter(''), undefined);
    /* A step number is `content:`, so an unquoted injection here would be read
       as CSS rather than as text. */
    assert.equal(cssCounter("1'; color: red; content: '"), undefined);
    assert.equal(cssCounter('not a number'), undefined);
  });

  test('cssCustomProperties keeps only well-formed custom properties', () => {
    assert.equal(
      cssCustomProperties({ '--tree-highlight': '#8b5cf6' }),
      '--tree-highlight:#8b5cf6',
    );
    assert.equal(
      cssCustomProperties('--tree-highlight: #8b5cf6'),
      '--tree-highlight:#8b5cf6',
    );
    /* A real property is not a custom property: only `--x` may be set this way,
       so a component's style prop can never move or hide an element. */
    assert.equal(cssCustomProperties({ position: 'fixed' }), undefined);
    assert.equal(cssCustomProperties({ '--x': 'url(https://example.test)' }), undefined);
    assert.equal(cssCustomProperties(undefined), undefined);
    assert.equal(cssCustomProperties({}), undefined);
  });
});

describe('codeMarks: the lines a fence points at', () => {
  test('reads marks, additions and removals apart, in any order', () => {
    const { mark, ins, del } = codeMarks('title="a {9}.ts" ins={3} {1,4-6} del={2}', 6);
    assert.deepEqual([[...mark], [...ins], [...del]], [[1, 4, 5, 6], [3], [2]]);
  });

  test('a fence with no marks has none', () => {
    const { mark, ins, del } = codeMarks('title="src/client.ts"', 3);
    assert.equal(mark.size + ins.size + del.size, 0);
  });

  test('refuses a line the block does not have, and a backwards range', () => {
    assert.throws(() => codeMarks('ins={4}', 3), /line 4/);
    assert.throws(() => codeMarks('{6-4}', 9), /not a range/);
    assert.throws(() => codeMarks('{1-999999999999}', 9), /line 999999999999/);
    assert.throws(() => codeMarks('ins={2} del={1-3}', 9), /line 2 is both/);
  });
});

test('cssNumber clamps a number and drops everything else', () => {
  assert.deepEqual([cssNumber('12.5', 0, 100), cssNumber(140, 0, 100), cssNumber('1;color:red', 0, 100), cssNumber('', 0, 100)], [12.5, 100, undefined, undefined]);
});

describe('slugify: a label that has to survive becoming an anchor', () => {
  test('turns a date written for a reader into a usable fragment', () => {
    assert.equal(slugify('August 3, 2026'), 'august-3-2026');
    assert.equal(slugify('2026-08-03'), '2026-08-03');
  });

  test('drops punctuation and collapses whitespace', () => {
    assert.equal(slugify('Guard metrics: what changed?'), 'guard-metrics-what-changed');
    assert.equal(slugify('  spaced   out  '), 'spaced-out');
  });

  test('keeps letters outside ASCII', () => {
    assert.equal(slugify('Évaluation à froid'), 'évaluation-à-froid');
  });
});

/* ── The built site ──────────────────────────────────────────────────────── */

describe('component authoring contract', () => {
  test('the gallery exercises the rich component primitives', t => {
    if (!existsSync(htmlPath)) return t.skip('this distribution has no component gallery');
    const html = readFileSync(htmlPath, 'utf8');
    for (const marker of [
      'badge-stroke',
      'color-table-row',
      'data-content-view',
      'data-mermaid-actions="true"',
      'data-right-rail-content',
      'data-tab-sync',
    ]) {
      assert.ok(html.includes(marker), `component gallery does not render ${marker}`);
    }
  });

  test('Visibility serves opposite content to people and agents', t => {
    if (!existsSync(markdownPath)) return t.skip('this distribution has no component gallery');
    const html = readFileSync(htmlPath, 'utf8');
    const markdown = readFileSync(markdownPath, 'utf8');
    /* The two halves of the <Visibility> pair on that page. They are ordinary
       prose rather than a fixture string, so the assertion tracks what a reader
       actually gets — but it does mean rewording that passage means reworking
       this line. */
    const human = 'You are reading the rendered page';
    const agent = 'You are reading the Markdown twin';

    assert.ok(html.includes(human), 'human-only content is absent from HTML');
    assert.ok(!html.includes(agent), 'agent-only content leaked into HTML');
    assert.ok(!markdown.includes(human), 'human-only content leaked into Markdown');
    assert.ok(markdown.includes(agent), 'agent-only content is absent from Markdown');
  });

  test('member-expression aliases leave clean Markdown', t => {
    if (!existsSync(markdownPath)) return t.skip('this distribution has no component gallery');
    const markdown = readFileSync(markdownPath, 'utf8');
    assert.ok(markdown.includes('`app/`'), 'Tree.Folder did not become a Markdown folder');
    assert.ok(markdown.includes('**Accent**'), 'Color.Item did not become a Markdown colour entry');

    /* Leakage means a tag that survived rendering. A tag *named* in prose —
       ``<Color.Item>`` in a sentence describing it — is the opposite: it is a
       page documenting the component, which is exactly what this page does. Strip
       code spans and fences first, or the reference page can never mention the
       thing it references. */
    const prose = markdown
      .replace(/```[\s\S]*?```/g, '')
      .replace(/`[^`\n]*`/g, '');
    assert.doesNotMatch(prose, /<(?:Color|Tree)\./, 'component member syntax leaked into Markdown');
    assert.doesNotMatch(prose, /<(?:View|Panel|Mermaid)\b/, 'a component tag leaked into Markdown');
  });

  test('figures keep all their words in the Markdown twin', t => {
    if (!existsSync(markdownPath)) return t.skip('this distribution has no component gallery');
    /* Text held in an attribute vanishes from the twin unless its handler
       writes it, and nothing else would notice. */
    const prose = readFileSync(markdownPath, 'utf8').replace(/^(`{3,})mdx[\s\S]*?^\1$/gm, '');
    for (const expected of [
      '1. **Visits**: Pointing at a line lights its zone.',
      '**If: Accept: text/markdown**',
      'Read this page as a first-time reader.\nList each sentence you had to read twice.',
      '**A point of view**: It stops the model',
      'Answer: Where its file sits in content/. There is no path field',
      '- One passage: **Can the reader lose something?**',
      '- **Danger**: Place it before the step',
      '**Prefer**',
      '1. **Type a word**: Press',
      '3. **Read the answer**: The section',
      'Then back to step 1: At the next release.',
      '1. **Write**: One MDX file',
      '**Weight of a page, as Markdown**',
      '- **4**: shapes of chart',
      '> The idea is that a Markdown-formatted document',
      '> [**John Gruber**](https://daringfireball.net/projects/markdown/), Creator of Markdown',
    ]) assert.ok(prose.includes(expected), `the twin lost: ${expected}`);
    assert.match(prose, /\| Editor +\| Yes +\| Yes +\| With a review +\| No +\|/);
    assert.doesNotMatch(prose.replace(/`[^`\n]*`/g, ''), /<(?:Pins?|Flow|Hub|Prompt|DataTable|Quiz|Question|Option|Decide|Ask|Answer|Outcome|Versus|Side|Tour|TourStop|Matrix|Chart|Stats?|Quote)/);
  });

  test('a change in a fence shows on the page and reads as a diff in the twin', t => {
    const page = path.join(distDir, 'reference', 'code-and-diagrams');
    if (!existsSync(`${page}.md`)) return t.skip('this distribution has no such page');
    const html = readFileSync(path.join(page, 'index.html'), 'utf8');
    for (const marker of ['line line-mark', 'line line-del', 'line line-ins']) assert.ok(html.includes(marker), marker);
    assert.match(readFileSync(`${page}.md`, 'utf8'), /```diff title="src\/client\.ts"\n[\s\S]*?\n- +timeout: 5_000,\n\+ +timeout: 30_000,/);
  });

  test('a changelog label is linkable however it is written', t => {
    if (!existsSync(htmlPath)) return t.skip('this distribution has no component gallery');
    const html = readFileSync(htmlPath, 'utf8');
    /* The label reads "August 3, 2026"; the anchor has to be a fragment, or the
       permalink beside every entry points at nothing. */
    assert.ok(
      html.includes('id="august-3-2026-what-changed"') && html.includes('href="#august-3-2026-what-changed"'),
      'an <Update> label was used verbatim as an id instead of being slugified',
    );
    assert.ok(html.includes('id="august-3-2026"'), 'the published date-only changelog link stopped resolving');
  });
});

describe('the site-wide banner', () => {
  /* Any built page carries the shell, so this asserts the banner's geometry
     rather than anything about the page it reads. */
  const anyPage = htmlPath;

  test('reserves the space it occupies through one token', t => {
    if (!existsSync(anyPage)) return t.skip('nothing built');
    const html = readFileSync(anyPage, 'utf8');
    const configured = html.includes('data-global-banner');
    if (!configured) return t.skip('this distribution configures no banner');

    /* The flag has to be on <html>: `scroll-padding-top` is set there, and a
       flag on <body> is invisible to it. */
    assert.match(html, /<html[^>]*data-has-global-banner/, 'the banner flag is not on the root element');
  });

  test('every displaced offset is derived, not written out', () => {
    const tokens = readFileSync(path.join(SRC, 'styles', 'tokens.css'), 'utf8');
    const shell = readFileSync(path.join(SRC, 'styles', 'shell.css'), 'utf8');

    assert.match(tokens, /--banner-h:\s*0px/, 'the banner height token has no zero default');
    assert.match(tokens, /:root\[data-has-global-banner\][^}]*--banner-h:\s*var\(--banner-min\)/s);

    /* The strip's floor and the space the shell reserves must be two tokens.
       One token means the measured height can never fall below the floor it
       itself sets, which is how a wrapped banner stayed tall after the window
       widened again. */
    assert.match(shell, /\.global-banner\s*\{[^}]*min-height:\s*var\(--banner-min\)/s,
      'the strip takes its floor from --banner-h, which cannot shrink once measured');
    assert.doesNotMatch(shell, /\.global-banner\s*\{[^}]*min-height:\s*var\(--banner-h\)/s);

    /* Each of these is a place the strip pushes something down. They live in
       three media queries, which is exactly why they are asserted together:
       fixing them one at a time is how half of them stayed unfixed. */
    for (const rule of [
      /scroll-padding-top:\s*calc\(var\(--shell-top\)/,
      /\.topbar\s*\{[^}]*inset:\s*var\(--banner-h\)/s,
      /\.categorybar\s*\{[^}]*top:\s*calc\(var\(--banner-h\)/s,
      /\.mobile-pagebar\s*\{[^}]*top:\s*calc\(var\(--banner-h\)/s,
      /padding-top:\s*calc\(var\(--banner-h\)\s*\+\s*var\(--header\)\s*\+\s*var\(--mobile-pagebar\)\)/,
      /unified-sidebar'\]\s*\{\s*--shell-top:\s*calc\(var\(--banner-h\)/s,
    ]) {
      assert.match(shell, rule, `a fixed offset does not account for --banner-h: ${rule}`);
    }
    assert.match(
      tokens,
      /--shell-top:\s*calc\(var\(--banner-h\)/,
      'the shared shell offset does not account for --banner-h',
    );
  });
});

/*
 * Guards, not assertions about behaviour: each of these is a mistake that was
 * made once, is invisible in review, and is one grep away from never recurring.
 */
describe('source guards', () => {
  test('every component an author can write is in the vocabulary', t => {
    const page = path.join(ROOT, 'content/reference/components.mdx');
    if (!existsSync(page)) return t.skip('this distribution has no component reference');
    const source = readFileSync(path.join(SRC, 'components', 'mdx-components.ts'), 'utf8');
    const names = [...source.slice(source.indexOf('export const mdxComponents')).matchAll(/^ {2}([A-Z]\w+)[,:]/gm)].map(match => match[1]);
    assert.ok(names.length > 50, 'no component list was read');
    const text = readFileSync(page, 'utf8').split('## Callouts')[0];
    /* Written by the API reference itself, never by an author. */
    const internal = ['ApiRequestDetails', 'ApiResponseDetails'];
    const missing = names.filter(name => !internal.includes(name) && !text.includes(`\`${name}\``));
    assert.deepEqual(missing, [], 'registered, but absent from the vocabulary table');
  });

  test('Mermaid draws with the classic look, not the library default', () => {
    /* Mermaid 12 changed the default look to `neo` (hard corners, a drop shadow
       on every node). Nothing breaks and the diagram still renders, so only a
       person looking at the page would notice. The look is pinned in the one
       place that configures Mermaid. */
    const source = readFileSync(path.join(ROOT, 'src', 'scripts', 'mermaid.ts'), 'utf8');
    assert.match(source, /look:\s*'classic'/);
  });

  test('the fixed bars are solid: no backdrop-filter on the top, category or mobile page bar', () => {
    /* A blurred fixed bar is redrawn on every scroll frame, and two stacked
       ones flickered on Mac browsers (docs.softr.io, 2026-12-04). The bars were
       92% opaque, so the blur showed almost nothing. Dialog backdrops keep theirs:
       they do not sit over a scrolling page. */
    const shell = readFileSync(path.join(SRC, 'styles', 'shell.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ' ');
    const offenders = [...shell.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, selector, body]) => /\.(topbar|categorybar|mobile-pagebar)\b/.test(selector) && /backdrop-filter/.test(body))
      .map(([, selector]) => selector.trim());
    assert.deepEqual(offenders, []);
  });

  test('every _redirects rule points at something the build produced', () => {
    /*
     * The companion to the `_headers` guard below, for the file whose failure is
     * louder and no more visible from here.
     *
     * `_redirects` exists so that a restructure does not break a published URL.
     * A rule whose target has since been renamed keeps redirecting — to a 404,
     * which is strictly worse than the 404 the rule was added to prevent: the
     * old URL now reports a permanent move to a page that is not there, and
     * `curl` on the old path returns 301 and looks healthy. Nothing in the build
     * output, and nothing in Cloudflare, mentions it.
     *
     * Only local targets are judged. An off-site destination cannot be checked
     * against `dist/`, and a rule with a `:placeholder` or a `*` in it is a
     * pattern rather than a path — both are skipped rather than guessed at.
     */
    if (!existsSync(distDir)) return;

    /* Stripped from every target before it is looked up, because the two sides
       disagree about it on a subpath deployment. `_redirects` is evaluated by
       Cloudflare against the incoming request, so its paths carry `basePath`,
       while `dist/` is written without it — the same asymmetry the Worker
       handles by stripping the prefix before `ASSETS.fetch()`. Without this the
       guard would report every rule of a site served under a subpath as broken,
       which is worse than not having it: a fork's first CI run would fail on
       correct configuration. */
    const basePath = (readFileSync(path.join(SRC, 'docs.config.ts'), 'utf8')
      .match(/export const basePath = '([^']*)'/) ?? [, ''])[1];

    const rules = readFileSync(path.join(ROOT, 'public', '_redirects'), 'utf8')
      .split('\n')
      .map(line => line.trim())
      .filter(line => line && !line.startsWith('#'))
      .map(line => line.split(/\s+/))
      .filter(([from, to]) => from && to);

    /* Astro builds in directory format with `trailingSlash: 'never'`, so a page
       target is a directory holding index.html, while /sitemap.xml and friends
       are files. Accept either, and let a bare extension answer for itself. */
    const built = target => {
      const inBase = basePath && (target === basePath || target.startsWith(`${basePath}/`));
      const withoutBase = inBase ? target.slice(basePath.length) : target;
      const relative = withoutBase.replace(/^\//, '');
      if (!relative) return true;
      return (
        existsSync(path.join(distDir, relative, 'index.html')) ||
        existsSync(path.join(distDir, `${relative}.html`)) ||
        existsSync(path.join(distDir, relative))
      );
    };

    const broken = rules
      .filter(([, to]) => to.startsWith('/') && !/[:*]/.test(to))
      .filter(([, to]) => !built(to))
      .map(([from, to]) => `${from} -> ${to}`);

    assert.deepEqual(
      broken,
      [],
      'these _redirects rules send a published URL to a path this build does not ' +
        'contain, so the old link answers 301 and then 404',
    );
  });

  test('every _headers rule matches something the build produced', () => {
    /*
     * A `_headers` rule that matches nothing is invisible. Cloudflare does not
     * warn about it; the asset simply keeps the platform default of
     * `max-age=0, must-revalidate`, and the file still *looks* correct.
     *
     * That is exactly how a sibling site served under `/docs` shipped
     * `/docs/_astro/*` rules. The Worker strips `site.basePath` before calling
     * `ASSETS.fetch()`, so matching happens against the built path — every
     * fingerprinted asset was revalidated on every page view for as long as
     * nobody measured it, while the catch-all `/*` block kept applying and made
     * the file read as though it worked.
     *
     * Checking against `dist/` rather than against the config catches the whole
     * family at once: a basePath prefix, a renamed directory, a typo, a rule
     * kept after the thing it covered was deleted.
     */
    if (!existsSync(distDir)) return; // built by `npm test`; skipped on a bare checkout

    const built = [];
    const walk = dir => {
      for (const item of readdirSync(dir, { withFileTypes: true })) {
        const next = path.join(dir, item.name);
        if (item.isDirectory()) walk(next);
        else built.push(`/${path.relative(distDir, next).split(path.sep).join('/')}`);
      }
    };
    walk(distDir);

    const rules = readFileSync(path.join(ROOT, 'public', '_headers'), 'utf8')
      .split('\n')
      .map(line => line.trim())
      /* A rule is a line starting with `/`; everything else is a comment or an
         indented header. `/*` is the catch-all and matches by definition. */
      .filter(line => line.startsWith('/') && line !== '/*');

    /* A rule by extension (`/*.avif`) is a policy for a kind of file, written
       before any such file exists, so matching nothing is its normal state.
       It also cannot carry the prefix mistake this test is for. */
    const dead = rules
      .filter(rule => !isExtensionRule(rule))
      .filter(rule => !built.some(file => headerRuleRegex(rule).test(file)));

    assert.deepEqual(
      dead,
      [],
      'these _headers rules match no built file, so their headers are never sent',
    );
  });

  test('the headers each route sets reach the built _headers', () => {
    /*
     * A route's Response headers exist in `astro dev` only: the build writes the
     * body and drops them. /openapi.json went out as plain `application/json`
     * with no CORS header, and the Atom feed as `application/xml`, while the
     * route code said otherwise. The rules are appended at build time from
     * src/lib/route-headers.ts; this checks they arrived.
     */
    if (!existsSync(distDir)) return;
    const built = [];
    const walk = dir => {
      for (const item of readdirSync(dir, { withFileTypes: true })) {
        const next = path.join(dir, item.name);
        if (item.isDirectory()) walk(next);
        else built.push(`/${path.relative(distDir, next).split(path.sep).join('/')}`);
      }
    };
    walk(distDir);
    const expected = routeHeaderRules(built);
    assert.ok(expected.includes('/llms.txt'), 'the build wrote no llms.txt, so this test checks nothing');
    assert.ok(
      readFileSync(path.join(distDir, '_headers'), 'utf8').includes(expected),
      'dist/_headers is missing the generated route rules: is routeHeaders() in astro.config.ts?',
    );
  });

  test('no route sets a header outside src/lib/route-headers.ts', () => {
    const routes = [];
    const walk = dir => {
      for (const item of readdirSync(dir, { withFileTypes: true })) {
        const next = path.join(dir, item.name);
        if (item.isDirectory()) walk(next);
        /* An image route's type is its extension, which every host gets right. */
        else if (/\.ts$/.test(item.name) && !/\.png\.ts$/.test(item.name)) routes.push(next);
      }
    };
    walk(path.join(SRC, 'pages'));
    const own = routes
      .filter(file => /['"](Content-Type|Access-Control-Allow-Origin)['"]\s*:/i.test(readFileSync(file, 'utf8')))
      .map(file => path.relative(ROOT, file));
    assert.deepEqual(own, [], 'these routes set headers that only `astro dev` would send. Add them to ROUTE_HEADERS and use headersFor()');
    assert.ok(Object.keys(ROUTE_HEADERS).length > 0);
  });

  test('no hand-written _headers rule repeats a generated header', () => {
    /* Cloudflare applies every matching rule, and `! Name` in a later rule does
       not cancel an earlier one. A sibling site kept a hand-written OpenAPI rule
       next to the generated one and sent each header twice. */
    const repeated = [];
    let rule = null;
    for (const line of readFileSync(path.join(ROOT, 'public', '_headers'), 'utf8').split('\n')) {
      if (line.startsWith('/')) rule = line.trim();
      else if (rule && /^\s+[A-Za-z-]+:/.test(line)) {
        const name = line.trim().split(':')[0].toLowerCase();
        if (Object.keys(ROUTE_HEADERS[rule] ?? {}).some(key => key.toLowerCase() === name)) repeated.push(`${rule} ${name}`);
      }
    }
    assert.deepEqual(repeated, [], 'remove these from public/_headers: src/lib/route-headers.ts already sets them');
  });

  test('no engine code names this project', () => {
    /*
     * A fork keeps src/ and worker/ in step with upstream, so a project name in
     * engine code either ships to the fork's readers (browser storage keys, the
     * 404 copy) or forks the file. softr-docs found five such names on its first
     * sync. Values belong in docs.config.ts; comments are history and may name it.
     */
    const files = [];
    const walk = dir => {
      for (const item of readdirSync(dir, { withFileTypes: true })) {
        const next = path.join(dir, item.name);
        if (item.isDirectory()) walk(next);
        else if (/\.(ts|astro|mjs)$/.test(item.name)) files.push(next);
      }
    };
    walk(SRC);
    walk(path.join(ROOT, 'worker'));
    const allowed = new Set(['docs.config.ts', 'openapi.config.ts'].map(name => path.join(SRC, name)));
    const named = files
      .filter(file => !allowed.has(file))
      .flatMap(file => readFileSync(file, 'utf8').split('\n')
        .map((line, index) => ({ line: line.trim(), at: `${path.relative(ROOT, file)}:${index + 1}` }))
        .filter(({ line }) => /duvlify/i.test(line) && !/^(\*|\/\/|\/\*|<!--)/.test(line))
        .map(({ line, at }) => `${at}: ${line}`));
    assert.deepEqual(named, [], 'move these values to src/docs.config.ts');
  });

  test('no _headers rule has a second splat, which Cloudflare silently ignores', () => {
    // `_headers` allows one splat per rule. A second one is not an error: the
    // rule just never applies, its files serve at `max-age=0` and nothing says
    // so. A one-segment wildcard is spelled `:name`, as in /:section/images/x.
    const rules = readFileSync(path.join(ROOT, 'public', '_headers'), 'utf8')
      .split('\n')
      .map(line => line.trim())
      .filter(line => line.startsWith('/'));
    assert.deepEqual(rules.filter(rule => (rule.match(/\*/g) ?? []).length > 1), []);
  });

  test('every file the Worker never sees has an explicit cache rule', () => {
    /*
     * The inverse of the guard above, and the mistake that is easier to make:
     * adding a file to `public/`, excluding it from `run_worker_first` so it
     * skips the Worker invocation, and never giving it a `Cache-Control` rule.
     * Nothing fails. The file serves correctly, forever, at Cloudflare's
     * platform default of `max-age=0, must-revalidate` — which is right for a
     * page that changes and silently wrong for an image that does not, and
     * there is no build output, no header, and no test failure to notice it by.
     *
     * This happened twice: `frame-demo.svg` and `sitemap.xsl` had neither rule
     * from the day `run_worker_first` first excluded them, and the images added
     * for the homepage screenshot and its share card repeated it immediately.
     * Both are now covered — this test is what keeps the next one from joining
     * them unnoticed.
     *
     * `_astro/*`, exempt below, is Astro's own fingerprinted bundle: its name
     * changes with its bytes, so `immutable` is correct and already present.
     * `og/*` and `og.png` are the generated per-page cards, also already ruled.
     */
    if (!existsSync(distDir)) return;

    const wranglerConfig = readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8');
    const excluded = [...wranglerConfig.matchAll(/"!(\/[^"]+)"/g)].map(match => match[1]);

    const headerRules = readFileSync(path.join(ROOT, 'public', '_headers'), 'utf8')
      .split('\n')
      .map(line => line.trim())
      .filter(line => line.startsWith('/') && line !== '/*');

    /* `run_worker_first` spells a one-segment wildcard as `*` mid-path, where
       `_headers` needs a `:name` placeholder (a second splat is not allowed
       there), so both are brought to one spelling before comparing. */
    const shape = rule => rule.replace(/:[A-Za-z_]\w*/g, ':_').replace(/\/\*(?=\/)/g, '/:_');
    const covered = pattern => headerRules.some(rule => shape(rule) === shape(pattern));

    const uncovered = excluded.filter(pattern => !covered(pattern));

    assert.deepEqual(
      uncovered,
      [],
      'these paths skip the Worker but have no _headers rule, so they serve at ' +
        "Cloudflare's max-age=0 default — add a Cache-Control rule for each",
    );

    /* And the other way for media: a format given a cache rule but not
       excluded still costs a Worker invocation on every request. */
    const routedMedia = headerRules
      .filter(isExtensionRule)
      .filter(rule => !excluded.includes(rule));

    assert.deepEqual(
      routedMedia,
      [],
      'these formats have a _headers rule but still run the Worker first: ' +
        'add "!<rule>" to run_worker_first in wrangler.jsonc',
    );
  });

  test('no media rule is appended to the bundle\'s immutable Cache-Control', () => {
    /*
     * `_headers` rules combine in file order rather than the most specific one
     * winning. An image imported into a page is emitted under `/_astro/`, so it
     * matches both its extension rule and the bundle rule, and Cloudflare sends
     * both values in one header: `max-age=31536000, immutable, max-age=86400`.
     * Checked with `wrangler dev`: `! Cache-Control` removes what *earlier*
     * rules set and nothing that comes after it.
     */
    const lines = readFileSync(path.join(ROOT, 'public', '_headers'), 'utf8')
      .split('\n')
      .map(line => line.trim());
    const ruleAt = rule => lines.indexOf(rule);
    const astro = ruleAt('/_astro/*');
    const media = lines.filter(isExtensionRule);

    assert.ok(astro >= 0, 'public/_headers has no /_astro/* rule');
    assert.deepEqual(media.filter(rule => ruleAt(rule) > astro), [], 'these media rules come after /_astro/*');
    assert.equal(lines[astro + 1], '! Cache-Control', '/_astro/* must detach the media rules first');
  });

  test('every content image and video is sized from the file it points at', () => {
    /*
     * `width`/`height` on a content image exist to stop the article jumping as
     * each screenshot arrives, so a *wrong* pair is worse than none: the browser
     * reserves the wrong box and shifts anyway. Two separate bugs produced
     * exactly that, and neither was visible in the markup.
     *
     * The first was path resolution. `src` is a URL and carries `site.basePath`;
     * `public/` is a directory and does not. On a site served under `/docs`, the
     * plugin looked for `public/docs/screenshots/…`, found nothing, and fell
     * through to whatever an image manifest happened to hold. The second was the
     * manifest itself: replace a screenshot without re-running the importer that
     * wrote it and the stale entry wins. A sibling site shipped
     * `width="1265" height="1640"` for an image that is 2398×1490 — a portrait
     * box reserved for a landscape screenshot.
     *
     * Comparing the built HTML against the bytes on disk catches both at once,
     * and anything else that ever comes between the two.
     */
    if (!existsSync(distDir)) return;

    const basePath = (readFileSync(path.join(SRC, 'docs.config.ts'), 'utf8')
      .match(/export const basePath = '([^']*)'/) ?? [, ''])[1];

    const pages = [];
    const walk = dir => {
      for (const item of readdirSync(dir, { withFileTypes: true })) {
        const next = path.join(dir, item.name);
        if (item.isDirectory()) walk(next);
        else if (item.name.endsWith('.html')) pages.push(next);
      }
    };
    walk(distDir);

    /* Dimensions straight out of the file. Only the formats the plugin claims to
       read: anything else legitimately has no intrinsic size to check. */
    const sizeOf = file => {
      const header = readFileSync(file);
      if (/\.(mp4|m4v|mov)$/i.test(file)) return mp4Size(header);
      if (header.length > 24 && header.toString('ascii', 1, 4) === 'PNG') {
        return { width: header.readUInt32BE(16), height: header.readUInt32BE(20) };
      }
      if (header.length > 30 && header.toString('ascii', 0, 4) === 'RIFF'
        && header.toString('ascii', 8, 12) === 'WEBP') {
        const chunk = header.toString('ascii', 12, 16);
        if (chunk === 'VP8X') {
          return { width: header.readUIntLE(24, 3) + 1, height: header.readUIntLE(27, 3) + 1 };
        }
        if (chunk === 'VP8 ') {
          return { width: header.readUInt16LE(26) & 0x3fff, height: header.readUInt16LE(28) & 0x3fff };
        }
        if (chunk === 'VP8L') {
          const bits = header.readUInt32LE(21);
          return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
        }
      }
      return null;
    };

    const checked = new Map();
    const wrong = [];
    for (const page of pages) {
      /* Without its fingerprint, a URL is the file's path again. */
      const html = readFileSync(page, 'utf8').replace(/\?v=[0-9a-f]{8}(?=[\s",])/g, '');
      const pattern = /<img\b[^>]*?src="([^"]+\.(?:png|webp))"[^>]*?width="(\d+)"[^>]*?height="(\d+)"/gi;
      /* A recording names its file on the element or on its first <source>. */
      const videos = [
        ...html.matchAll(/<video\b[^>]*?src="([^"]+)"[^>]*?width="(\d+)"[^>]*?height="(\d+)"/gi),
        ...[...html.matchAll(/<video\b[^>]*?width="(\d+)"[^>]*?height="(\d+)"[^>]*>\s*<source\b[^>]*?src="([^"]+)"/gi)]
          .map(([all, width, height, src]) => [all, src, width, height]),
      ];
      for (const [, src, width, height] of [...html.matchAll(pattern), ...videos]) {
        if (checked.has(src) || !src.startsWith('/')) continue;
        const relative = basePath && src.startsWith(`${basePath}/`) ? src.slice(basePath.length) : src;
        const file = path.join(ROOT, 'public', relative.replace(/^\//, ''));
        if (!existsSync(file)) continue;
        const read = sizeOf(file);
        checked.set(src, true);
        if (!read) continue;
        /* A `.2x.` file is shown at half its pixels (rehype-images, `displaySize`). */
        const actual = /\.2x\.(webp|png|jpe?g|avif)$/i.test(src)
          ? { width: Math.round(read.width / 2), height: Math.round(read.height / 2) }
          : read;
        if (actual.width !== Number(width) || actual.height !== Number(height)) {
          wrong.push(`${src}: page says ${width}x${height}, file is ${actual.width}x${actual.height}`);
        }
      }
    }

    assert.deepEqual(
      wrong,
      [],
      'these images are served with dimensions their own file contradicts, so the page shifts',
    );
  });

  test('no content image is wider than the layout can use', async () => {
    /*
     * A screenshot exported from a retina display is around 2400–2900px wide.
     * The reading column is 712px, the browser downscales the rest for free, and
     * nothing looks wrong — so this is a cost that never announces itself. On a
     * sibling site it was 1.3 MB of screenshots delivering roughly 500 KB of
     * detail anyone could see.
     *
     * The cap comes from the script that enforces it rather than being repeated
     * here, so the check and the fix cannot drift apart: whatever
     * `npm run images:optimize` resizes to is what this asserts.
     */
    const { oversized, MAX_WIDTH } = await import('../scripts/optimize-images.mjs');
    const found = await oversized();
    assert.deepEqual(
      found.map(item => `${item.file} (${item.width}x${item.height})`),
      [],
      `these images are wider than ${MAX_WIDTH}px, so readers download detail no screen shows — run \`npm run images:optimize\``,
    );
  });

  test('no component declares a prop nothing reads', () => {
    const offenders = sourceFiles()
      .filter(file => readFileSync(file, 'utf8').includes('iconType'))
      .map(relative);
    assert.deepEqual(offenders, [], 'iconType is accepted by these components and used by none');
  });

  test('every corner radius in the scale comes from the scale', () => {
    /*
     * `theme.radius` in docs.config.ts is advertised as the one place a fork
     * changes its corners, and a hand-written `border-radius: 12px` breaks that
     * promise twice over: it ignores the config today, and it looks correct
     * while doing so, because 12px is what `--r-md` happens to be right now.
     * Twenty-three declarations had drifted that way before this test existed —
     * including an icon button at 10px and sidebar rows at 7px and 9px, three
     * radii no token has ever held.
     *
     * Four notations stay legal. A token. A `calc()` built on one, which is how
     * a shell wraps a control two pixels tighter and still tracks the config.
     * `0`, `50%` and `999px`, which mean "square", "circle" and "pill" — none of
     * them a point on a scale. And a raw value below the smallest token, for the
     * hairline on a `mark` or a `kbd`: the scale bottoms out at 6px, so those
     * are outside its range rather than drifting inside it.
     */
    const floor = 6;
    const offenders = [];
    for (const file of readdirSync(path.join(SRC, 'styles')).filter(name => name.endsWith('.css'))) {
      /* Comments out first: this file's own prose quotes the notations it is
         describing, and a sentence about `border-radius` is not one. */
      const source = readFileSync(path.join(SRC, 'styles', file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ' ');
      for (const [, value] of source.matchAll(/border-radius:\s*([^;}]+)/gi)) {
        /* Each calc() must be anchored to a token; its own offsets are then
           free, so they are dropped before the raw-value check below. */
        const calcs = [...value.matchAll(/calc\(([^)]*\([^)]*\)[^)]*|[^)]*)\)/g)];
        for (const [, body] of calcs) {
          if (!body.includes('var(--r-')) offenders.push(`${file}: calc(${body})`);
        }
        const bare = calcs
          .reduce((rest, [whole]) => rest.replace(whole, ' '), value)
          .replace(/var\(\s*--r-[a-z]+\s*\)/g, ' ');
        for (const [, px] of bare.matchAll(/(\d+)px/g)) {
          if (Number(px) >= floor && px !== '999') offenders.push(`${file}: ${px}px in "${value.trim()}"`);
        }
      }
    }
    assert.deepEqual(
      offenders,
      [],
      'these radii are written by hand, so theme.radius no longer controls every corner',
    );
  });

  test('no stylesheet reads a custom property nothing declares', () => {
    /*
     * `var(--x)` with no fallback and no declaration anywhere is not a syntax
     * error — the property is simply unset, so the rule silently does nothing.
     * That is how `--c-border-strong` shipped: one hover state quietly had no
     * border colour, and nothing in the build or the browser said so.
     *
     * Declarations are collected from the stylesheets, from the components that
     * emit inline custom properties, and from the scripts that call
     * setProperty — all three are legitimate places for a token to be born.
     */
    const external = new Set([
      /* Emitted by Shiki onto each highlighted token in the built HTML. */
      '--shiki-light',
      '--shiki-dark',
    ]);

    const stylesheets = readdirSync(path.join(SRC, 'styles'))
      .filter(name => name.endsWith('.css'))
      .map(name => path.join(SRC, 'styles', name));

    const declared = new Set(external);
    for (const file of [...new Set([...stylesheets, ...sourceFiles()])]) {
      const source = readFileSync(file, 'utf8');
      for (const [, name] of source.matchAll(/(--[a-z0-9-]+)\s*:/gi)) declared.add(name);
      for (const [, name] of source.matchAll(/setProperty\(\s*['"](--[a-z0-9-]+)/gi)) declared.add(name);
    }

    const undeclared = new Map();
    for (const file of stylesheets) {
      const source = readFileSync(file, 'utf8');
      for (const [, name] of source.matchAll(/var\(\s*(--[a-z0-9-]+)\s*\)/gi)) {
        if (!declared.has(name)) undeclared.set(name, relative(file));
      }
    }

    assert.deepEqual(
      [...undeclared].map(([name, file]) => `${name} (${file})`),
      [],
      'these custom properties are read but never declared, so the rules using them do nothing',
    );
  });

  test('no selector list is left open, to be adopted by the next rule', () => {
    /*
     * Delete the last selector of a list along with its declarations and the
     * list is still valid CSS: it runs on into whatever rule comes next, and
     * every selector in it takes that rule's declarations. Nothing fails.
     *
     * That is how the balanced-text list (summary, captions, CTA line, banner)
     * lost `text-wrap: balance` and took the page summary's size, muted colour
     * and 62ch measure instead. The filled CTA's text, which inherits its colour,
     * turned grey on black: 3.94:1, under the 4.5:1 floor.
     *
     * A list in these stylesheets never spans a blank line, so a comma followed
     * by one, once comments are gone, is a list that lost its end.
     */
    const open = readdirSync(path.join(SRC, 'styles'))
      .filter(name => name.endsWith('.css'))
      .filter(name =>
        /,[ \t]*\n[ \t]*\n/.test(
          readFileSync(path.join(SRC, 'styles', name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''),
        ),
      );

    assert.deepEqual(open, [], 'these stylesheets have a selector list that runs into the next rule');
  });

  test('every language icon URL carries the base path', () => {
    const offenders = sourceFiles()
      .filter(file => !file.endsWith(path.join('lib', 'language-icon.ts')))
      .filter(file => /['"`]\/icons\/languages\//.test(readFileSync(file, 'utf8')))
      .map(relative);
    assert.deepEqual(
      offenders,
      [],
      'a language icon path is written by hand instead of going through languageIconUrl',
    );
  });

  test('every value reaching a style attribute comes from a vetted builder', () => {
    /* The shape this forbids is style={`--x:${somethingAnAuthorWrote}`}. A `;`
       in that value ends the declaration and everything after it is a property
       the author never wrote — applied to that element. Three builders are
       allowed to produce such a string: the sanitisers in lib/css-value.ts,
       lib/language-icon.ts, whose input is the build's own slug, and
       lib/chart.ts, which turns a table into numbers or stops the build. */
    const vetted = ['css-value', 'language-icon', 'lib/chart'];
    const offenders = sourceFiles()
      .filter(file => file.endsWith('.astro'))
      .filter(file => {
        const source = readFileSync(file, 'utf8');
        const interpolates = /style=\{[^}]*\$\{/.test(source);
        return interpolates && !vetted.some(builder => source.includes(builder));
      })
      .map(relative);
    assert.deepEqual(offenders, [], 'these components build a style attribute without sanitising it');
  });

  test('the Node version the docs promise is the one the toolchain accepts', () => {
    /*
     * This one shipped. package.json said `>=20`, the workflow installed 20, and
     * README, CONTRIBUTING and getting-started all told the reader "Node 20 or
     * newer" — while Astro's own engines field requires >=22.12.0. Every local
     * build passed, because the machine happened to run 22. The first push to a
     * public repository failed on `astro check`, and the error a new contributor
     * would have seen was Astro's, on a version this project told them to use.
     *
     * Three things have to agree, and none of them can see the others: the floor
     * in package.json, the major in .nvmrc that CI and `nvm use` both read, and
     * the sentence in the prose. This checks all three against the dependency
     * that actually sets the floor.
     */
    const major = spec => Number(String(spec).match(/(\d+)/)?.[1] ?? 0);
    const minor = spec => Number(String(spec).match(/\d+\.(\d+)/)?.[1] ?? 0);

    const declared = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')).engines?.node;
    assert.ok(declared, 'package.json declares no engines.node');

    /* The suite itself sets a floor above Astro's: the test files import `.ts`
       sources directly (see test/agents.test.mjs) and rely on Node stripping
       the types, which is unflagged only from 22.18. A floor between Astro's
       22.12 and that would ship the same broken promise described above —
       `npm install && npm run build` works, `npm test` dies loading the
       suite. */
    assert.ok(
      major(declared) > 22 || (major(declared) === 22 && minor(declared) >= 18),
      `package.json allows Node ${declared}, but the test suite needs the type stripping Node enables by default from 22.18`,
    );

    /* Astro's floor, read from the installed dependency rather than restated. */
    const astroPackage = path.join(ROOT, 'node_modules', 'astro', 'package.json');
    if (existsSync(astroPackage)) {
      const required = JSON.parse(readFileSync(astroPackage, 'utf8')).engines?.node;
      if (required) {
        const declaredFloor = [major(declared), minor(declared)];
        const requiredFloor = [major(required), minor(required)];
        assert.ok(
          declaredFloor[0] > requiredFloor[0] ||
            (declaredFloor[0] === requiredFloor[0] && declaredFloor[1] >= requiredFloor[1]),
          `package.json allows Node ${declared} but astro requires ${required}`,
        );
      }
    }

    const nvmrc = path.join(ROOT, '.nvmrc');
    assert.ok(existsSync(nvmrc), '.nvmrc is missing, and the workflow reads the version from it');
    assert.ok(
      major(readFileSync(nvmrc, 'utf8').trim()) >= major(declared),
      `.nvmrc pins Node ${readFileSync(nvmrc, 'utf8').trim()}, below the ${declared} floor`,
    );

    /* And the prose, which is the copy a reader actually acts on. */
    /* A fork that replaces content/ has no getting-started page; the claim is
       only checked in the files that exist. */
    const claims = ['README.md', 'CONTRIBUTING.md', path.join('content', 'getting-started.mdx')]
      .filter(file => existsSync(path.join(ROOT, file)));
    const wrong = claims.flatMap(file => {
      const stated = readFileSync(path.join(ROOT, file), 'utf8').match(/Node (\d+)(?:\.(\d+))?/);
      if (!stated) return [];
      const statedFloor = [Number(stated[1]), Number(stated[2] ?? 0)];
      const ok =
        statedFloor[0] > major(declared) ||
        (statedFloor[0] === major(declared) && statedFloor[1] >= minor(declared));
      return ok ? [] : [`${file} says "${stated[0]}"`];
    });

    assert.deepEqual(wrong, [], `these files promise a Node version below the ${declared} floor`);
  });

  test('a CTA with two actions passes them through Fragment, not a wrapping element', () => {
    /*
     * `<CTA>` puts a 10px flex `gap` on `.cta-actions`, between its *direct*
     * children. `slot="actions"` on a `<div>` or a `<span>` still projects into
     * that slot, but the two buttons inside are then children of that wrapper,
     * not of `.cta-actions` — so the gap has nothing to apply between and the
     * buttons render edge to edge. `<Fragment slot="actions">` contributes its
     * children directly with no wrapper in the DOM, which is what the gap
     * actually needs. content/reference/components.mdx documents `Fragment` as
     * the pattern; three other pages had reached for the more familiar `<div>`
     * instead, and shipped touching buttons on every one of them.
     *
     * There is no rendered output to assert against here — dist/ would show
     * the buttons flush against each other, not an error — so this checks the
     * one thing that actually distinguishes the two: what element wraps the
     * actions passed to a CTA with more than one.
     */
    const contentFiles = [];
    const walk = dir => {
      for (const item of readdirSync(dir, { withFileTypes: true })) {
        const next = path.join(dir, item.name);
        if (item.isDirectory()) walk(next);
        else if (item.name.endsWith('.mdx')) contentFiles.push(next);
      }
    };
    walk(path.join(ROOT, 'content'));

    const offenders = contentFiles
      .filter(file => /<(div|span)\s+slot="actions"/.test(readFileSync(file, 'utf8')))
      .map(relative);

    assert.deepEqual(
      offenders,
      [],
      'these pages wrap a CTA\'s actions slot in an element other than Fragment, ' +
        'which defeats the gap between the buttons: use <Fragment slot="actions">',
    );
  });
});

/**
 * A plain Markdown link has to *look* like a link.
 *
 * This shipped broken: `shell.css` styles a prose link through `.article
 * a.inline`, nothing was adding that class, and so every `[text](url)` in the
 * site rendered in body colour with no underline — a link that worked and gave
 * no sign it was one. A full green test run said nothing, because the anchor was
 * correct in every respect the suite checked. Hence both halves below: the
 * plugin's own behaviour, and the invariant it exists to hold in the build.
 */
describe('prose links', () => {
  /** Runs the plugin over a hast fragment and hands back the anchors. */
  const anchors = tree => {
    rehypeInlineLinks()(tree);
    const found = [];
    const walk = node => {
      for (const child of node.children ?? []) {
        if (child.tagName === 'a') found.push(child);
        walk(child);
      }
    };
    walk(tree);
    return found;
  };

  const anchor = properties => ({ type: 'element', tagName: 'a', properties, children: [] });

  test('a bare Markdown link is given the class its styling needs', () => {
    const [link] = anchors({
      type: 'root',
      children: [
        { type: 'element', tagName: 'p', properties: {}, children: [anchor({ href: '/guides' })] },
      ],
    });
    assert.deepEqual(link.properties.className, ['inline']);
  });

  test('an anchor that already carries a class is left as the author wrote it', () => {
    const [link] = anchors({
      type: 'root',
      children: [anchor({ href: '/guides', className: ['button'] })],
    });
    assert.deepEqual(link.properties.className, ['button']);
  });

  test('a footnote marker stays a marker, not underlined prose', () => {
    const [ref, backref] = anchors({
      type: 'root',
      children: [
        anchor({ href: '#user-content-fn-1', dataFootnoteRef: true }),
        anchor({ href: '#user-content-fnref-1', dataFootnoteBackref: true }),
      ],
    });
    assert.equal(ref.properties.className, undefined);
    assert.equal(backref.properties.className, undefined);
  });

  test('every paragraph link in the build carries its styling', t => {
    if (!existsSync(htmlPath)) return t.skip('this distribution has no component gallery');
    const html = readFileSync(htmlPath, 'utf8');
    /* `.article` is the prose container — a <main>, not an <article> element. */
    const article = html.match(/<main class="article"[\s\S]*?<\/main>/)?.[0];
    assert.ok(article, 'the page has no .article container to inspect');

    /* Scoped to <p> on purpose. An anchor in a paragraph came from Markdown link
       syntax and nothing else, so it is the one place where a missing class is
       unambiguously the bug this guards. Anchors elsewhere in the article — the
       page-actions menu, a Card, the footer — are component-owned and styled
       through their parent's selector, with no class of their own to assert on. */
    const links = [...article.matchAll(/<p>([\s\S]*?)<\/p>/g)].flatMap(paragraph => [
      ...paragraph[1].matchAll(/<a\s([^>]*)>/g),
    ]);

    assert.ok(links.length > 0, 'no paragraph on the page links anywhere, which cannot be right');
    const unstyled = links.map(match => match[1]).filter(a => !/class="[^"]*\binline\b/.test(a));
    assert.deepEqual(unstyled, [], 'a prose link is missing .inline, so it renders as plain text');
  });
});

describe('MP4 display size', () => {
  /* A box: 32-bit size, four-letter type, body. */
  const box = (type, ...body) => {
    const content = Buffer.concat(body);
    const head = Buffer.alloc(8);
    head.writeUInt32BE(8 + content.length);
    head.write(type, 4, 'ascii');
    return Buffer.concat([head, content]);
  };
  /* A track header with the display size as 16.16 fixed point, version 0 or 1. */
  const tkhd = (width, height, version = 0) => {
    const body = Buffer.alloc(version === 1 ? 96 : 84);
    body[0] = version;
    body.writeUInt32BE(width * 65536, body.length - 8);
    body.writeUInt32BE(height * 65536, body.length - 4);
    return box('tkhd', body);
  };
  const file = (...tracks) =>
    Buffer.concat([box('ftyp', Buffer.from('isom')), box('moov', ...tracks.map(t => box('trak', t)))]);

  test('reads the video track, skipping an audio track before it', () => {
    assert.deepEqual(mp4Size(file(tkhd(0, 0), tkhd(1280, 720))), { width: 1280, height: 720 });
  });

  test('reads a version 1 track header, whose time fields are 64-bit', () => {
    assert.deepEqual(mp4Size(file(tkhd(1920, 1080, 1))), { width: 1920, height: 1080 });
  });

  test('finds moov after a large mdat with a 64-bit size', () => {
    const mdat = Buffer.alloc(16 + 32);
    mdat.writeUInt32BE(1);
    mdat.write('mdat', 4, 'ascii');
    mdat.writeBigUInt64BE(BigInt(mdat.length), 8);
    assert.deepEqual(
      mp4Size(Buffer.concat([box('ftyp', Buffer.from('isom')), mdat, box('moov', box('trak', tkhd(640, 360)))])),
      { width: 640, height: 360 },
    );
  });

  test('answers null for a file with no sized track, or no MP4 at all', () => {
    assert.equal(mp4Size(file(tkhd(0, 0))), null);
    assert.equal(mp4Size(Buffer.from('not a video at all')), null);
  });
});

describe('scrolling', () => {
  test('the page and its scroll panels stop at their ends instead of bouncing', () => {
    const shell = readFileSync(path.join(SRC, 'styles', 'shell.css'), 'utf8');
    const api = readFileSync(path.join(SRC, 'styles', 'api-reference.css'), 'utf8');
    const stops = (css, selector) => new RegExp(`(^|\\n)${selector}\\s*\\{[^}]*overscroll-behavior-y:\\s*none`, 's').test(css);

    /* Safari scrolls the page on <html>, Chrome and Firefox honour either; both
       carry it so no engine rubber-bands the whole document. */
    for (const selector of ['html', 'body', '\\.sidebar-viewport', '\\.toc-list', '\\.search-content', '\\.agent-dialog-body']) {
      assert.ok(stops(shell, selector), `${selector} still bounces past its end`);
    }
    assert.ok(stops(api, '\\.api-panel-scroll'), 'the API code panel still bounces past its end');

    /* Only the vertical axis: a horizontal `none` on the root would also kill
       the trackpad swipe back through history. */
    assert.doesNotMatch(shell, /overscroll-behavior(-x)?:\s*none/);
  });
});

test('the closed menu of a phone casts no shadow on the page', () => {
  const shell = readFileSync(path.join(SRC, 'styles', 'shell.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const closed = [...shell.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, selector]) => selector.trim() === '.sidebar').map(([, , body]) => body);
  assert.ok(closed.some(body => body.includes('translateX(-105%)')), 'the menu waits off the screen');
  assert.ok(!closed.some(body => /box-shadow:/.test(body)), 'put the shadow on .sidebar.open');
});

describe('moving between pages', () => {
  test('the sidebar is restored before the article is parsed, so it never paints at the top', t => {
    const page = path.join(distDir, 'getting-started', 'index.html');
    if (!existsSync(page)) return t.skip('nothing built');
    const html = readFileSync(page, 'utf8');
    const sidebarEnd = html.indexOf('data-sidebar-scrollbar');
    const restore = html.indexOf('sessionStorage.getItem');
    const article = html.indexOf('id="article"');

    assert.match(html, /data-sidebar-viewport[^>]*data-sidebar-tab="[^"]+"/, 'the sidebar does not say which tab it belongs to');
    /* Inline and between the two: a bundled module runs after the first paint,
       which is the flash this exists to remove. */
    assert.ok(restore > sidebarEnd && restore < article, 'the restore script is not inline right after the sidebar');
  });

  test('the page saves the sidebar as it leaves, under the same key it restores', () => {
    const nav = readFileSync(path.join(SRC, 'scripts', 'nav.ts'), 'utf8');
    const restore = readFileSync(path.join(SRC, 'components', 'SidebarRestore.astro'), 'utf8');
    assert.match(nav, /sessionStorage\.setItem\(storageKey\('sidebar'\)/);
    assert.match(nav, /addEventListener\('pagehide'/);
    assert.match(restore, /storageKey\('sidebar'\)/);
    /* The category switcher is a details too, and a menu: saving or restoring
       it with the folders left it open and shifted the tree on every page. */
    assert.match(nav, /querySelectorAll(<HTMLDetailsElement>)?\('nav details'\)/);
    assert.match(restore, /querySelectorAll\('nav details'\)/);
    assert.match(restore, /querySelector\('nav a\.active'\)/);
  });

  test('the chrome swaps in place while only the page crossfades', () => {
    const shell = readFileSync(path.join(SRC, 'styles', 'shell.css'), 'utf8');
    assert.match(shell, /@view-transition\s*\{\s*navigation:\s*auto\s*\}/);
    for (const name of ['topbar', 'categorybar', 'sidebar']) {
      assert.match(shell, new RegExp(`view-transition-name:\\s*${name}\\b`), `${name} is not named, so it would fade with the page`);
    }
    assert.match(shell, /prefers-reduced-motion:reduce\)\s*\{\s*@view-transition\s*\{\s*navigation:\s*none/);
    assert.match(shell, /::view-transition-new\(root\)\s*\{\s*animation:\s*page-in 100ms/, 'the new page does not come in over 100 ms');
  });

  test('no stylesheet puts a pseudo-element inside :is(), which voids the whole rule', () => {
    const dir = path.join(SRC, 'styles');
    for (const file of readdirSync(dir).filter(name => name.endsWith('.css'))) {
      const css = readFileSync(path.join(dir, file), 'utf8');
      assert.doesNotMatch(css, /:is\([^)]*::/, `${file} has a pseudo-element inside :is()`);
    }
  });

  test('a docs link held under the pointer is prerendered, and the sidebar is restored again as it is shown', t => {
    const page = path.join(distDir, 'getting-started', 'index.html');
    if (!existsSync(page)) return t.skip('nothing built');
    const html = readFileSync(page, 'utf8');
    const block = html.match(/<script type="speculationrules">([\s\S]*?)<\/script>/);
    assert.ok(block, 'no speculation rules on the page');
    const rule = JSON.parse(block[1]).prerender[0];
    assert.equal(rule.eagerness, 'moderate');
    assert.match(JSON.stringify(rule.where), /a\[href\$=\\?"\.md\\?"\]/, 'Markdown twins would be prerendered as pages');

    const restore = readFileSync(path.join(SRC, 'components', 'SidebarRestore.astro'), 'utf8');
    assert.match(restore, /prerenderingchange/, 'a prerendered page would keep the sidebar as it was at hover time');
    const nav = readFileSync(path.join(SRC, 'scripts', 'nav.ts'), 'utf8');
    assert.match(nav, /addEventListener\('click'[\s\S]*?save\(\)/, 'the sidebar is saved only on pagehide, after a prerendered page is already shown');
  });
});

describe('announcement banner', () => {
  test('a dismissed banner is removed before the first paint, not by the bundle', t => {
    const page = path.join(distDir, 'getting-started', 'index.html');
    if (!existsSync(page)) return t.skip('nothing built');
    const html = readFileSync(page, 'utf8');
    const banner = html.indexOf('data-global-banner');
    if (banner < 0) return t.skip('no banner configured');
    const check = html.indexOf('dismissed-banner', banner);
    const article = html.indexOf('id="article"');
    assert.ok(check > banner && check < article, 'the dismissal is not checked inline right after the banner');
  });
});

describe('table of contents', () => {
  test('a heading jumped to from the table of contents is the one it lights', () => {
    const css = readdirSync(path.join(SRC, 'styles')).filter(f => f.endsWith('.css')).map(f => readFileSync(path.join(SRC, 'styles', f), 'utf8')).join('\n');
    /* The root's scroll-padding-top already clears the fixed bars; a heading's
       own scroll-margin-top adds to it and lands the heading below the line. */
    assert.doesNotMatch(css, /scroll-margin-top/, 'a scroll-margin-top adds to the root scroll-padding-top');
    const toc = readFileSync(path.join(SRC, 'scripts', 'toc.ts'), 'utf8');
    assert.match(toc, /scrollPaddingTop/, 'the reading line ignores where an anchor lands a heading');
    assert.match(toc, /pinTo\(link\.hash\)[\s\S]*pinTo\(location\.hash\)/, 'the heading jumped to is not kept lit: a short next section takes over');
    assert.match(toc, /addEventListener\('hashchange'[\s\S]*?scrollend/, 'a heading pushed down by content drawn during the jump is never put back');
  });
});

describe('diagrams', () => {
  test('Mermaid lays out with dagre, never fetching ELK unless a diagram asks', () => {
    const mermaid = readFileSync(path.join(SRC, 'scripts', 'mermaid.ts'), 'utf8');
    assert.match(mermaid, /layout:\s*'dagre'/, 'Mermaid 12 defaults to ELK, 440 KB per flowchart');
  });
});

/**
 * Tables. An import from Notion left softr-docs with a blank header row over
 * the real one (12 pages), and seven columns of sentences were crushed into
 * the reading width at a word per line. The plugin fixes the first and gives
 * CSS what it needs for the second: a width class per column.
 */
test('no stylesheet fades a colour on hover', () => {
  /* A hover is an instant change. A background-color transition runs on the
     compositor in Chrome and flickered while the pointer swept the sidebar. */
  const dir = path.join(SRC, 'styles');
  const fades = readdirSync(dir)
    .filter(name => name.endsWith('.css'))
    .flatMap(name =>
      [...readFileSync(path.join(dir, name), 'utf8').matchAll(/transition:([^;{}]*);/g)]
        .filter(m => /(^|,)\s*(background|background-color|color|border-color)\s/.test(m[1]))
        .map(m => `${name}: ${m[1].trim()}`),
    );
  assert.deepEqual(fades, []);
});

test('a tab holding one page drops the sidebar column, a larger tab keeps it', () => {
  const grid = id => {
    const file = path.join(distDir, id, 'index.html');
    return existsSync(file) ? readFileSync(file, 'utf8').match(/class="docs-grid[^"]*"/)?.[0] : undefined;
  };
  const single = grid('whats-new');
  if (!single) return; // a site without a one-page tab has nothing to check
  assert.match(single, /\bno-sidebar\b/);
  assert.doesNotMatch(grid('getting-started') ?? '', /\bno-sidebar\b/);
});

test('a closed sidebar folder is a row the same height as a page link', () => {
  /* At 30px plus a 5px gap, a run of folders looked squeezed beside the pages,
     and the gap hovered nothing. */
  const css = readFileSync(path.join(SRC, 'styles', 'shell.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const tokens = readFileSync(path.join(SRC, 'styles', 'tokens.css'), 'utf8');
  const minHeight = selector => {
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m => m[1].trim() === selector);
    const values = rules.flatMap(m => [...m[2].matchAll(/min-height:\s*([^;]+);/g)].map(v => v[1].trim()));
    return values.at(-1);
  };
  assert.equal(minHeight('.nav-folder summary'), 'var(--nav-row-height)');
  assert.equal(minHeight('.nav-group a'), 'var(--nav-row-height)');
  assert.match(tokens, /--nav-folder-gap:\s*0(px)?;/);
});

test('sidebar highlights preserve the transparent edges between rows', () => {
  const css = readFileSync(path.join(SRC, 'styles', 'shell.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const selector of ['.nav-group a:hover', '.nav-group a.active', '.nav-folder summary:hover']) {
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(match => match[1].trim() === selector);
    assert.ok(rules.length, selector);
    for (const [, , declarations] of rules) {
      assert.doesNotMatch(declarations, /(?:^|;)\s*(?:background|border-color)\s*:/, selector);
    }
  }
});

describe('tables', () => {
  const text = value => ({ type: 'text', value });
  const cell = (tagName, value) => ({ type: 'element', tagName, properties: {}, children: value ? [text(value)] : [] });
  const row = (tagName, values) => ({ type: 'element', tagName: 'tr', properties: {}, children: values.map(value => cell(tagName, value)) });
  const table = (head, body) => ({
    type: 'element',
    tagName: 'table',
    properties: {},
    children: [
      { type: 'element', tagName: 'thead', properties: {}, children: [row('th', head)] },
      { type: 'element', tagName: 'tbody', properties: {}, children: body.map(values => row('td', values)) },
    ],
  });
  /** Runs the plugin and hands back the wrapper it put around the table. */
  const wrap = node => {
    const tree = { type: 'root', children: [node] };
    rehypeWrapTables()(tree);
    return tree.children[0];
  };
  const tableIn = wrapper => wrapper.children[0].children[0];
  const headerTexts = node =>
    node.children[0].children[0].children.map(th => th.children.map(child => child.value ?? '').join(''));

  const sentence = 'App users will only be able to see the options for records the rules allow.';

  test('a table is wrapped in a card holding the scroller', () => {
    const wrapper = wrap(table(['A', 'B'], [['1', '2']]));
    assert.deepEqual(wrapper.properties.className, ['table-wrapper']);
    assert.deepEqual(wrapper.children[0].properties.className, ['table-scroll']);
    assert.equal(tableIn(wrapper).tagName, 'table');
  });

  test('an empty header row gives way to the first body row', () => {
    const node = tableIn(wrap(table(['', ''], [['Type', 'Scope'], ['View', 'All records']])));
    assert.deepEqual(headerTexts(node), ['Type', 'Scope']);
    assert.equal(node.children[0].children[0].children[0].tagName, 'th');
    assert.equal(node.children[1].children.length, 1);
  });

  test('a real header row is kept, even with one blank cell', () => {
    const node = tableIn(wrap(table(['', 'Scope'], [['View', 'All'], ['Edit', 'Some']])));
    assert.deepEqual(headerTexts(node), ['', 'Scope']);
    assert.equal(node.children[1].children.length, 2);
  });

  test('each column is classed by its longest cell', () => {
    const node = tableIn(
      wrap(table(['Type', 'Scope', 'Rule', 'Detail'], [['View', 'Can only view certain records', sentence, `${sentence} ${sentence} ${sentence}`]])),
    );
    const classes = node.children[1].children[0].children.map(td => td.properties.className);
    assert.deepEqual(classes, [undefined, ['col-text'], ['col-prose'], ['col-long']]);
    assert.deepEqual(node.children[0].children[0].children[2].properties.className, ['col-prose']);
  });

  test('a short first column is pinned, a long one or a two-column table is not', () => {
    assert.ok('dataRowLabels' in tableIn(wrap(table(['Type', 'Rule', 'Detail'], [['View', sentence, sentence]]))).properties);
    assert.ok(!('dataRowLabels' in tableIn(wrap(table(['Rule', 'Type', 'Detail'], [[sentence, 'View', sentence]]))).properties));
    assert.ok(!('dataRowLabels' in tableIn(wrap(table(['Plan', 'Detail'], [['Free', sentence]]))).properties));
  });

  test('no built stylesheet folds a scroll timeline into the animation shorthand', () => {
    /* The shorthand cannot carry a timeline: Chrome drops the declaration
       whole. The minifier merged `animation` and `animation-timeline` written
       side by side, and the table shadows never showed in production. */
    const dir = path.join(distDir, '_astro');
    const folded = readdirSync(dir)
      .filter(name => name.endsWith('.css'))
      .flatMap(name => [...readFileSync(path.join(dir, name), 'utf8').matchAll(/animation:[^;}]*(?<!var\()--[a-z][\w-]*/g)].map(m => `${name}: ${m[0]}`));
    assert.deepEqual(folded, []);
  });

  test('the built gallery renders its table in the scrolling card', { skip: !existsSync(htmlPath) }, () => {
    const html = readFileSync(htmlPath, 'utf8');
    assert.match(html, /<div class="table-wrapper"><div class="table-scroll"><table data-row-labels/);
    assert.match(html, /<td class="col-prose">/);
  });
});

test('no test is written twice in one file', () => {
  /* A merge from the engine once pasted a whole test a second time into the sites
     built on it, and node:test runs both without a word (2026-12-04). */
  const dir = path.join(ROOT, 'test');
  const twice = readdirSync(dir)
    .filter(name => name.endsWith('.test.mjs'))
    .flatMap(name => {
      const names = [...readFileSync(path.join(dir, name), 'utf8').matchAll(/^\s*test\('([^']+)'/gm)].map(m => m[1]);
      return names.filter((title, i) => names.indexOf(title) !== i).map(title => `${name}: ${title}`);
    });
  assert.deepEqual(twice, []);
});

/*
 * `--accent` is the same colour in both modes, so a black accent vanishes on the
 * dark page: the category icons and the active tab's underline did. Only a pin
 * reads it, because a screenshot does not change with the mode.
 */
test('styles read the mode-aware accent, except on a screenshot', () => {
  const dir = path.join(ROOT, 'src/styles');
  const wrong = [];
  for (const file of readdirSync(dir).filter(name => name.endsWith('.css'))) {
    const css = readFileSync(path.join(dir, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (body.includes('var(--accent)') && !selector.includes('.pin')) wrong.push(`${file}: ${selector.trim()}`);
    }
  }
  assert.deepEqual(wrong, [], 'use var(--accent-strong)');
});

test('a figure takes its text sizes from the scale at the top of figures.css', () => {
  const css = readFileSync(new URL('../src/styles/figures.css', import.meta.url), 'utf8');
  /* A pin's digits shrink with the screenshot they sit on. */
  const typed = [...css.matchAll(/[;{\s]font-size:\s*([^;}]+)/g)].map(([, size]) => size.trim()).filter(size => !size.startsWith('var(--f-') && !size.includes('cqw'));
  assert.deepEqual(typed, []);
});
