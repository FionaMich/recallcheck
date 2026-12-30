import { defineFunction } from '@aws-amplify/backend'

export const notifier = defineFunction({
  // Reads alerts through AppSync, like the Signer and Writer: same stack, no data <-> function cycle.
  resourceGroupName: 'data',
  name: 'notifier',
  entry: './handler.ts',
  timeoutSeconds: 30,
  memoryMB: 256,
  runtime: 22,
})
