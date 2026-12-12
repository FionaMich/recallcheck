import { defineFunction } from '@aws-amplify/backend'

/** Watcher for the US market: openFDA drug enforcement reports, every hour. */
export const watcherUs = defineFunction({
  // Signer and Writer write through AppSync; one stack for every agent avoids a data <-> function cycle.
  resourceGroupName: 'data',
  name: 'watcher-us',
  entry: './handler.ts',
  timeoutSeconds: 120,
  memoryMB: 512,
  runtime: 22,
  schedule: 'every 1h',
  environment: { MARKET: 'US', LOOKBACK_DAYS: '30' },
})
