import { readAsset, withDeadline } from './deadline';
import { agents, site } from '../../src/docs.config';
import { passages, type Page } from '../../src/scripts/search-rank';
import type { Env } from './corpus';
import { fusePages } from './fusion';

/**
 * Retrieval, behind one interface with two implementations.
 *
 * The split exists because the two have very different operational costs and
 * the right answer depends on the deployment, not on the code:
 *
 *   lexical    scores the build's own search index inside the Worker. No
 *              account setup, no provisioning, no external call, and it ships
 *              working. Good enough for a few hundred pages, which is most
 *              documentation sites.
 *   ai-search  Cloudflare AI Search: hybrid vector + keyword over the corpus
 *              pushed at build time. Better on paraphrased questions, needs an
 *              instance and a binding.
 *
 * `ai-search` degrades to `lexical` when the binding is missing rather than
 * failing: a half-finished setup should return slightly worse answers, not 500.
 */

/**
 * One retrieved passage, before it is located and grouped.
 *
 * The two backends know different things about a hit, and the tools layer
 * normalises them: AI Search hands back verbatim `text` whose position must be
 * recovered, while the lexical path knows the `anchor` of the section it
 * matched and lets the manifest supply both the position and the text.
 */
export interface Passage {
  pageId: string;
  text?: string;
  anchor?: string;
  /** A lexical passage whose page answers every word of the query. */
  complete?: boolean;
}

/** Which pages a section filter keeps, by page id. */
type Keep = (pageId: string) => boolean;

/** Shape of dist/search-index.json — see src/lib/navigation.ts. */
interface SearchIndex {
  pages: Page[];
}

/* The value once read, never the read in flight: see corpus.ts. */
let indexCache: SearchIndex | null = null;

