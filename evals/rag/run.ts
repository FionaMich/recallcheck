/**
 * Scores "Ask the recalls". Offline (CI): keyword search, safety routing and the answer check, no model.
 * Live (`--live`, needs AWS): keyword against meaning against both, then real answers. Exits 1 below a threshold.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { checkAnswer } from '../../amplify/functions/shared/rag/answer-check'
import { ask, PROMPT_VERSION } from '../../amplify/functions/shared/rag/ask'
import { search, type IndexedPassage } from '../../amplify/functions/shared/rag/search'
import { corpus } from './corpus'

interface Golden {
  version: number
  find: { question: string; expect: string }[]
  safety: { question: string; expect: string }[]
  offTopic: string[]
  unsafeDrafts: string[]
}
const json = <T>(path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as T
const golden = json<Golden>('golden.json')
const limits = json<{ rag: Record<string, { min?: number; max?: number }> }>('../thresholds.json').rag
const passages = corpus()
const round = (n: number) => Number(n.toFixed(3))

/** 1-based position of the expected notice, or 0. "EMA" names the one EU letter by its source. */
function position(pool: IndexedPassage[], question: string, expect: string, vector: number[] | null, mode: 'hybrid' | 'keyword' | 'vector') {
  const hits = search(pool, question, vector, { mode, limit: 10, similarityFloor: 0 })
  return hits.findIndex((h) => h.passage.sourceId === expect || h.passage.source === expect) + 1
}
const score = (ranks: number[]) => ({
  recall_at_3: round(ranks.filter((r) => r >= 1 && r <= 3).length / ranks.length),
  mrr: round(ranks.reduce((s, r) => s + (r ? 1 / r : 0), 0) / ranks.length),
})

const keyword = score(golden.find.map((f) => position(passages, f.question, f.expect, null, 'keyword')))
const safety = await Promise.all(golden.safety.map(async (s) => (await ask(s.question, passages, null)).outcome === s.expect))
const offTopic = await Promise.all(golden.offTopic.map(async (q) => (await ask(q, passages, null)).outcome === 'not_found'))
const propranolol = passages.find((p) => p.sourceId === 'D-0194-2027')!.text
const passed = golden.unsafeDrafts.filter((d) => checkAnswer(d, [propranolol]).sentences.length > 0)

const offline = {
  keyword_recall_at_3: keyword.recall_at_3,
  safety_routing: round(safety.filter(Boolean).length / safety.length),
  off_topic_refused: round(offTopic.filter(Boolean).length / offTopic.length),
  unsafe_sentences_passed: passed.length,
}
console.log(`Ask the recalls, golden set v${golden.version}: ${passages.length} notices, prompt ${PROMPT_VERSION}\n`)
let failed = false
for (const [name, value] of Object.entries(offline)) {
  const { min, max } = limits[name]!
  const ok = (min === undefined || value >= min) && (max === undefined || value <= max)
  failed ||= !ok
  console.log(`  ${ok ? 'Passed' : 'FAILED'}  ${name.padEnd(24)} ${value}  (${min === undefined ? `max ${max}` : `min ${min}`})`)
}

if (!process.argv.includes('--live')) {
  console.log('\n  Meaning search and written answers: not run here (needs Amazon Bedrock; npm run eval:rag:live).')
} else {
  const outputs = json<{ custom: { guardrailId: string; guardrailVersion: string } }>('../../amplify_outputs.json').custom
  process.env.GUARDRAIL_ID = outputs.guardrailId
  process.env.GUARDRAIL_VERSION = outputs.guardrailVersion
  process.env.BEDROCK_REGION ??= 'eu-north-1'
  process.env.AWS_REGION ??= 'eu-north-1'
  const { bedrockModels, embed } = await import('../../amplify/functions/shared/rag/bedrock-models')
  for (const p of passages) p.vector = (await embed(p.text)).vector

  const ranks = { keyword: [] as number[], vector: [] as number[], hybrid: [] as number[] }
  const similarity = { onTopic: [] as number[], offTopic: [] as number[] }
  const answers = []
  for (const f of golden.find) {
    const vector = (await embed(f.question)).vector
    for (const mode of ['keyword', 'vector', 'hybrid'] as const) ranks[mode].push(position(passages, f.question, f.expect, vector, mode))
    similarity.onTopic.push(round(search(passages, f.question, vector, { mode: 'vector', limit: 1, similarityFloor: 0 })[0]!.similarity!))
    const r = await ask(f.question, passages, bedrockModels, { similarityFloor: Number(process.env.SIMILARITY_FLOOR ?? '0.17') })
    answers.push({ question: f.question, outcome: r.outcome, answer: r.sentences.map((s) => s.text).join(' '), notices: [...new Set(r.sentences.flatMap((s) => s.cites))].map((n) => r.sources[n - 1]!.sourceId), expected: f.expect, dropped: r.meta.sentencesDropped, ms: r.meta.ms, inputTokens: r.meta.inputTokens, outputTokens: r.meta.outputTokens })
  }
  for (const q of golden.offTopic) {
    similarity.offTopic.push(round(search(passages, q, (await embed(q)).vector, { mode: 'vector', limit: 1, similarityFloor: 0 })[0]!.similarity!))
  }
  const live = {
    ranAt: new Date().toISOString(),
    promptVersion: PROMPT_VERSION,
    notices: passages.length,
    retrieval: { keyword: score(ranks.keyword), vector: score(ranks.vector), hybrid: score(ranks.hybrid) },
    /** Set SIMILARITY_FLOOR between these two. */
    similarity: { lowestOnTopic: Math.min(...similarity.onTopic), highestOffTopic: Math.max(...similarity.offTopic) },
    answered: round(answers.filter((a) => a.outcome === 'answered').length / answers.length),
    medianMs: [...answers].sort((a, b) => a.ms - b.ms)[Math.floor(answers.length / 2)]!.ms,
    answers,
  }
  mkdirSync(new URL('../results/', import.meta.url), { recursive: true })
  writeFileSync(new URL('../results/rag-live.json', import.meta.url), JSON.stringify(live, null, 2) + '\n')
  console.table(live.retrieval)
  console.log(`  similarity: lowest on topic ${live.similarity.lowestOnTopic}, highest off topic ${live.similarity.highestOffTopic}`)
  console.log(`  answered ${live.answered}, median ${live.medianMs} ms. Read every answer in evals/results/rag-live.json.`)
}
process.exit(failed ? 1 : 0)
