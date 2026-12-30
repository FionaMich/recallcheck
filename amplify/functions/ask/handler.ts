import { ask } from '../shared/rag/ask'
import { bedrockModels } from '../shared/rag/bedrock-models'
import { loadIndex } from '../shared/rag/index-store'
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
  const allowed = await withinAllowance(address)
  const result = await ask(question, await loadIndex(), allowed ? bedrockModels : null, {
    market,
    similarityFloor: Number(process.env.SIMILARITY_FLOOR ?? '0.17'),
  })
  console.log(metricsLine(result))
  return JSON.stringify(result)
}
