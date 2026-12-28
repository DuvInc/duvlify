import assert from 'node:assert/strict';
import test from 'node:test';

import { rank, passages, highlightTerms } from '../src/scripts/search-rank.ts';
import { toSections } from '../src/lib/plain-text.ts';

const page = (h, t, s, d, b = []) => ({ h, t, s, d, k: 'page', b });
const index = {
  quick: [],
  pages: [
    page('/int/activecampaign', 'ActiveCampaign', 'Integrations', 'Connect ActiveCampaign.', [{ t: 'Sync contacts. Needs an api key from the settings.' }]),
    page('/int/apollo', 'Apollo', 'Integrations', 'Connect Apollo.', [{ t: 'Enrich leads with Stripe data.' }]),
    page('/int/stripe', 'Stripe', 'Integrations', 'Take payments with Stripe.', [{ t: 'Connect your account.' }]),
    page('/api/auth', 'API authentication', 'API', 'How to authenticate.', [{ h: 'Get an API key', a: 'get-an-api-key', t: 'Create a key in the dashboard.' }]),
    page('/data/fields', 'Field types', 'Database', 'Every field type.', [
      { h: 'Text', a: 'text', t: 'Plain text.' },
      { h: 'Formula', a: 'formula', t: 'Computed from other fields.' },
    ]),
    page('/data/formulas', 'Formulas guide', 'Database', 'Write formulas.', [{ t: 'A longer guide.' }]),
  ],
};

test('a page must contain every word, not some', () => {
  const urls = rank(index, 'api key').map(hit => hit.href.split('#')[0]);
  assert.ok(urls.includes('/api/auth'));
  assert.ok(!urls.includes('/int/apollo'), 'a page with neither word must not match');
  assert.ok(!urls.includes('/int/stripe'));
});

test('the page whose title is the query comes first, not the first alphabetically', () => {
  assert.equal(rank(index, 'stripe')[0].href, '/int/stripe');
});

test('a heading that answers the query deep-links to it', () => {
  const [top] = rank(index, 'api key');
  assert.equal(top.href, '/api/auth#get-an-api-key');
  assert.equal(top.kind, 'heading');
});

test('equal scores go to the shorter title', () => {
  const tied = { quick: [], pages: [page('/b', 'Longer title here', 's', 'd', [{ t: 'widget' }]), page('/a', 'Short', 's', 'd', [{ t: 'widget' }])] };
  assert.deepEqual(rank(tied, 'widget').map(hit => hit.href), ['/a', '/b']);
});

test('nothing matches an empty or unknown query', () => {
  assert.deepEqual(rank(index, '   '), []);
  assert.deepEqual(rank(index, 'zzzz'), []);
});

/* ---------------------------------------------------------------------------
 * The rules added after the Pagefind comparison (2026-11), each one measured on
 * this documentation and turned into a case here so a later change has to beat
 * it deliberately.
 * ------------------------------------------------------------------------- */

const docs = {
  quick: [],
  pages: [
    page('/reference/frontmatter', 'Frontmatter', 'Reference', 'Every page starts with it.', [
      { h: 'Required', a: 'required', t: 'title and description are required.' },
    ]),
    page('/guides/deployment', 'Deploying', 'Guides', 'Ship the site.', [
      { h: 'On Cloudflare', a: 'on-cloudflare', t: 'Use wrangler. Deploy the Worker.' },
      { h: 'After the first deploy', a: 'after-the-first-deploy', t: 'Check the Cloudflare dashboard, then deploy again.' },
    ]),
    page('/agents/mcp', 'The manifest, WebMCP and limits', 'Agents', 'The surfaces agents read.', [
      { h: 'WebMCP', a: 'webmcp', t: 'The in-browser bridge.' },
    ]),
    page('/guides/authoring', 'Authoring pages', 'Guides', 'Write pages.', [
      { h: 'Add a page', a: 'add-a-page', t: 'Create the file in content/.' },
    ]),
    page('/api', 'API reference', 'API', 'Call the endpoints.', [{ t: 'Every endpoint needs a token.' }]),
    page('/pricing', 'Pricing', 'Sales', 'Plans and invoices.', [{ t: 'Capital and revenue, per seat.' }]),
  ],
};

test('a question is searched on the words that carry meaning', () => {
  assert.equal(rank(docs, 'how do I add a page')[0].href, '/guides/authoring#add-a-page');
});

test('a word reaches its family through the stem', () => {
  assert.equal(rank(docs, 'deployment')[0].href.split('#')[0], '/guides/deployment');
});

test('a word matches inside a camelCase identifier, from either side', () => {
  assert.equal(rank(docs, 'mcp')[0].href, '/agents/mcp');
  assert.equal(rank(docs, 'webmcp')[0].href, '/agents/mcp');
});

test('a word does not match inside another word', () => {
  const urls = rank(docs, 'api').map(hit => hit.href.split('#')[0]);
  assert.ok(urls.includes('/api'));
  assert.ok(!urls.includes('/pricing'), '"api" must not match "capital"');
});

test('a mistyped word is corrected, and the hit says so', () => {
  const [top] = rank(docs, 'frontmatr');
  assert.equal(top.href.split('#')[0], '/reference/frontmatter');
  assert.equal(top.corrected, 'frontmatter');
});

test('a query with a word the corpus does not use still answers with the rest', () => {
  const hits = rank(docs, 'cloudflare wrangler kubernetes');
  assert.ok(hits.length, 'two words out of three should still be an answer');
  assert.equal(hits[0].href.split('#')[0], '/guides/deployment');
});

test('the deep link answers what the page title does not already say', () => {
  assert.equal(rank(docs, 'deploy to cloudflare')[0].href, '/guides/deployment#on-cloudflare');
});

