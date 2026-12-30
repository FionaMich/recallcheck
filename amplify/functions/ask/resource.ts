import { defineFunction } from '@aws-amplify/backend'

/** "Ask the recalls": the resolver behind the askRecalls query. Hybrid search, then a cited, code-checked answer. */
export const ask = defineFunction({
  resourceGroupName: 'data',
  name: 'ask',
  entry: './handler.ts',
  // AppSync gives a resolver 30 seconds.
  timeoutSeconds: 28,
  memoryMB: 1024,
  runtime: 22,
  logging: { retention: '1 month' },
  environment: { DAILY_LIMIT: '500', CALLER_DAILY_LIMIT: '30', SIMILARITY_FLOOR: '0.17' },
})