async function loadSearchIndex(env: Env, origin: string): Promise<SearchIndex | null> {
  if (indexCache) return indexCache;
  try {
    return (indexCache = await readAsset(env, origin, '/search-index.json', async response => {
      if (!response.ok) throw new Error(`search-index.json: ${response.status}`);
      return (await response.json()) as SearchIndex;
    }));
  } catch (error) {
    /*
     * Swallowed so a broken index degrades to "no results" rather than a 500 —
     * but never silently, and never kept. This is the only retrieval path the
     * open-source template ever uses, so an unreadable search-index.json here
     * would turn every query on every deployment into a polite "nothing
     * matched", which is indistinguishable from an empty corpus and would sit
     * unnoticed.
     */
    console.log(
      JSON.stringify({
        event: 'lexical-index-unavailable',
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    return null;
  }
}

/**
 * The page id is the href without its leading slash, minus `site.basePath`,
 * which the href carries and the id never does.
 *
 * Dropping the prefix here is not cosmetic. The id is the join key to the build
 * manifest, so under a subpath deployment every lookup missed and search
 * returned nothing at all, with no error to explain it: the index loaded, the
 * scoring ran, and every hit was discarded for naming a page that did not
 * exist.
 */
function pageIdOf(href: string): string {
  const path = site.basePath && href.startsWith(site.basePath) ? href.slice(site.basePath.length) : href;
  return path.replace(/^\//, '') || 'index';
}

/**
 * Lexical retrieval: the shared ranking, asked for passages instead of pages.
 *
 * This used to be a second scorer living here, with its own stop words and its
 * own stemming, which is how the agent and the search dialog came to answer the
 * same query differently. `src/scripts/search-rank.ts` is now the only ranking
 * in the repository; this maps its sections onto the ids the manifest uses.
 */
async function lexical(env: Env, origin: string, query: string, limit: number, keep?: Keep): Promise<Passage[]> {
  const index = await loadSearchIndex(env, origin);
  if (!index) return [];

  /* A section filter ranks the whole index, so the section's best passages are not cut by
     better ones elsewhere. */
  return passages(index, query, keep ? Infinity : limit)
    .map(found => ({
      pageId: pageIdOf(found.page.h),
      anchor: found.section.a,
      complete: found.complete,
    }))
    .filter(passage => !keep || keep(passage.pageId))
    .slice(0, limit);
}

/**
 * Cosine similarity below which a vector-only hit is treated as noise.
 *
 * Calibrated on 28 measured queries against this corpus: 12 real questions
 * using the documentation's own vocabulary, 8 real questions deliberately
 * phrased without it, and 8 that the documentation cannot answer at all.
 *
 * The two populations overlap, so no threshold separates them cleanly. The
 * lowest-scoring genuine question ("my app looks wrong on a phone" → styling,
 * 0.541) sits *below* the highest-scoring nonsense one ("quantum blockchain
 * zebra", 0.572). Anything strict enough to cut the second also cuts the first,
 * and worse: at 0.58 three real questions are lost to gain that one block.
 *
 *   0.50   keeps every real question, blocks 6 of 8
 *   0.54   keeps every real question, blocks 7 of 8   ← here
 *   0.58   loses 3 real questions,     blocks 8 of 8
 *
 * 0.54 is the last point before the curve turns: the most filtering available
 * without discarding anything genuine. The one survivor is accepted, because a
 * caller reading three plainly unrelated passages draws the right conclusion,
 * whereas it cannot reason about an answer it never received.
 *
 * Questions phrased in the documentation's own terms almost always also match
 * the keyword pass, which the rule below keeps regardless of vector score — so
 * this threshold really only governs the paraphrased case.
 *
 * Re-run the calibration before moving it; the numbers above are the argument,
 * not the value itself.
 */
const MIN_VECTOR_SIMILARITY = 0.54;

/**
 * BM25 score below which a keyword match is treated as incidental.
 *
 * The keyword pass runs in `or` mode, so a single common word shared with the
 * query is enough to produce a hit. Without a floor, "mortgage interest rate"
 * matches every page containing "rate" — including the API rate-limiting
 * reference — and the keyword clause then rescues them all from the vector
 * threshold above.
 *
 * Measured on this corpus: a genuine technical term scored 11.9–25 ("CNAME DNS
 * error"), an incidental word 7.4–11.2 ("mortgage interest rate"). The two
 * nearly touch, which is why this is a floor and not a decision — it removes
 * the clearly incidental and leaves the rest to the vector threshold.
 *
 * BM25 is unbounded and depends on term rarity and query length, so this
 * number does not transfer to another corpus. Re-measure rather than reuse.
 */
const MIN_KEYWORD_SCORE = 12;

/* The floors for a chunk that both passes returned. Lower than either floor alone, because
   two independent signals agreeing is stronger than one. A nonsense query matched by one pass only
   still fails them. */
const MIN_BOTH_VECTOR = 0.49;
const MIN_BOTH_KEYWORD = 6;

const pagesOf = (passages: Passage[]) => [...new Set(passages.map(passage => passage.pageId))];

/**
 * `outsideOnly` is true when chunks cleared the quality floors but none sits in
 * the section asked for. The query means something, so an empty `passages` is
 * not the "nothing on apple pie" answer: the section was crowded out of the
 * global top results.
 */
async function aiSearch(env: Env, query: string, limit: number, keep?: Keep): Promise<{ passages: Passage[]; outsideOnly: boolean }> {
  const response = await env.AI_SEARCH!.search({
    query,
    ai_search_options: {
      /* Generation is billed apart from the search itself, and we never generate. */
      query_rewrite: { enabled: false },
      /* Off by decision: it is a cross-encoder pass whose only payoff would be
         a publishable relevance number, and no number is published. Leaving it
         off also frees `rrf`, which ranks better than `max`. */
      reranking: { enabled: false },
      retrieval: {
        retrieval_type: 'hybrid',
        fusion_method: 'rrf',
        keyword_match_mode: 'or',
        /* AI Search cannot filter on `tab`, so a section filter asks for the most it may
           and drops the rest below. */
        max_num_results: keep ? agents.maxLimit : limit,
        /*
         * Set explicitly rather than left to the instance default. `rrf`
         * scores are sums of reciprocal ranks — with the standard k=60
         * formula, even a rank-1 hit on both signals tops out around 0.03 —
         * nothing like the 0.3–0.5 range a cosine-similarity threshold would
         * suggest. The dashboard's own smart default (0.4) would silently
         * return zero results for every query under this fusion method.
         * Pinning a low value here means the behaviour does not depend on
         * whatever an instance happens to be configured with.
         */
        match_threshold: 0.001,
      },
    },
  });

  const relevant = (response.chunks ?? response.result?.chunks ?? [])
    /*
     * Drop results that only look like answers.
     *
     * The fusion score cannot do this job: it is normalised against whatever
     * this query happened to return, so a query the corpus has no answer for
     * still produces a 1.0 at the top. Measured on this corpus, a nonsense
     * query ("quantum blockchain zebra") scores 0.53–0.57 on fusion — higher
     * than the third real hit of a genuine question.
     *
     * The cosine similarity behind it does not have that problem: it compares
     * two embeddings and means the same thing from one query to the next.
     * Genuine hits sat at 0.71–0.74, nonsense at 0.44–0.57, so the gap is wide
     * and the threshold sits in it.
     *
     * A chunk the keyword pass matched is kept regardless: an exact identifier
     * is evidence in itself, and those legitimately score zero on vectors —
     * the CNAME answer on this corpus is exactly that case.
     */
    .filter(chunk => {
      const vector = chunk.scoring_details?.vector_score ?? 0;
      const keyword = chunk.scoring_details?.keyword_score ?? 0;
      /* A chunk both passes found is evidence too. On docs.softr.io "429 error" and
         "weekday formula" put the right page first with a vector score of 0.50 and a keyword score
         of 8.6 and 11.9, which the two floors above each refused (Nov 2, 25-question check). */
      const both = chunk.scoring_details?.vector_score !== undefined && chunk.scoring_details?.keyword_score !== undefined;
      return vector >= MIN_VECTOR_SIMILARITY || keyword >= MIN_KEYWORD_SCORE || (both && vector >= MIN_BOTH_VECTOR && keyword >= MIN_BOTH_KEYWORD);
    })
    .map(chunk => ({
      /*
       * The Items API stores the key as the uploaded filename, `.md` and all —
       * confirmed against the live instance, where a page uploaded with
       * `key: page.id` still comes back as `item.key: "faq/domain-setup.md"`.
       * The manifest indexes pages by `page.id` with no extension, so without
       * stripping this every AI Search hit would silently fail to match any
       * page and `consolidate()` would return nothing for every query.
       */
      pageId: (chunk.item?.key ?? '').replace(/\.md$/, ''),
      text: chunk.text ?? '',
    }))
    .filter(passage => passage.pageId && passage.text);
  const passages = relevant.filter(passage => !keep || keep(passage.pageId)).slice(0, limit);
  return { passages, outsideOnly: relevant.length > 0 && passages.length === 0 };
}

/**
 * How long a search waits for AI Search before the lexical ranking answers
 * alone.
 *
 * Measured on this instance (2026-12-28, 24 fresh queries): half answer within
 * 2.1 s and nine in ten within 2.6 s, but the logs hold single searches of 5 s.
 * Past this point the service is having a bad moment, and an agent is better
 * served by the local ranking now than by a slightly better order later.
 */
const AI_SEARCH_DEADLINE_MS = 3000;

/**
 * Ordered passages, best first. The ordering is the whole ranking signal — no
 * score is returned, because neither backend produces one an agent could
 * interpret, and an uninterpretable number invites false confidence.
 */
export async function retrieve(
  env: Env,
  origin: string,
  query: string,
  limit: number,
  keep?: Keep,
): Promise<{ passages: Passage[]; backend: 'lexical' | 'ai-search' }> {
  /* Asked for once: it is half of the fused answer, and the whole of it when AI
     Search is down. */
  const local = lexical(env, origin, query, limit, keep);

  if (agents.retrieval === 'ai-search' && env.AI_SEARCH) {
    try {
      /*
       * An empty result is an answer, not a failure — and the difference
       * matters. Falling back to lexical here would undo the quality filter
       * above: the semantic pass would correctly conclude the corpus has
       * nothing on apple pie, and the lexical pass would then serve six pages
       * about something else. "No results" is the honest reply, and an agent
       * handles it better than a plausible wrong one.
       *
       * Only a thrown error reaches the fallback below, because that means
       * retrieval was unavailable rather than unfruitful.
       *
       * One exception to "empty is an answer": a lexical page that answers
       * EVERY word of the query, typo correction included. Embeddings and
       * keywords cannot read a typo ("airtble" scores 0.43 against a 0.54
       * threshold and matches no keyword), but the lexical pass corrects it to
       * a word of the corpus and finds the page. A near miss does not count:
       * "apple pie recipe" matches some of its words, never all, so it still
       * returns nothing.
       */
      /* Both rankings, fused (see fusePages). The lexical one is a local scoring pass over
         the search index, so it costs no extra request. */
      const [semantic, lexicalPassages] = await Promise.all([
        withDeadline(aiSearch(env, query, limit, keep), AI_SEARCH_DEADLINE_MS),
        local.catch(() => [] as Passage[]),
      ]);
      if (!semantic.passages.length) {
        /* A section filter whose section the global top results crowded out:
           the query is real, so the section's own lexical ranking answers. It
           may hold near misses (a page sharing one word of the query), as it
           does with `retrieval: 'lexical'`: the agent chose the section, and
           the tool's answer says the search was kept to it. */
        if (semantic.outsideOnly) return { passages: lexicalPassages.slice(0, limit), backend: 'ai-search' };
        const exact = lexicalPassages.filter(passage => passage.complete);
        return { passages: exact.slice(0, limit), backend: 'ai-search' };
      }
      const order = fusePages(pagesOf(semantic.passages), pagesOf(lexicalPassages));
      const passages = order.flatMap(pageId => {
        const own = semantic.passages.filter(passage => passage.pageId === pageId);
        return own.length ? own : lexicalPassages.filter(passage => passage.pageId === pageId);
      });
      return { passages: passages.slice(0, limit), backend: 'ai-search' };
    } catch (error) {
      /* Fall through: a retrieval outage should degrade, not take the tool
         down. The lexical path needs no network beyond an asset read. */
      console.log(
        JSON.stringify({
          event: 'ai-search-failed',
          query,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }
  return { passages: await local, backend: 'lexical' };
}
