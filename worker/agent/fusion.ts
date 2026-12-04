/**
 * Reciprocal rank fusion of two page rankings, best first.
 *
 * AI Search is better on a paraphrased question and the lexical ranking on a typo, a short term or
 * a word the documentation uses exactly. A 25-question check of docs.softr.io (2026-11-02) had AI Search
 * alone right in 19 and the lexical ranking alone in 22, and each missed questions the other got.
 * Fusing the two page rankings keeps what both agree on, and a page only one finds still
 * surfaces. `k` is small so the top of each list counts for most.
 */
export function fusePages(semantic: string[], lexicalPages: string[], k = 10): string[] {
  const score = new Map<string, number>();
  for (const list of [semantic, lexicalPages]) {
    list.forEach((page, rank) => score.set(page, (score.get(page) ?? 0) + 1 / (k + rank)));
  }
  return [...score.entries()].sort((a, b) => b[1] - a[1]).map(([page]) => page);
}
