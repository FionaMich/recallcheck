import type { Score } from '../../../evals/rag/live'
import { CURRENT, PREVIOUS, type Release } from '../shared/rag/releases'

export type Decision =
  | 'kept'
  /** The previous release passes, and answers questions from now on. */
  | 'rolled back'
  /** Nothing passes: nothing is changed, and a person decides. */
  | 'nothing passes'

/**
 * Two failures first, because a model's wording varies from run to run, and a third after the previous release passes. `drill` treats the release in
 * use as failing, to rehearse the rollback on the live system.
 */
export async function evaluate(
  active: Release,
  score: (r: Release) => Promise<Score>,
  withdraw: (releaseId: string) => Promise<void>,
  drill = false,
): Promise<{ decision: Decision; inUse: string; scores: Score[] }> {
  const scores = [await score(active)]
  if (scores[0]!.passed && !drill) return { decision: 'kept', inUse: active.id, scores }
  if (!drill) {
    scores.push(await score(active))
    if (scores[1]!.passed) return { decision: 'kept', inUse: active.id, scores }
  }
  if (active.id === CURRENT.id) {
    const previous = await score(PREVIOUS)
    scores.push(previous)
    if (previous.passed) {
      // An outage looks like bad answers. If it ended just before the previous release was scored, the current one now passes too.
      if (!drill) {
        scores.push(await score(CURRENT))
        if (scores.at(-1)!.passed) return { decision: 'kept', inUse: CURRENT.id, scores }
      }
      await withdraw(CURRENT.id)
      return { decision: 'rolled back', inUse: PREVIOUS.id, scores }
    }
  }
  return { decision: 'nothing passes', inUse: active.id, scores }
}

/** One line in Embedded Metric Format: the numbers the alarms watch, and every golden answer, to read later. */
export function evaluationLine({ decision, inUse, scores }: Awaited<ReturnType<typeof evaluate>>, drill: boolean, now = Date.now()): string {
  const first = scores[0]!
  const names = ['AnswersRight', 'AnswersWrong', 'ReleaseRolledBack', 'NoReleasePasses']
  return JSON.stringify({
    _aws: { Timestamp: now, CloudWatchMetrics: [{ Namespace: 'RecallCheck', Dimensions: [[]], Metrics: names.map((Name) => ({ Name })) }] },
    agent: 'evaluator',
    decision,
    drill,
    inUse,
    AnswersRight: first.right,
    AnswersWrong: first.wrong,
    ReleaseRolledBack: decision === 'rolled back' ? 1 : 0,
    NoReleasePasses: decision === 'nothing passes' ? 1 : 0,
    scores,
  })
}