test('the agent and the reader get the same page for the same query', async () => {
  const { passages } = await import('../src/scripts/search-rank.ts');
  const [reader] = rank(docs, 'deploy to cloudflare');
  const [agent] = passages(docs, 'deploy to cloudflare', 5);
  assert.equal(agent.page.h, reader.href.split('#')[0]);
  assert.ok(passages(docs, 'deploy to cloudflare', 5).some(passage => passage.section.a === 'on-cloudflare'));
});


test('H3s and accordion titles are sections of their own', () => {
  const body = [
    '## Field types', 'Intro.',
    '### Formula', 'Computed.',
    '<Accordion title="Rollup">', 'Aggregates a linked field.', '</Accordion>',
    'Back under the heading.',
  ].join('\n');
  const headings = [
    { depth: 2, slug: 'field-types', text: 'Field types' },
    { depth: 3, slug: 'formula', text: 'Formula' },
  ];
  const sections = toSections(body, headings);
  assert.deepEqual(sections.map(s => [s.h, s.a]), [
    ['Field types', 'field-types'], ['Formula', 'formula'], ['Rollup', 'formula'], ['Formula', 'formula'],
  ]);
  assert.match(sections[2].t, /Aggregates/);
  assert.match(sections[3].t, /Back under/);
});

test('an exact phrase query outranks a shorter title that only carries one word inside an identifier', () => {
  const authDocs = {
    quick: [],
    pages: [
      page('/docusign', 'DocuSign integration', 'Integrations', 'Connect DocuSign.', [{ t: 'Set up your DocuSign integration.' }]),
      page('/sms', 'Sign in with SMS Code', 'Authentication', 'Sign in with SMS.', [{ t: 'Send a one-time code to sign in.' }]),
      page('/google', 'Google Sign-in', 'Authentication', 'Sign in with Google.', [{ t: 'Single sign-on with Google.' }]),
    ],
  };
  const results = rank(authDocs, 'sign in');
  assert.equal(results[0].href, '/google');
  assert.equal(results[1].href, '/sms');
  assert.equal(results[2].href, '/docusign');
  assert.ok(results[0].score > results[2].score);
  assert.ok(results[1].score > results[2].score);
});

test('an unfinished last word still earns the phrase bonus, a finished stop word does not', () => {
  const docs = {
    quick: [],
    pages: [
      page('/a', 'Getting started with the API', 'Guides', 'Intro.', [{ t: 'Start here.' }]),
      page('/b', 'Started guide for getting data', 'Guides', 'Other.', [{ t: 'Getting data.' }]),
    ],
  };
  assert.equal(rank(docs, 'getting sta')[0].href, '/a');
});

test('a word typed whole finds the same word written with a hyphen', () => {
  const docs = {
    quick: [],
    pages: [
      page('/setup', 'Set-up guide', 'Guides', 'First steps.', [{ t: 'Install it.' }]),
      page('/other', 'Billing', 'Guides', 'Invoices.', [{ t: 'Pay.' }]),
    ],
  };
  assert.equal(rank(docs, 'setup')[0].href, '/setup');
  assert.equal(rank(docs, 'set-up')[0].href, '/setup');
  assert.equal(rank(docs, 'set up')[0].href, '/setup');
});

test('a passage is complete when its page answers every word, typo corrected, and not for a near miss', () => {
  assert.ok(passages(index, 'stripe').every(found => found.complete));
  const docs = {
    quick: [],
    pages: [
      page('/guides/authoring', 'Authoring pages', 'Guides', 'Write pages.', [
        { h: 'Frontmatter fields', a: 'frontmatter-fields', t: 'Every page starts with frontmatter that names its title.' },
      ]),
    ],
  };
  assert.ok(passages(docs, 'frontmatr').some(found => found.complete), 'a typo is corrected, then complete');
  /* "api" and "key" are on a page; "zebra" is on none: a near miss, never complete. */
  assert.ok(passages(index, 'api key zebra').every(found => !found.complete));
});

test('the highlight marks what a question is about, not the words it is made of', () => {
  assert.deepEqual(highlightTerms('how do I add a user'), ['user', 'add']);
  assert.deepEqual(highlightTerms('Stripe stripe'), ['stripe']);
  /* A query made only of such words keeps them: the highlight stays honest. */
  assert.deepEqual(highlightTerms('how to'), ['how', 'to']);
  assert.deepEqual(highlightTerms('  '), []);
});

test('the first letters of the last word already answer', () => {
  /* "client po" said "No results" where "client por" had twenty (docs.softr.io, 2026-12-19). */
  const docs = {
    quick: [],
    pages: [
      page('/portal', 'Client portal', 'Guides', 'Give each client a portal.', [{ t: 'Open the portal (s).' }]),
      page('/support', 'Client support', 'Guides', 'Answer a client.', [{ t: 'Support your clients.' }]),
      page('/ai', 'Ask AI', 'Guides', 'An assistant.', [{ t: 'It uses AI.' }]),
      page('/air', 'Air travel', 'Guides', 'Fly.', [{ t: 'Aim for the airport.' }]),
    ],
  };
  const found = query => rank(docs, query).map(hit => hit.href);
  assert.deepEqual(found('client po'), ['/portal'], 'a word is matched from its start, never from its middle');
  assert.deepEqual(found('client p'), ['/portal']);
  assert.equal(found('po')[0], '/portal');
  assert.equal(found('s')[0], '/support', 'a stray "s" hides the pages that start with one');
  assert.deepEqual(found('ai'), ['/ai'], 'a word this site uses is that word');
  assert.deepEqual(found('zz'), []);
});

test('what an agent asks is a finished question: its last word is never stretched', () => {
  assert.deepEqual(passages(docs, 'de').map(hit => hit.page.h), []);
});
