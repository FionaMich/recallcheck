import { corpus } from '../../../evals/rag/corpus'
import { scoreRelease } from '../../../evals/rag/live'
import { bedrockModels, embed } from '../shared/rag/bedrock-models'
import { activeRelease, restore, withdraw } from '../shared/rag/rollback'
import { CURRENT } from '../shared/rag/releases'
import { evaluate, evaluationLine } from './evaluate'

/** The schedule sends neither field. `make evaluate`, `make rollback-drill` and `make restore` call it by hand. */
export const handler = async (event: { drill?: boolean; restore?: boolean }) => {
  if (event.restore === true) {
    await restore()
    return { decision: 'restored', inUse: CURRENT.id }
  }
  const drill = event.drill === true
  const passages = corpus()
  for (const p of passages) p.vector = (await embed(p.text)).vector

  const result = await evaluate(await activeRelease(), (r) => scoreRelease(r, passages, bedrockModels(r)), withdraw, drill)
  console.log(evaluationLine(result, drill))
  return {
    decision: result.decision,
    inUse: result.inUse,
    drill,
    scores: result.scores.map(({ releaseId, passed, right, wrong, refused, medianMs }) => ({ releaseId, passed, right, wrong, refused, medianMs })),
  }
}
