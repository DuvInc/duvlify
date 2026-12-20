---
title: "Anatomy of a page"
description: "What a reader sees on a page, where each part comes from, what the build makes of one MDX file, and how to have an agent write the next one."
canonical: "https://duvlify.dev/guides/anatomy-of-a-page"
updated: "2026-12-20"
---

# Anatomy of a page

You write one MDX file. The build adds everything around it. This page shows
what comes from where, so you know which file to open when something needs to
change.

## What the reader sees

![A documentation page with its category tabs, sidebar, article and table of contents](/screenshots/page-anatomy.webp)

1. **Categories**: One per tab in `docs.config.ts`.
2. **Sidebar**: The groups of the open tab, in the order you list them.
3. **Search**: Every published page, by section.
4. **Article**: Your file. The title and the line under it are its frontmatter.
5. **Page actions**: Copies the page as Markdown, or opens it in an assistant.
6. **On this page**: The headings of the article.

_The Authoring page of this site, on a laptop._

## One file in, five outputs

**The build**: Joins the two files

In:

- **page.mdx**: What the page says.
- **docs.config.ts**: Where the page sits.

Out:

- **HTML**: For readers and search engines.
- **Markdown**: The same page at `/page.md`.
- **Search index**: Fetched on the first search.
- **llms.txt**: The map an agent reads first.
- **Share card**: A 1200×630 image.

## Add a page

Create the file, then list its id in a navigation group:

```diff title="src/docs.config.ts"
  {
    label: 'Publishing',
    icon: 'folder',
-   pages: ['guides/deployment'],
+   pages: ['guides/deployment', 'guides/refunds'],
  },
```

The build then takes one of three paths:

1. **npm run build**: Reads every file in `content/`.

- **If: Listed in a group**

  1. **The page ships**: It gets its URL, its Markdown and its place in search.
- **If: Listed nowhere**

  1. **The build stops**: The error names every page with no group.
- **If: draft: true**

  1. **The page waits**: It stays in the repository, out of every output.

## Have an agent write it

**A prompt for a first draft**

```text
Write content/guides/refunds.mdx for a support agent who handles a refund for the first time.
Use only what src/billing/refunds.ts does. If the code does not answer a question, list the question at the end.
Read content/reference/components.mdx first, and use a component only where a sentence is not enough.
List the page in src/docs.config.ts, then run npm test until it passes.
```

- **One page, one reader**: A named reader settles what to explain and what to skip.
- **A source**: Without one, a model fills the gaps with plausible rules.
- **The vocabulary**: Otherwise it invents tags, and the build refuses them.
- **A check it can run**: The agent finds its own broken link before you do.

For a page that already exists, ask for the difference instead:

**Update a page**

Run it after a change to the product.

Compare `content/guides/refunds.mdx` with the code it describes. Fix each
statement that is no longer true, and leave every other sentence as it is.

## What an agent saves

The Markdown copy drops the interface around the article. Sizes of this site's
own pages, uncompressed:

| Page            | HTML     | Markdown | HTML / Markdown |
| --------------- | -------- | -------- | --------------- |
| Getting started | 98.2 KB  | 7.0 KB   | 14.0×           |
| Why Duvlify     | 95.0 KB  | 13.3 KB  | 7.1×            |
| Authoring pages | 94.5 KB  | 8.2 KB   | 11.5×           |
| API reference   | 105.0 KB | 9.8 KB   | 10.8×           |
| Deploying       | 127.1 KB | 29.8 KB  | 4.3×            |
| Configuration   | 136.3 KB | 30.5 KB  | 4.5×            |
| Retrieval       | 97.8 KB  | 18.8 KB  | 5.2×            |

_Measured on the build of December 20, 2026._

## Next

- [Components](/reference/components): the full vocabulary, live.
- [Frontmatter](/reference/frontmatter): every field a page can set.
