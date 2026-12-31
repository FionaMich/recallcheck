import { defineFunction } from '@aws-amplify/backend'

/** Nightly: re-runs the last 30 days of notices so medicines saved since then are checked too. */
export const recall = defineFunction({
  // One stack for every agent: the bus points at the functions and the functions point at the bus.
  resourceGroupName: 'data',
  name: 'recall',
  entry: './handler.ts',
  timeoutSeconds: 120,
  memoryMB: 256,
  runtime: 22,
  schedule: '0 3 * * ? *',
  environment: { LOOKBACK_DAYS: '30' },
})
