import type { Passage } from './passage'

/** A passage as indexed: `vector` is null when it has not been embedded. */
export interface IndexedPassage extends Passage {
  vector: number[] | null
}

export interface Hit {
  passage: Passage
  /** 1-based position in each ranking; null when that search did not find it. */
  keywordRank: number | null
  vectorRank: number | null
  similarity: number | null
  /** Reciprocal rank fusion score. */
  score: number
}

export const RRF_K = 60
const CANDIDATES = 20
const K1 = 1.2
const B = 0.75

/** Words that say nothing about which notice is meant. Without them an off-topic question matches nothing. */
const STOPWORDS = new Set(
  (
    'a an the and or of to in on is are was were be been being my your our their i me we you it its this that these those any some there here ' +
    'what which who when where why how do does did has have had can could should would will may might about for with from by at as not no ' +
    'recall recalls recalled recalling medicine medicines medication drug drugs pack packs tell show list find please lot lots mean means product'
  ).split(' '),
)

/** Codes and lots stay whole ("51991-817-01"); a plural loses its "s". */
export function tokenise(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+(?:[-.][a-z0-9]+)*/g) ?? [])
    .filter((t) => !STOPWORDS.has(t))
    .map((t) => (/^[a-z]{4,}$/.test(t) && t.endsWith('s') && !t.endsWith('ss') ? t.slice(0, -1) : t))
}

/** BM25. Returns passage positions, best first; passages sharing no word with the query are left out. */
export function keywordRanking(passages: Passage[], query: string): number[] {
  const terms = [...new Set(tokenise(query))]
  const docs = passages.map((p) => tokenise(p.text))
  const average = docs.reduce((n, d) => n + d.length, 0) / (docs.length || 1)
  const frequency = new Map(terms.map((t) => [t, docs.filter((d) => d.includes(t)).length]))
  return docs
    .map((doc, i) => {
      let score = 0
      for (const t of terms) {
        const tf = doc.filter((w) => w === t).length
        if (!tf) continue
        const df = frequency.get(t)!
        const idf = Math.log(1 + (docs.length - df + 0.5) / (df + 0.5))
        score += (idf * tf * (K1 + 1)) / (tf + K1 * (1 - B + (B * doc.length) / average))
      }
      return { i, score }
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((x) => x.i)
}

export function cosine(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0
  let dot = 0
  let aa = 0
  let bb = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!
    aa += a[i]! * a[i]!
    bb += b[i]! * b[i]!
  }
  return aa && bb ? dot / Math.sqrt(aa * bb) : 0
}

export interface SearchOptions {
  limit?: number
  /** A passage found by meaning alone must be at least this close. Calibrate with `npm run eval:rag:live`. */
  similarityFloor?: number
  mode?: 'hybrid' | 'keyword' | 'vector'
}

/**
 * Hybrid search: rank by keywords and by meaning separately, then add 1 / (60 + rank) from each
 * ranking. A null query vector (embedder down, or over the daily allowance) leaves keywords only.
 */
export function search(passages: IndexedPassage[], query: string, queryVector: number[] | null, options: SearchOptions = {}): Hit[] {
  const { limit = 4, similarityFloor = 0.17, mode = 'hybrid' } = options
  const keywords = mode === 'vector' ? [] : keywordRanking(passages, query).slice(0, CANDIDATES)
  const similarities = passages.map((p) => (queryVector && p.vector ? cosine(queryVector, p.vector) : null))
  const meanings =
    mode === 'keyword'
      ? []
      : similarities
          .map((s, i) => ({ s, i }))
          .filter((x): x is { s: number; i: number } => x.s !== null)
          .sort((a, b) => b.s - a.s || a.i - b.i)
          .slice(0, CANDIDATES)
          .map((x) => x.i)

  return [...new Set([...keywords, ...meanings])]
    .map((i) => {
      const k = keywords.indexOf(i)
      const v = meanings.indexOf(i)
      const { vector: _vector, ...passage } = passages[i]!
      return {
        passage,
        keywordRank: k < 0 ? null : k + 1,
        vectorRank: v < 0 ? null : v + 1,
        similarity: similarities[i] ?? null,
        score: (k < 0 ? 0 : 1 / (RRF_K + k + 1)) + (v < 0 ? 0 : 1 / (RRF_K + v + 1)),
      }
    })
    .filter((h) => h.keywordRank !== null || (h.similarity ?? 0) >= similarityFloor)
    .sort((a, b) => b.score - a.score || (b.similarity ?? 0) - (a.similarity ?? 0))
    .slice(0, limit)
}
