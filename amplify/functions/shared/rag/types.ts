/** What the Ask endpoint returns. No runtime code, so the web app can import it. */
import type { Passage } from './passage'
import type { Hit } from './search'

export interface CheckedSentence {
  text: string
  /** 1-based source numbers. */
  cites: number[]
}

export type Outcome = 'answered' | 'not_found' | 'sources_only' | 'advice' | 'emergency' | 'rejected'

export interface Source extends Omit<Hit, 'passage'> {
  n: number
  noticeHash: string
  title: string
  source: Passage['source']
  sourceId: string
  classification: string
  url: string
}

export interface AskResult {
  /** Ties a reader's thumbs up or down to one answer's log line. */
  id: string
  outcome: Outcome
  /** Fixed wording written by code; empty when the sentences carry the answer. */
  message: string
  sentences: CheckedSentence[]
  sources: Source[]
  note: string
  meta: {
    retrieval: 'hybrid' | 'keyword'
    promptVersion: string
    embedModel: string | null
    answerModel: string | null
    embedTokens: number
    inputTokens: number
    outputTokens: number
    sentencesDropped: number
    ms: number
  }
}
