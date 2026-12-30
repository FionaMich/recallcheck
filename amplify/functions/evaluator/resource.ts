import { defineFunction } from '@aws-amplify/backend'

/** Nightly: asks the golden questions for real, and goes back to the previous prompt and model if the current one fails. */
export const evaluator = defineFunction({
  resourceGroupName: 'data',
  name: 'evaluator',
  entry: './handler.ts',
  timeoutSeconds: 600,
  memoryMB: 512,
  runtime: 22,
  schedule: '30 3 * * ? *',
  logging: { retention: '1 month' },
  environment: { SIMILARITY_FLOOR: '0.17' },
})
