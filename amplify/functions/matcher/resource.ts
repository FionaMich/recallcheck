import { defineFunction } from '@aws-amplify/backend'

export const matcher = defineFunction({
  // One stack for every agent: the bus points at the functions and the functions point at the bus.
  resourceGroupName: 'data',
  name: 'matcher',
  entry: './handler.ts',
  timeoutSeconds: 60,
  memoryMB: 512,
  runtime: 22,
})
