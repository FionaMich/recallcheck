import { defineFunction } from '@aws-amplify/backend'

/** Public, read-only, no login: the signing key, receipts and archived notices. No personal data. */
export const publicApi = defineFunction({
  // One stack for every agent: the bus points at the functions and the functions point at the bus.
  resourceGroupName: 'data',
  name: 'public-api',
  entry: './handler.ts',
  timeoutSeconds: 10,
  memoryMB: 256,
  runtime: 22,
})
