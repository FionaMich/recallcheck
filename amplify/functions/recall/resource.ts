import { defineFunction } from '@aws-amplify/backend'

/** Nightly: re-runs the last 30 days of notices so medicines saved since then are checked too. */
export const recall = defineFunction({
  // Signer and Writer write through AppSync; one stack for every agent avoids a data <-> function cycle.
  resourceGroupName: 'data',
  name: 'recall',
  entry: './handler.ts',
  timeoutSeconds: 120,
  memoryMB: 256,
  runtime: 22,
  schedule: '0 3 * * ? *',
  environment: { LOOKBACK_DAYS: '30' },
})
