---
title: "Components"
description: "The complete component vocabulary, rendered on the page that documents it, including callouts, cards, steps, tabs, and trees."
canonical: "https://duvlify.dev/reference/components"
updated: "2026-12-20"
---

# Components

Prefer a semantic PascalCase tag over styling content with `className`. The
complete vocabulary is declared in
[`src/components/mdx-components.ts`](https://github.com/DuvInc/duvlify/blob/main/src/components/mdx-components.ts),
with one line per author-facing name. An unknown tag fails the build and names
itself in the error.

Everything on this page is live. Each example shows exactly what the
component does.

## The vocabulary

| Group                  | Tags                                                                                                                              |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Structure              | `Tabs`, `Tab`, `CodeGroup`, `CodeBlock`, `Steps`, `Step`, `Columns`, `Column`, `Panel`, `Frame`, `DataTable`                      |
| Emphasis               | `Callout`, `Note`, `Warning`, `Info`, `Tip`, `Check`, `Danger`, `Banner`, `Badge`, `Update`, `Tooltip`                            |
| Content and API        | `Prompt`, `PromptNotes`, `PromptPart`, `ParamField`, `ResponseField`, `RequestExample`, `ResponseExample`, `Examples`, `Endpoint` |
| Disclosure             | `Accordion`, `AccordionGroup`, `Expandable`                                                                                       |
| Audience and variants  | `View`, `Visibility`                                                                                                              |
| Navigation and visuals | `Card`, `CardGroup`, `Tile`, `Tree`, `TreeFolder`, `TreeFile`, `Icon`, `Mermaid`, `Color`, `ColorRow`, `ColorItem`                |
| Figures                | `Pins`, `Pin`, `Flow`, `FlowStep`, `FlowBranch`, `Hub`, `HubItem`, `Versus`, `Side`, `Matrix`                                     |
| Numbers and voices     | `Chart`, `Stats`, `Stat`, `Quote`                                                                                                 |
| Interactive            | `Tour`, `TourStop`, `Quiz`, `Question`, `Option`, `Decide`, `Ask`, `Answer`, `Outcome`                                            |
| Actions                | `CTA`, `Button`                                                                                                                   |

Some tags have shorter aliases. Duvlify keeps them because they match the
notation most documentation already uses: `FileTree`/`Folder`/`File` for the
tree, `Response` for `ResponseField`, `LinkButton` for `Button`, and
`Color.Row`/`Color.Item` and `Tree.Folder`/`Tree.File` as member expressions of
their parent. Each alias is the same component as its full name.

## Callouts

A callout is one bordered, tinted aside. The `tone` prop selects both the tint
and the icon. `Note`, `Tip`, `Info`, `Check`, `Warning`, and `Danger` are
one-line wrappers that each pick a tone, so a page never has to name a colour
directly.

> **Info: A callout with a title**
>
> Use a callout when the statement is true of one passage. Use
> [`<Banner>`](#banners) when it is true of the whole page.

> **Tip**
>
> A tip, written as `<Tip>` rather than `<Callout tone="tip">`.

> **Warning**
>
> A warning. The reader can still proceed, but should know something first.

> **Danger**
>
> A danger, for consequences that cannot be undone.

```mdx
<Callout title="A callout with a title" tone="info">
  Reach for a callout when the statement is true of one passage.
</Callout>

<Tip>A tip, written as `<Tip>` rather than `<Callout tone="tip">`.</Tip>
```

Available tones: `info`, `note`, `success`, `tip`, `check`, `warning`, `danger`.

## Cards and tiles

[**A linked card**](/getting-started)

With `href` set, the card renders as an anchor and grows an arrow.

**An unlinked card**

Without `href`, the card is a plain titled block.

```mdx
<CardGroup cols={2}>
  <Card title="A linked card" href="/getting-started">
    <Icon slot="icon" name="rocket" size={22} />
    Given `href` it renders as an anchor and grows an arrow.
  </Card>
</CardGroup>
```

A card's title is an `h3`, right for cards under an `h2`. Cards placed straight
after the page title skip a level, which screen readers and SEO audits flag.
Put them under an `h2`, or set `headingLevel={2}` on each card.

### Two meanings of `cols`

Both `<Columns>` and `<CardGroup>` take `cols`, but the prop means different
things for each.

|             | `cols` means      | `cols={1}`          | `cols={4}` in the reading column                                       |
| ----------- | ----------------- | ------------------- | ---------------------------------------------------------------------- |
| `Columns`   | exactly this many | one full-width cell | four narrow cells                                                      |
| `CardGroup` | at most this many | one full-width card | three; the reading column is not wide enough for a fourth \~210px card |

`Columns` follows the exact layout the author wrote. `CardGroup` never packs
more than `cols`, but packs fewer once the column is too narrow for that many
\~210px cards, which is the one case where four genuinely becomes three. Two
and three do not have that excuse: asked for two, a group renders two,
whatever the container's width. Five cards at `cols={3}` below are the proof,
run rather than described:

**One**

**Two**

**Three**

**Four**

**Five**

Three cards, then two: never four, and never one alone stretched to fill the
row. Both props take values 1 to 4 and collapse to one column on a phone.

## Steps

1. **Numbered automatically**

   The marker counts steps for you. Pass `icon` to replace the number. Pass
   `stepNumber` to continue a sequence that started elsewhere.
2. **Any content inside**

   Including code fences, callouts and tables.

```mdx
<Steps>
  <Step title="Numbered automatically">The marker counts for you.</Step>
  <Step title="Any content inside">Including code fences and callouts.</Step>
</Steps>
```

## Tabs

**First**

Tab panels can hold anything a page can.

**Second**

Including fences, callouts and tables.

**Third**

Three panels here.

Tab groups **synchronize when they offer the same labels in the same order**.
For example, every "npm / pnpm / yarn" group on a site moves together, and the
site remembers the choice for the next page. Groups that share only one label
do not synchronize. A group offering "REST" alongside two other options is a
different group from one offering "REST" alongside four options. Treating them
as the same group made unrelated sections jump together.

| Prop                  | Effect                                                                          |
| --------------------- | ------------------------------------------------------------------------------- |
| `sync={false}`        | Keeps this group local, on `Tabs`, `CodeGroup` or `RequestExample`              |
| `defaultTabIndex={1}` | Starts on the second panel. A reader's remembered choice takes priority over it |
| `dropdown`            | On `CodeGroup`, for when a horizontal language strip would be crowded           |

## Disclosure

**An accordion**

Closed by default. Pass `defaultOpen` to start it open. Pass `icon` for a
glyph beside the label.

**A second one**

Grouped in an `<AccordionGroup>`, so the accordions share one border.

`<Expandable>` is the lighter variant. Use it to reveal a nested object's
fields inside a parameter list, rather than a section of prose.

## Parameter fields

**`page_id`** (`string`, required)

The page identifier. `path`, `query`, `header`, and `body` each set where
the parameter lives, and the label reflects the choice.

**`limit`** (`integer`, 20)

Records per page. The API clamps requests above the maximum instead of
rejecting them.

```mdx
<ParamField path="page_id" type="string" required>
  The page identifier.
</ParamField>
```

On an [OpenAPI endpoint page](/guides/api-reference) you do not write these by
hand. The framework generates them from the spec. Write them yourself only for
an API this framework does not drive, or for a configuration object.

## Badges, updates and tooltips

A badge is filled by default, takes a colour, and can be outlined or carry an
icon: Default, green,
outlined, and
with an icon.

A tooltip wraps inline text.

## August 3, 2026: What changed

`<Update>` is the changelog entry: a dated block with optional tags, meant
to stack down a release-notes page. Its permalink combines the label and
title, in slugified form, so two releases on the same day have distinct
links. Existing date-only links still resolve. The Markdown copy keeps
the date, title, and description too.

## Banners

`<Banner>` states something true of one page, in the reading column:

> **Warning: Superseded**
>
> This section is kept for reference.

For an announcement on **every** page, set `site.banner` in
`src/docs.config.ts` instead. This creates the strip fixed above the navbar,
which this site is using right now. There is deliberately no per-page
equivalent of that strip. A fixed bar states something true of the whole
documentation set. Something true of one page belongs in the page instead.

The site remembers a dismissal against the exact text of the banner.
Publishing new wording shows the banner again to everyone who dismissed the
previous version. This same behaviour makes the strip unsuitable for anything
a reader must not be able to hide.

## Calls to action

`<CTA>` is a block asking the reader to do one thing. The default layout puts
the headline and its supporting line on the left and the action on the right:

**Ready to deploy?**

One command puts this site on Cloudflare, with the Worker and the MCP server included.

[Deploy it](/guides/deployment)

```mdx
<CTA
  title="Ready to deploy?"
  description="One command puts this site on Cloudflare."
  href="/guides/deployment"
  label="Deploy it"
/>
```

### Three layouts

Each answers a different question about where the block sits.

`row` is the default and belongs mid-page: it costs about the height of a
paragraph and reads as one line of intent. A mark can sit at its left:

_For agents_

**Your docs as callable tools**

An MCP server at /mcp, with search, fetch and `list_pages.`

[Serve agents](/agents/overview)

`stack` centres everything for the end of a page, where the reader has finished
and the block is the next step rather than an aside:

_Get started_

**Build your documentation on your own terms**

Clone it, write Markdown, and own every file the build produces. No per-seat bill, no vendor between you and your readers.

[Start in one command](/getting-started)

`split` gives an image half the block, with the text and action in the other
half. Use it when the picture is doing part of the persuading:

_Reference_

**Every component, on one page**

This page. Copy any example straight into your own content.

[Browse components](/reference/components)

This one carries `actionWidth="auto"`, so narrow the window and its button stays
at its own size, flush with the text, rather than stretching. Every other block
on this page keeps the default. See [how wide the action
goes](#how-wide-the-action-goes) for when each is right.

### Variants

`surface` is the default sunken panel, `accent` fills with the brand colour for
the one call to action on a landing page, and `outline` is a hairline and
nothing else for a quiet nudge in a long page:

**Prefer to read the source?**

Duvlify is MIT-licensed.

[Read the source](https://github.com/DuvInc/duvlify)

### More than one action

Pass buttons to the `actions` slot instead of using `href` and `label`. The
slot takes `<Button>`, so each action chooses its own weight:

**Two ways in**

Start from the template, or read how the build works first.

[Get started](/getting-started)

[How it works](/reference/architecture)

```mdx
<CTA variant="accent" title="Two ways in" description="…">
  <Fragment slot="actions">
    <Button href="/getting-started">Get started</Button>
    <Button href="/reference/architecture" variant="secondary">How it works</Button>
  </Fragment>
</CTA>
```

### Buttons on their own

`<Button>` works outside a CTA. It is always a link: a `<button>` in static
documentation would need JavaScript to mean anything, and a control that looks
pressable and does nothing is worse than prose. Three variants and three sizes:

[Primary, large](/getting-started)

[Secondary](/guides/authoring)

[Ghost, small](/why)

### How wide the action goes

Once the block stacks (on a phone, or in `stack`), the action takes the full
width by default, because a 36px pill alone on a narrow line reads as orphaned
rather than as the thing to tap. `actionWidth="auto"` keeps it at its natural
size, aligned with the text above it, which is right for a block that is an
aside rather than the point:

**Curious about the trade-offs?**

What Duvlify gives up to stay a framework rather than a product.

[Read why](/why)

```mdx
<CTA actionWidth="auto" title="…" href="/why" label="Read why" />
```

### Colours outside the theme

`background` takes any CSS colour, for a block that has to match something the
theme does not know about.

**A colour of its own**

Borders inside redraw from the text colour, so they stay correct on any fill.

[Theming](/reference/theming)

> **Warning: Pass foreground with background**
>
> Nothing derives a readable text colour from an arbitrary background. CSS cannot
> do it portably, and guessing would give a block that is legible on the palette
> it was tested against and not on the next one. Left unset, the text stays the
> theme's: right for a pale tint, wrong for a saturated fill, and wrong in a way
> you see immediately rather than on someone else's screen.

On a filled block the button is the topbar's secondary button, `--surface`
behind `--text`. Those two invert together with the colour mode, so the pill is
light with dark text on a light page and dark with light text on a dark one,
which a literal grey could not do.

That pairing holds against the theme's own colours, and cannot hold against one
it has never seen: a fixed `background` stays put while `--surface` flips, so a
dark custom fill that reads well in light mode gets a near-black pill on it in
dark mode. Measured on the block above before its action colours were set:
1.26:1, a button you could lose against its own block. So a custom `background`
is a commitment to `actionBackground` and `actionForeground` as well: the same
bargain as `foreground`, for the same reason.

## Images and frames

Wrap a Markdown image in `<Frame>` to give it a border and an optional caption.
Click the image to open it at a larger size.

![Layered green mountain ridges under a pale yellow sun](/frame-demo.svg)

_A landscape illustration with a caption._

```mdx
<Frame caption="A landscape illustration with a caption.">
  ![Layered green mountain ridges under a pale yellow sun](/frame-demo.svg)
</Frame>
```

Leave out `caption` when the image needs no visible label. Keep the alt text.

![A fictional activity dashboard with a rising line and five violet bars](/frame-dashboard.svg)

### Numbered zones

`<Pins>` points at parts of a screenshot. Write the image first, then one
`<Pin>` per zone. `x`, `y`, `w` and `h` are percentages of the image, from its
top left corner.

![A weekly activity dashboard with two panels](/frame-dashboard.svg)

1. **Visits**: Pointing at a line lights its zone.
2. **Top pages**: So does pointing at the zone itself.

```mdx
<Pins caption="Optional.">
  ![A weekly activity dashboard with two panels](/frame-dashboard.svg)
  <Pin title="Visits" x={12} y={42} w={46.5} h={38}>Pointing at a line lights its zone.</Pin>
</Pins>
```

### A guided tour

`<Tour>` walks through real screens with two arrows. Write an image, then the
steps that happen on it: each `<TourStop>` uses the image before it, and the
camera moves to its zone. The zone is in percent, as in `<Pins>`. Without one,
the whole image shows. Give it captures 3200 pixels wide: the camera
comes close, and stops sooner on a smaller image rather than blur it.

![The search dialog, open over a page](/screenshots/tour-search.webp)

1. **Type a word**: Press ⌘K on any page.
2. **Pick a section**: A result opens on the section, not at the top of the page.

![The Redirects section of the migration guide](/screenshots/tour-page.webp)

3. **Read the answer**: The section is there when the page opens.

![The same page with its actions menu open](/screenshots/tour-menu.webp)

4. **Hand it to an assistant**: The menu copies the page as Markdown, or opens it in ChatGPT, Claude or Perplexity.

_From a question to its answer, on this site._

```mdx
<Tour title="Optional." caption="Optional.">
  ![The search dialog](/screenshots/search.webp)
  <TourStop title="Type a word" x={26} y={13} w={48} h={7}>Press ⌘K on any page.</TourStop>
  ![The page it opens](/screenshots/page.webp)
  <TourStop title="Read the answer">The section is there when the page opens.</TourStop>
</Tour>
```

## File trees

- `app/`
  - `index.mdx`
  - `guides/`
    - `authoring.mdx`
- `astro.config.ts`

```mdx
<Tree>
  <TreeFolder name="app">
    <TreeFile name="index.mdx" />
  </TreeFolder>
</Tree>
```

`FileTree`, `Folder`, and `File` are aliases for the same three components.
`Tree.Folder` and `Tree.File` are the same components again, written as member
expressions of their parent. The tree above uses this member-expression form.
All three notations leave identical Markdown in the page's twin, so an agent
reading it sees a folder listing rather than component syntax.

## Colours

- **Accent**: `{ light: '#16866a', dark: '#68b09e' }`
- **Accent strong**: `#0f5e4a`

`<Color.Item>` takes either one value or a `{ light, dark }` pair. It captions
the swatch with exactly what you wrote, not a sanitised version of it. Use
`variant="table"` for a labelled palette. Leave it off for a compact row.

## Columns

Exactly two cells. `Columns` follows the layout you drew.
Collapses to one column on a phone.

## Dividers

A divider is plain Markdown, not a tag: three dashes on a line of their own,
with a blank line above. It draws the same light hairline as the one under
the page title.

---

The break above is a `---`. Use one between two parts of a page that do not
need headings of their own. When the next part has a name, a heading already
separates them.

```mdx
The end of one part.

---

The start of the next.
```

The blank line above the dashes matters. Without it, Markdown reads the
paragraph above as a heading.

## Tables

A table is plain Markdown too. The build measures each column: a column of
short values stays narrow, a column of sentences keeps a readable width. When
the columns no longer fit, the table scrolls sideways inside its frame, and a
short first column stays pinned so each row keeps its name.

| Column     | Longest cell         | Minimum width | How it reads                                                                                                | Typical content                                     |
| ---------- | -------------------- | ------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Values     | Up to 24 characters  | None          | As narrow as its widest value, so a column of short answers never takes room from the columns that need it. | `Yes`, `N/A`, a type name, a version number         |
| Phrases    | 25 to 60 characters  | 10rem         | Wraps onto two or three short lines instead of one word per line.                                           | A scope, a default value spelled out, a short label |
| Sentences  | 61 to 160 characters | 15rem         | About 34 characters per line at the table's 14px, close to a comfortable reading measure.                   | A description, a rule, what a setting changes       |
| Paragraphs | Over 160 characters  | 20rem         | Wider still, so a long cell doesn't grow its row ten lines tall.                                            | An explanation with an example in brackets          |

An empty first row of headers, as Notion and GitBook exports write it, is
dropped: the row below it becomes the header.

### Sort and export

Wrap a table of figures in `<DataTable>` and each heading becomes a sort button.
`download` names the CSV file and adds the two actions. `sort={false}` keeps
your order. A column sorts as numbers when all its cells share one unit.

| Status | Meaning           | Retry after |
| ------ | ----------------- | ----------- |
| 429    | Too many requests | 30 s        |
| 503    | Unavailable       | 5 s         |
| 409    | Conflict          | 1 s         |

_Press a heading to sort._

```mdx
<DataTable download="status-codes" caption="Press a heading to sort.">

| Status | Meaning | Retry after |
| --- | --- | --- |
| 429 | Too many requests | 30 s |

</DataTable>
```

### Who can do what

Wrap a table in `<Matrix>` and each `Yes` or `No` cell becomes a mark. Any other
cell is a "yes, but" and keeps its words. On a page in another language, give
the two words: `yes="Oui"` and `no="Non"`.

|        | Read | Edit | Publish       | Manage billing |
| ------ | ---- | ---- | ------------- | -------------- |
| Admin  | Yes  | Yes  | Yes           | Yes            |
| Editor | Yes  | Yes  | With a review | No             |
| Viewer | Yes  | No   | No            | No             |

_Sample roles._

```mdx
<Matrix caption="Optional.">

| | Edit | Publish |
| --- | --- | --- |
| Editor | Yes | With a review |
| Viewer | No | No |

</Matrix>
```

## Numbers

### Which chart

A chart is a Markdown table inside `<Chart>`: names in the first column, numbers
in the next ones. `type` says what the reader should see.

| The reader asks                            | Use                                      |
| ------------------------------------------ | ---------------------------------------- |
| Which one is bigger?                       | `type="bars"`, the default               |
| How much in each period?                   | `type="columns"`                         |
| Where is it going?                         | `type="line"`, up to four lines          |
| What is it made of?                        | `type="share"`, parts that add up to 100 |
| What are the two or three numbers to keep? | [`<Stats>`](#numbers-that-stand-alone)   |
| What is the exact value of many rows?      | [`<DataTable>`](#sort-and-export)        |

### Compare

`pick` names the row the chart is about, and the others turn grey. Say in the
`caption` where the numbers come from.

**Weight of a page, as Markdown**

| Page            | Weight  |
| --------------- | ------- |
| Configuration   | 30.5 KB |
| Deploying       | 29.8 KB |
| Retrieval       | 18.8 KB |
| Getting started | 7.0 KB  |

_Measured on the build of December 20, 2026._

```mdx
<Chart title="Optional." pick="Getting started" caption="Where the numbers come from.">

| Page | Weight |
| --- | --- |
| Configuration | 30.5 KB |
| Getting started | 7.0 KB |

</Chart>
```

Every number keeps the text you wrote, and is read in the language of your site
(`seo.language`): `1,234` is a thousand in English and a decimal in French. All of them need the same unit, and the
build stops on a negative number, an empty cell or two units, because a wrong
chart looks like a right one.

### A short run of periods

**Pages published**

| Month     | Pages |
| --------- | ----- |
| July      | 4     |
| August    | 2     |
| September | 7     |
| October   | 9     |
| November  | 12    |
| December  | 15    |

_Sample data._

### A trend

Point at the chart to read one period. The table stays under it, closed, for
the exact numbers. `data` renames its label on a page in another language.

**Questions sent to support, per week**

| Week | After the docs | Before |
| ---- | -------------- | ------ |
| W1   | 162            | 140    |
| W2   | 170            | 146    |
| W3   | 158            | 151    |
| W4   | 131            | 149    |
| W5   | 112            | 157    |
| W6   | 98             | 160    |
| W7   | 84             | 166    |
| W8   | 70             | 172    |

_Sample data._

```mdx
<Chart type="line" pick="After the docs">

| Week | After the docs | Before |
| --- | --- | --- |
| W1 | 162 | 140 |
| W2 | 170 | 146 |
| W3 | 158 | 151 |

</Chart>
```

### Parts of a whole

**Where a page is read**

| Place     | Share |
| --------- | ----- |
| Browser   | 58%   |
| Assistant | 21%   |
| API       | 14%   |
| MCP       | 7%    |

_Sample data._

### Numbers that stand alone

- **4**: shapes of chart
- **0**: chart libraries downloaded

```mdx
<Stats caption="Optional.">
  <Stat value="4">shapes of chart</Stat>
  <Stat value="0">chart libraries downloaded</Stat>
</Stats>
```

## Quotes

`<Quote>` holds the exact words of a person. Bold words are highlighted, `href`
leads to the source, and `photo` adds a face. A Markdown `>` stays the way to
set a passage apart.

> The idea is that a Markdown-formatted document should be **publishable as-is, as plain text**, without looking like it’s been marked up with tags or formatting instructions.
>
> [**John Gruber**](https://daringfireball.net/projects/markdown/), Creator of Markdown

```mdx
<Quote name="John Gruber" role="Creator of Markdown" href="https://daringfireball.net/projects/markdown/">
  The idea is that a Markdown-formatted document should be **publishable as-is**.
</Quote>
```

Two voices on one subject go side by side in `<Columns>`.

> I know the answer is written somewhere. I just never find it in time.
>
> **Maya Lind**, Support, sample

> I answer the same five questions every week, in five different channels.
>
> **Tom Okafor**, Operations, sample

## Prompts

`<Prompt>` is a prompt to copy. `<PromptNotes>` adds the reason for
each part: point at a part to read it. It copies the prompt alone.

**Review a page**

Paste it in your coding agent.

Read this page as a first-time reader. List each sentence you had to read twice.

**The same, explained**

```text
Read this page as a first-time reader.
List each sentence you had to read twice.
```

- **A point of view**: It stops the model from judging as an expert.
- **Something to count**: A list can be checked. An opinion cannot.

```mdx
<PromptNotes title="The same, explained">
  <PromptPart title="A point of view" text="Read this page as a first-time reader.">It stops the model from judging as an expert.</PromptPart>
</PromptNotes>
```

## Check what was understood

`<Quiz>` asks one question at a time. Exactly one `<Option>` is `right`, and
`why` shows as soon as the reader picks. Nothing is sent or stored.

**Did the essentials land?**

1. **What sets the URL of a page?**

   - Its title
   - Where its file sits in content/
   - Its position in the sidebar

   Answer: Where its file sits in content/. There is no path field: move the file and the URL moves.
2. **You add a page and list it in no group. What happens?**

   - It ships without a sidebar row
   - The build stops
   - It becomes a draft

   Answer: The build stops. The error names every page with no group, so none is lost.

```mdx
<Quiz title="Did the essentials land?">
  <Question ask="What sets the URL of a page?" why="There is no path field.">
    <Option>Its title</Option>
    <Option right>Where its file sits in content/</Option>
  </Question>
</Quiz>
```

## Help the reader choose

`<Decide>` asks, then answers. Each `<Answer>` names the `id` it leads to:
another `<Ask>`, or an `<Outcome>`. A wrong `id` fails the build.

**Which callout do you need?**

What is it true of?

- One passage: **Can the reader lose something?**
- The whole page: **Banner**

Can the reader lose something?

- Yes, for good: **Danger**
- Yes, some time: **Warning**
- No: **Note**

Outcomes:

- **Banner**: It sits above the title.
- **Danger**: Place it before the step, not after.
- **Warning**: Say what to check first.
- **Note**: Or a plain sentence, if it fits in the text.

```mdx
<Decide title="Which callout do you need?">
  <Ask id="scope" title="What is it true of?">
    <Answer to="note">One passage</Answer>
    <Answer to="banner">The whole page</Answer>
  </Ask>
  <Outcome id="banner" title="Banner">It sits above the title.</Outcome>
  <Outcome id="note" title="Note">Or a plain sentence.</Outcome>
</Decide>
```

## Do and don't

**Avoid**

- Click the blue button
- As mentioned above

**Prefer**

- Select **Create key**
- A link to the section

```mdx
<Versus caption="Optional.">
  <Side title="Avoid" tone="bad">
    - Click the blue button
  </Side>
  <Side title="Prefer" tone="good">
    - Select **Create key**
  </Side>
</Versus>
```

## The right rail

Top-level `Panel`, `RequestExample`, and `ResponseExample` content can occupy the
sticky right rail instead of the reading column. The `rightRail` field in
frontmatter decides. A panel placed on an ordinary page stays inline, which is
the default rather than a special case:

**A panel, inline.** This page keeps its table of contents, so the build
leaves this panel where it was written. See
[Page layouts](/reference/page-layouts), which uses the other setting and
therefore shows this same component in the rail.

## Page-wide variants

Use `<View>` for one page-wide language or framework selector. Use `<Tabs>`
for alternatives local to one passage. Two or more views make the selector
appear. One view on its own renders as an ordinary section. This is what
makes it safe to write a page one view at a time.

**TypeScript**

With two or more views on a page, a single selector appears above them and
switches the whole page at once. This is the TypeScript variant.

**Python**

This is the Python variant. Only one view is visible at a time. The
selector is the platform's own `<select>` element, so an option cannot
carry an icon. This is why a `View` is labelled by its `title` alone.

For content that differs between readers and models, rather than between
frameworks, use `<Visibility>`:

You are reading the Markdown twin, so this paragraph appears. The rendered
page carries a different paragraph in its place.

Full explanation in [Authoring](/guides/authoring#content-for-humans-content-for-agents).

## Diagrams

`<Mermaid>` is the component form of a diagram. A fenced ` ```mermaid ` block
is the usual way to write one, and
[Code and diagrams](/reference/code-and-diagrams#diagrams) covers both. Use the
component for a one-liner, or for the interactive controls:

```mermaid
`flowchart LR
A["content/page.mdx"] --> B["HTML"]
A --> C["page.md"]
A --> D["share card"]
C --> E["fetch tool"]`
```

`actions={true}` adds pan, zoom, reset, and a fullscreen viewer on hover or
keyboard focus. `placement` positions the inline controls. Set
`actions={false}` to make a deliberately static diagram.

### Which figure

| You want to show                                       | Use                                                                 |
| ------------------------------------------------------ | ------------------------------------------------------------------- |
| What the reader does, with code or images in each step | [`<Steps>`](#steps)                                                 |
| What happens, in order                                 | [`<Flow>`](#what-happens-in-order)                                  |
| An order that starts again                             | [`<Flow loop>`](#steps-that-start-again)                            |
| An order that ends in two or three ways                | [`<Flow>` with `<FlowBranch>`](#steps-that-split)                   |
| One thing, what feeds it and what it gives             | [`<Hub>`](#one-thing-and-what-surrounds-it)                         |
| A merge, or any other graph                            | Mermaid                                                             |
| Who can do what                                        | [`<Matrix>`](#who-can-do-what)                                      |
| Numbers                                                | [`<Chart>`](#which-chart) or [`<Stats>`](#numbers-that-stand-alone) |
| What a person said                                     | [`<Quote>`](#quotes)                                                |

### What happens, in order

`<Flow>` takes its shape from its content. Two to four steps make a row, five or
more a column, and every shape is a column on a phone. A step shows its `icon`,
or its number without one. `direction="column"` asks for the column sooner.

1. **Write**: One MDX file in `content/`.
2. **Build**: The page, its Markdown, its search entry.
3. **Deploy**: Static files on Cloudflare.

```mdx
<Flow title="Optional." caption="Optional.">
  <FlowStep title="Write" icon="file">One MDX file in `content/`.</FlowStep>
  <FlowStep title="Build" icon="layers">The page, its Markdown, its search entry.</FlowStep>
  <FlowStep title="Deploy" icon="globe">Static files on Cloudflare.</FlowStep>
</Flow>
```

### Steps that start again

`loop` says what starts them again. It takes two, three, four or six steps.

1. **The product changes**: A screen, a label, a limit.
2. **The agent compares**: The page against the code.
3. **You review**: Only the sentences that changed.
4. **The site builds**: Page, Markdown and search at once.

Then back to step 1: At the next release.

```mdx
<Flow loop="At the next release">
  <FlowStep title="The product changes">A screen, a label, a limit.</FlowStep>
  <FlowStep title="The agent compares">The page against the code.</FlowStep>
  <FlowStep title="You review">Only the sentences that changed.</FlowStep>
</Flow>
```

### Steps that split

End a `<Flow>` with two or three `<FlowBranch>`. `when` is the condition,
and `tone` (`good` or `bad`) colours it.

1. **A request arrives**

- **If: Accept: text/markdown**

  1. **The .md copy**
- **If: Anything else**

  1. **The HTML page**

```mdx
<Flow caption="Optional.">
  <FlowStep title="A request arrives" icon="globe" />
  <FlowBranch when="Accept: text/markdown">
    <FlowStep title="The .md copy" />
  </FlowBranch>
  <FlowBranch when="Anything else">
    <FlowStep title="The HTML page" />
  </FlowBranch>
</Flow>
```

### One thing and what surrounds it

`<Hub>` puts one thing in the middle, what feeds it on the left and what it
gives on the right.

**Worker**

In:

- **Request**

Out:

- **HTML**
- **Markdown**

```mdx
<Hub title="Worker" text="Optional." icon="zap">
  <HubItem side="in" title="Request" icon="globe" />
  <HubItem side="out" title="HTML" icon="file" />
  <HubItem side="out" title="Markdown" icon="bot" />
</Hub>
```

## Icons

`<Icon>` places any icon the site knows about, and every `icon` slot on a
`Card` or a `Tile` takes the same names:

```mdx
<Icon name="rocket" size={20} />
```

[Code and diagrams](/reference/code-and-diagrams#icons) explains where the names
come from, and why a page should never use a raw emoji instead.

> **Note: One tag you rarely write**
>
> `ApiResponseDetails` renders the response documentation for an OpenAPI
> operation. Endpoint pages get it from the generated layout. It is in the
> vocabulary so a hand-written page can place it, but a hand-written page
> usually should not.
