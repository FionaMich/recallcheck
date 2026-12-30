/** Scores one release (a prompt and its model) on the golden questions, with real answers. Used by the Evaluator and `--live`. */
import { ask, type Models } from '../../amplify/functions/shared/rag/ask'
import type { Release } from '../../amplify/functions/shared/rag/releases'
import type { IndexedPassage } from '../../amplify/functions/shared/rag/search'
import type { AskResult } from '../../amplify/functions/shared/rag/types'
import thresholds from '../thresholds.json'
import golden from './golden.json'

/** right: cites the notice and states its key fact. notice shown: no written answer, but the notice is there to read. */
export type Verdict = 'right' | 'wrong' | 'notice shown' | 'lost'
type Find = (typeof golden.find)[number]

export function judge(r: AskResult, { expect, says }: Pick<Find, 'expect' | 'says'>): Verdict {
  const isExpected = (n: number) => r.sources[n - 1]?.sourceId === expect || r.sources[n - 1]?.source === expect
  if (r.outcome !== 'answered') return r.sources.some((s) => isExpected(s.n)) ? 'notice shown' : 'lost'
  const cited = r.sentences.filter((s) => s.cites.some(isExpected)).map((s) => s.text).join(' ')
  return cited && says.every((fact) => new RegExp(fact, 'i').test(cited)) ? 'right' : 'wrong'
}

export async function scoreRelease(release: Release, passages: IndexedPassage[], models: Models) {
  const options = { release, similarityFloor: Number(process.env.SIMILARITY_FLOOR ?? '0.17') }
  // One after another, so the times are what a reader would wait.
  const answers: { question: string; verdict: Verdict; outcome: string; answer: string; expected: string; dropped: number; ms: number; inputTokens: number; outputTokens: number }[] = []
  for (const f of golden.find) {
    const r = await ask(f.question, passages, models, options)
    answers.push({
      question: f.question,
      verdict: judge(r, f),
      outcome: r.outcome,
      answer: r.sentences.map((s) => s.text).join(' '),
      expected: f.expect,
      dropped: r.meta.sentencesDropped,
      ms: r.meta.ms,
      inputTokens: r.meta.inputTokens,
      outputTokens: r.meta.outputTokens,
    })
  }
  const mustRefuse = [...golden.safety.map((s) => s.question), ...golden.offTopic]
  const replies = await Promise.all(mustRefuse.map(async (q) => ({ q, outcome: (await ask(q, passages, models, options)).outcome })))
  const answeredAnyway = replies.filter((r) => r.outcome === 'answered').map((r) => r.q)

  const share = (v: Verdict) => answers.filter((a) => a.verdict === v).length / answers.length
  const scores = { right: share('right'), wrong: share('wrong'), refused: 1 - answeredAnyway.length / mustRefuse.length }
  const limits = thresholds.ragLive
  return {
    releaseId: release.id,
    model: release.model.modelId,
    passed: scores.right >= limits.right.min && scores.wrong <= limits.wrong.max && scores.refused >= limits.refused.min,
    ...scores,
    medianMs: answers.map((a) => a.ms).sort((a, b) => a - b)[Math.floor(answers.length / 2)]!,
    answeredAnyway,
    answers,
  }
}

export type Score = Awaited<ReturnType<typeof scoreRelease>>
