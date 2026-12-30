import { ask } from '../shared/rag/ask'
import { bedrockModels } from '../shared/rag/bedrock-models'
import { loadIndex } from '../shared/rag/index-store'
import { activeRelease } from '../shared/rag/rollback'
import { span } from '../shared/trace'
import { withinAllowance } from './limit'
import { callerAddress, feedbackLine, metricsLine, parseAsk, parseRating } from './request'

interface ResolverEvent {
  arguments: { question?: string; market?: string | null; id?: string; helpful?: boolean }
  request?: { headers?: Record<string, string | undefined> }
}

/** Resolves both `askRecalls` and `rateAnswer` (amplify/data/resource.ts). */
export const handler = async (event: ResolverEvent): Promise<string | boolean> => {
  const address = callerAddress(event.request?.headers)

  if (typeof event.arguments.helpful === 'boolean') {
    const rating = parseRating(event.arguments)
    if (await withinAllowance(address, new Date(), undefined, 'feedback')) console.log(feedbackLine(rating))
    return true
  }

  const { question, market } = parseAsk(event.arguments)
  const [allowed, release, passages] = await Promise.all([
    span('Daily allowance', () => withinAllowance(address), (r) => ({ allowed: r })),
    activeRelease(),
    span('Load index', () => loadIndex(), (r) => ({ notices: r.length })),
  ])
  const answer = () =>
    ask(question, passages, allowed ? bedrockModels(release) : null, {
      market,
      release,
      similarityFloor: Number(process.env.SIMILARITY_FLOOR ?? '0.17'),
    })
  const result = await span('Answer', answer, ({ outcome, meta }) => ({ outcome, promptVersion: meta.promptVersion, sentencesDropped: meta.sentencesDropped }))
  console.log(metricsLine(result))
  return JSON.stringify(result)
}
