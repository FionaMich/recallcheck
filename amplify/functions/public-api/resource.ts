import { defineFunction } from '@aws-amplify/backend'

/** Public, read-only, no login: the signing key, receipts and archived notices. No personal data. */
export const publicApi = defineFunction({
  // Signer and Writer write through AppSync; one stack for every agent avoids a data <-> function cycle.
  resourceGroupName: 'data',
  name: 'public-api',
  entry: './handler.ts',
  timeoutSeconds: 10,
  memoryMB: 256,
  runtime: 22,
})
