import { ApplyGuardrailCommand, BedrockRuntimeClient, InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime'
import { chatModel } from '../bedrock'
import { span } from '../trace'
import type { Models } from './ask'
import type { Release } from './releases'

/** In-Region in eu-north-1, so it needs no cross-Region profile. */
export const EMBED_MODEL = 'amazon.titan-embed-text-v2:0'
export const EMBED_DIMENSIONS = 1024

let client: BedrockRuntimeClient | undefined
const bedrock = () => (client ??= new BedrockRuntimeClient({ region: process.env.BEDROCK_REGION ?? process.env.AWS_REGION, maxAttempts: 6 }))

export async function embed(text: string): Promise<{ vector: number[]; tokens: number }> {
  const out = await bedrock().send(
    new InvokeModelCommand({
      modelId: EMBED_MODEL,
      contentType: 'application/json',
      accept: 'application/json',
      body: JSON.stringify({ inputText: text, dimensions: EMBED_DIMENSIONS, normalize: true }),
    }),
  )
  const body = JSON.parse(new TextDecoder().decode(out.body)) as { embedding: number[]; inputTextTokenCount: number }
  return { vector: body.embedding, tokens: body.inputTextTokenCount }
}

/** The same Guardrail as every agent, applied to the question before it is embedded or answered. */
async function screen(question: string): Promise<string | null> {
  const out = await bedrock().send(
    new ApplyGuardrailCommand({
      guardrailIdentifier: process.env.GUARDRAIL_ID,
      guardrailVersion: process.env.GUARDRAIL_VERSION,
      source: 'INPUT',
      content: [{ text: { text: question } }],
    }),
  )
  if (out.action !== 'GUARDRAIL_INTERVENED') return question
  if (JSON.stringify(out.assessments ?? []).includes('"BLOCKED"')) return null
  return out.outputs?.[0]?.text ?? null
}

export const bedrockModels = (release: Release): Models => ({
  screen: (question) => span('Guardrail', () => screen(question), (r) => ({ blocked: r === null })),
  embed: (text) => span('Embed question', () => embed(text), (r) => ({ tokens: r.tokens })),
  answer: async (prompt) => {
    const msg = await chatModel(release.model).invoke(prompt, { runName: 'answerer', tags: ['recallcheck', 'ask'] })
    return {
      text: typeof msg.content === 'string' ? msg.content : msg.content.map((c) => ('text' in c ? c.text : '')).join(''),
      inputTokens: msg.usage_metadata?.input_tokens ?? 0,
      outputTokens: msg.usage_metadata?.output_tokens ?? 0,
    }
  },
  embedModel: EMBED_MODEL,
  answerModel: release.model.modelId,
})
