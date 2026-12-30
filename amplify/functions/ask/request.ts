import { MARKETS, type Market } from '../shared/notice'
import { MAX_QUESTION_CHARS } from '../shared/rag/ask'
import type { AskResult } from '../shared/rag/types'

export interface Feedback {
  feedback: 'up' | 'down'
  id: string
}

/** AppSync checks the types; these are the limits it cannot. */
export function parseAsk({ question, market }: { question?: string | null; market?: string | null }): { question: string; market?: Market } {
  if (!question?.trim()) throw new Error('Ask a question')
  if (question.length > MAX_QUESTION_CHARS) throw new Error(`Keep the question under ${MAX_QUESTION_CHARS} characters`)
  if (market && !MARKETS.includes(market as Market)) throw new Error('Unknown market')
  return { question: question.trim(), market: (market || undefined) as Market | undefined }
}

export function parseRating({ id, helpful }: { id?: string | null; helpful?: boolean | null }): Feedback {
  if (!id || !/^[0-9a-f-]{36}$/.test(id) || typeof helpful !== 'boolean') throw new Error('Unknown feedback')
  return { id, feedback: helpful ? 'up' : 'down' }
}

/**
 * The caller's address, for the per-caller allowance. The edge appends to X-Forwarded-For, so the entry
 * before the last is the one a client cannot choose. Best effort: the daily total is the hard ceiling.
 */
export function callerAddress(headers: Record<string, string | undefined> | undefined): string {
  const hops = (headers?.['x-forwarded-for'] ?? '').split(',').map((h) => h.trim()).filter(Boolean)
  return hops.at(-2) ?? hops[0] ?? 'unknown'
}

/** A thumbs up or down, as a metric. No free text is taken, so there is nothing personal to hold. */
export function feedbackLine({ feedback, id }: Feedback, now = Date.now()): string {
  const name = feedback === 'up' ? 'FeedbackUp' : 'FeedbackDown'
  return JSON.stringify({
    _aws: { Timestamp: now, CloudWatchMetrics: [{ Namespace: 'RecallCheck', Dimensions: [[]], Metrics: [{ Name: name, Unit: 'Count' }] }] },
    agent: 'ask',
    answerId: id,
    [name]: 1,
  })
}

/**
 * One line per question in CloudWatch Embedded Metric Format, so the numbers become metrics with no
 * extra call. The question and the answer are never logged.
 */
export function metricsLine(result: AskResult, now = Date.now()): string {
  const { meta, sources, outcome } = result
  return JSON.stringify({
    _aws: {
      Timestamp: now,
      CloudWatchMetrics: [
        {
          Namespace: 'RecallCheck',
          Dimensions: [[]],
          Metrics: [
            { Name: 'AskLatency', Unit: 'Milliseconds' },
            { Name: 'InputTokens', Unit: 'Count' },
            { Name: 'OutputTokens', Unit: 'Count' },
            { Name: 'SentencesDropped', Unit: 'Count' },
          ],
        },
      ],
    },
    agent: 'ask',
    answerId: result.id,
    outcome,
    retrieval: meta.retrieval,
    promptVersion: meta.promptVersion,
    embedModel: meta.embedModel,
    answerModel: meta.answerModel,
    sources: sources.length,
    foundByKeywords: sources.filter((s) => s.keywordRank !== null).length,
    foundByMeaning: sources.filter((s) => s.vectorRank !== null).length,
    AskLatency: meta.ms,
    InputTokens: meta.inputTokens + meta.embedTokens,
    OutputTokens: meta.outputTokens,
    SentencesDropped: meta.sentencesDropped,
  })
}
