---
title: "What's New"
description: "What changed in Duvlify, newest first. Each entry links to the pull request on GitHub."
canonical: "https://duvlify.dev/whats-new"
updated: "2026-12-28"
---

# What's New

## December 28, 2026: One command to update your site

- `npm run upgrade` brings the engine of your site up to date, on a branch of its
  own. Your pages and settings are not touched, and your changes to the engine
  are kept.
  See [Keeping your site up to date](/reference/configuration#keeping-your-site-up-to-date).
- `src/styles/custom.css` is the place for your own styles. An upgrade never
  writes in it.

## December 28, 2026: Faster taps in Safari, and search that answers from the first letter

- On an iPhone, a page starts loading as the finger lands on its link.
- A link loads ahead once, where Chrome used to ask for the page twice. Put
  `data-no-prerender` on a link or a block to opt it out in every browser.
- The search box answers as you type instead of waiting for a pause, and the
  first letters of a word already find pages. "client po" used to say "No
  results".
- A page asks for all its scripts at once.
- When AI Search takes more than 3 seconds, the `search` tool answers with the
  lexical ranking.
  See [Retrieval](/agents/retrieval).
- `/favicon.ico` leads to your icon.
- Wide tables scroll from the keyboard in Safari. Code colors, comments
  included, and badges are easier to read in both themes.

## December 22, 2026: Figures share one scale of text

- In `<Quiz>` and `<Decide>`, the question is larger and only the answers have a
  box. A quiz no longer grows when the reason appears.
  See [Check what was understood](/reference/components#check-what-was-understood).
- With a black or grey accent, `<Quote>` marks its bold words with a highlighter
  instead of a grey tint.
- The title of a figure is 16px, up from 14px.

## December 20, 2026: Charts, quotes, guided tours and figures

- `<Pins>` numbers the zones of a screenshot.
  See [Numbered zones](/reference/components#numbered-zones).
- A code fence marks lines, and shows added and removed ones.
  See [Point at lines](/reference/code-and-diagrams#point-at-lines).
- `<Flow>` draws steps in a row, in a column, in a loop or splitting, and `<Hub>`
  one thing and what surrounds it. Both stack on a phone.
  See [Which figure](/reference/components#which-figure).
- `<PromptNotes>` explains a prompt part by part, and `<Prompt>` puts its words
  first. See [Prompts](/reference/components#prompts).
- `<Quiz>` checks what was understood, `<Decide>` leads to the right option, and
  `<Versus>` sets two ways side by side.
  See [Check what was understood](/reference/components#check-what-was-understood).
- `<Tour>` walks through real screens with two arrows.
  See [A guided tour](/reference/components#a-guided-tour).
- `<Matrix>` shows who can do what.
  See [Who can do what](/reference/components#who-can-do-what).
- `<Chart>` draws a Markdown table as bars, columns, lines or shares, and
  `<Stats>` sets a few numbers large.
  See [Which chart](/reference/components#which-chart).
- `<Quote>` gives the exact words of a person, with their source.
  See [Quotes](/reference/components#quotes).
- `<Prompt>` has one button, Copy. An `actions` left on one is ignored.
- `<DataTable>` sorts a table and exports it as CSV.
  See [Sort and export](/reference/components#sort-and-export).
- A replaced image shows at once, even under the same file name.
- The lines of a chart take the colours farthest from your accent.
- See them together in [Anatomy of a page](/guides/anatomy-of-a-page).

## December 4, 2026: Agents search better, and the bars stop flickering

- With AI Search on, the `search` tool fuses its ranking with the lexical one,
  so a typo and a paraphrased question both find their page. `search` also
  takes `tab` and `prefix`, like `list_pages`.
  See [Both rankings, fused](/agents/retrieval#both-rankings-fused).
- The top bar, the category bar and the mobile page bar are solid. Their blur
  made the page flicker while scrolling on a Mac.
- `/page/` and `http://` answer a permanent 301 to the one canonical URL.
- A redirect can land on a section: `'/old': '/page#heading-id'`.
  See [Renamed pages](/reference/configuration#redirects-renamed-pages).
- A `….2x.webp` capture shows at its real size, an `![](….mp4)` plays as a
  silent loop, and `npm run images:variants` commits the phone copies of a
  large site. See [Images](/reference/code-and-diagrams#images).
- The search dialog marks word starts only, and skips the words a question is
  made of. [#85](https://github.com/DuvInc/duvlify/pull/85)

## November 18, 2026: Single-page tabs drop the sidebar

- A tab that holds one page, like this one, has no sidebar: the page is
  centred instead. Set `sidebar` on a tab in `docs.config.ts` to force it
  either way. See [A tab with a single page](/reference/configuration#a-tab-with-a-single-page).

## November 18, 2026: Hover changes colour at once

- Links, buttons and menu options no longer fade their colours on hover. The
  fade made the sidebar flicker in Chrome while the pointer swept it.
  [#67](https://github.com/DuvInc/duvlify/pull/67)

## November 18, 2026: Tables that read at any width

- Columns of sentences keep a readable width, and a wide table scrolls
  sideways inside its frame. A short first column stays pinned.
- An empty header row, as Notion and GitBook exports write it, is dropped.
- Paragraphs inside `<View>` and `<Visibility>` keep the page's spacing.
  See [Tables](/reference/components#tables).
  [#64](https://github.com/DuvInc/duvlify/pull/64),
  [#65](https://github.com/DuvInc/duvlify/pull/65),
  [#66](https://github.com/DuvInc/duvlify/pull/66)

## November 17, 2026: Dividers

- A Markdown `---` draws the light hairline used under the page title, not a
  black rule. [#63](https://github.com/DuvInc/duvlify/pull/63)

## November 16, 2026: Previews stay out of search

- Only the hosts in `INDEXABLE_HOSTS` are indexable. A preview URL answers
  `noindex` and a disallowing `robots.txt`.
  [#61](https://github.com/DuvInc/duvlify/pull/61),
  [#62](https://github.com/DuvInc/duvlify/pull/62)

## November 7, 2026: Faster page changes

- Docs links are prerendered on hover, so the next page is ready on click.
- The sidebar keeps its scroll position between pages, and the bars stay
  still while the new page comes in.
- The table of contents lights the heading a link jumped to.
  [#52](https://github.com/DuvInc/duvlify/pull/52) to
  [#59](https://github.com/DuvInc/duvlify/pull/59)

## November 2, 2026: Search ranking

- One ranking for the search dialog and for agents, measured against Pagefind.
- "setup" finds "Set-up", and an exact phrase ranks first.
  [#29](https://github.com/DuvInc/duvlify/pull/29) to
  [#35](https://github.com/DuvInc/duvlify/pull/35)
