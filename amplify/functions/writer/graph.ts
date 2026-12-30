import { Annotation, END, START, StateGraph } from '@langchain/langgraph'
import { checkAlertText, PHARMACIST_LINE, type Violation } from '../shared/claimcheck'
import { modelSafeDescription, type RecallNotice } from '../shared/notice'

export const MAX_DRAFTS = 3

/** Anything that turns a prompt into text: the Bedrock model in production, a fake in tests. */
export type Drafter = (prompt: string) => Promise<string>

const State = Annotation.Root({
  notice: Annotation<RecallNotice>(),
  lotKnown: Annotation<boolean>(),
  draft: Annotation<string>({ reducer: (_, b) => b, default: () => '' }),
  violations: Annotation<Violation[]>({ reducer: (_, b) => b, default: () => [] }),
  attempts: Annotation<number>({ reducer: (_, b) => b, default: () => 0 }),
  source: Annotation<'model' | 'template'>({ reducer: (_, b) => b, default: () => 'model' }),
})
type S = typeof State.State

export function writerPrompt(n: RecallNotice, lotKnown: boolean, previous?: { draft: string; violations: Violation[] }): string {
  const lines = [
    'Write a short, calm alert (under 90 words) telling someone that a medicine they saved has been recalled.',
    'Use only facts from the notice below. Do not add dates, numbers, lots or effects that are not in it.',
    'Keep any uncertainty the notice has. Never tell the reader to stop, start or change a medicine.',
    lotKnown
      ? 'Their saved lot number is listed in the notice.'
      : 'They have not saved a lot number: ask them to check the lot number on the pack against the notice.',
    `End with exactly: "Please ${PHARMACIST_LINE} before your next dose."`,
    '',
    `Firm: ${n.firm}`,
    `Product: ${modelSafeDescription(n.description)}`,
    `Reason: ${n.reason}`,
    `Lots: ${n.lots.join(', ') || 'none listed'}`,
    `Classification: ${n.classification}`,
  ]
  if (previous) {
    lines.push('', 'Your previous draft broke these rules; rewrite it to fix every one:')
    for (const v of previous.violations) lines.push(`- ${v.rule}: "${v.detail}"`)
    lines.push('', `Previous draft: ${previous.draft}`)
  }
  return lines.join('\n')
}

/** The fallback when every draft fails: assembled from the notice's own words, so it passes by construction. */
export function templateAlert(n: RecallNotice, lotKnown: boolean): string {
  const lot = n.lots.length
    ? lotKnown
      ? `The lot you saved is one of those listed (${n.lots.join(', ')}).`
      : `Check the lot number on your pack against the notice: ${n.lots.join(', ')}.`
    : 'The notice does not list particular lots.'
  return `${n.firm} has recalled ${n.title}. Reason given: ${n.reason} ${lot} Please ${PHARMACIST_LINE} before your next dose.`
}

export function buildWriterGraph(drafter: Drafter) {
  return new StateGraph(State)
    .addNode('write', async (s: S) => {
      const previous = s.attempts > 0 ? { draft: s.draft, violations: s.violations } : undefined
      const text = (await drafter(writerPrompt(s.notice, s.lotKnown, previous))).trim()
      return { draft: text, attempts: s.attempts + 1 }
    })
    .addNode('verify', (s: S) => ({ violations: checkAlertText(s.draft, s.notice) }))
    .addNode('fallback', (s: S) => {
      const draft = templateAlert(s.notice, s.lotKnown)
      return { draft, violations: checkAlertText(draft, s.notice), source: 'template' as const }
    })
    .addEdge(START, 'write')
    .addEdge('write', 'verify')
    .addConditionalEdges('verify', (s: S) => (s.violations.length === 0 ? END : s.attempts < MAX_DRAFTS ? 'write' : 'fallback'))
    .addEdge('fallback', END)
    .compile()
}

export interface WrittenAlert {
  text: string
  source: 'model' | 'template'
  attempts: number
  violations: Violation[]
}

export async function writeAlert(drafter: Drafter, notice: RecallNotice, lotKnown: boolean): Promise<WrittenAlert> {
  const out = await buildWriterGraph(drafter).invoke({ notice, lotKnown }, { runName: 'writer', tags: ['recallcheck', 'writer'] })
  return { text: out.draft, source: out.source, attempts: out.attempts, violations: out.violations }
}
