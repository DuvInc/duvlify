/**
 * Lines an author points at in a fenced code block.
 *
 *     ```ts title="src/docs.config.ts" {2} ins={4-5} del={3}
 *
 * `{2}` marks lines, `ins={…}` and `del={…}` show a change. The marks live on
 * the fence, never in the code, so what a reader copies is code that runs.
 *
 * Read in two places: shikiCodeMeta turns them into classes for the page, and
 * mdx-to-markdown.ts turns a change into a `diff` fence for the Markdown twin,
 * where a class says nothing and a removed line would pass for a kept one.
 */
export interface CodeMarks {
  mark: Set<number>;
  ins: Set<number>;
  del: Set<number>;
}

/** `1,4-6` as the line numbers it names. */
function lines(list: string | undefined, lineCount: number): Set<number> {
  const found = new Set<number>();
  for (const part of (list ?? '').split(',').map(value => value.trim()).filter(Boolean)) {
    const range = part.match(/^(\d+)(?:-(\d+))?$/);
    if (!range) throw new Error(`Code block: "${part}" is not a line or a range such as 4-6`);
    const from = Number(range[1]);
    const to = Number(range[2] ?? range[1]);
    if (from < 1 || to < from) throw new Error(`Code block: "${part}" is not a range of lines`);
    if (to > lineCount) throw new Error(`Code block: line ${to} is marked, and the block has ${lineCount}`);
    for (let line = from; line <= to; line += 1) found.add(line);
  }
  return found;
}

export function codeMarks(meta: string | null | undefined, lineCount: number): CodeMarks {
  /* A title may hold anything, braces included. */
  let rest = (meta ?? '').replace(/title="[^"]*"/, '');
  const take = (pattern: RegExp) => {
    const found = rest.match(pattern)?.[1];
    rest = rest.replace(pattern, '');
    return lines(found, lineCount);
  };
  const ins = take(/\bins=\{([\d\s,-]+)\}/);
  const del = take(/\bdel=\{([\d\s,-]+)\}/);
  const mark = take(/(?<![\w=])\{([\d\s,-]+)\}/);
  const both = [...ins].find(line => del.has(line));
  if (both) throw new Error(`Code block: line ${both} is both added and removed`);
  return { mark, ins, del };
}
