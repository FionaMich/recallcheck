import { ChatBedrockConverse } from '@langchain/aws'
import { ModelTrace } from './trace'

/**
 * The only way agents reach a model. Every call goes through the Bedrock Guardrail and has a
 * token cap; a missing Guardrail is a configuration error, never a reason to call without one.
 * Models receive public notice text and product codes only (see each agent's call card).
 */
export interface ModelSpec {
  /** A Bedrock inference profile ID, such as eu.amazon.nova-lite-v1:0. */
  modelId: string
  maxTokens: number
  temperature?: number
}

export function chatModel(spec: ModelSpec): ChatBedrockConverse {
  const guardrailIdentifier = process.env.GUARDRAIL_ID
  const guardrailVersion = process.env.GUARDRAIL_VERSION
  if (!guardrailIdentifier || !guardrailVersion) throw new Error('GUARDRAIL_ID and GUARDRAIL_VERSION must be set')
  return new ChatBedrockConverse({
    model: spec.modelId,
    region: process.env.BEDROCK_REGION ?? process.env.AWS_REGION,
    maxTokens: spec.maxTokens,
    temperature: spec.temperature ?? 0,
    guardrailConfig: { guardrailIdentifier, guardrailVersion, trace: 'disabled' },
    callbacks: [new ModelTrace(spec.modelId)],
  })
}

/**
 * Model per agent (ADR 0003), through EU cross-Region profiles: the AWS Organization this account
 * belongs to allows eu-north-1 only (ADR 0004). Changed here and nowhere else, and only after `make eval`. */
export const MODELS = {
  watcher: { modelId: 'eu.amazon.nova-micro-v1:0', maxTokens: 400 },
  matcher: { modelId: 'eu.amazon.nova-pro-v1:0', maxTokens: 300 },
  checker: { modelId: 'eu.anthropic.claude-opus-4-6-v1', maxTokens: 300 },
  writer: { modelId: 'eu.amazon.nova-lite-v1:0', maxTokens: 450, temperature: 0.2 },
  answerer: { modelId: 'eu.amazon.nova-lite-v1:0', maxTokens: 350, temperature: 0.1 },
} satisfies Record<string, ModelSpec>
