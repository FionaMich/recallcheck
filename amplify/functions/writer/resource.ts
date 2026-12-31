import { defineFunction } from '@aws-amplify/backend'

export const writer = defineFunction({
  // One stack for every agent: the bus points at the functions and the functions point at the bus.
  resourceGroupName: 'data',
  name: 'writer',
  entry: './handler.ts',
  timeoutSeconds: 90,
  memoryMB: 1024,
  runtime: 22,
})
