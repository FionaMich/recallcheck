import { defineFunction } from '@aws-amplify/backend'

/** Embeds each archived notice once, for the search behind "Ask the recalls". */
export const indexer = defineFunction({
  // Signer and Writer write through AppSync; one stack for every agent avoids a data <-> function cycle.
  resourceGroupName: 'data',
  name: 'indexer',
  entry: './handler.ts',
  // Long enough to backfill the whole archive in one manual run.
  timeoutSeconds: 300,
  memoryMB: 512,
  runtime: 22,
  logging: { retention: '1 month' },
})
