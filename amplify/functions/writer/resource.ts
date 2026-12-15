import { defineFunction } from '@aws-amplify/backend'

export const writer = defineFunction({
  // Signer and Writer write through AppSync; one stack for every agent avoids a data <-> function cycle.
  resourceGroupName: 'data',
  name: 'writer',
  entry: './handler.ts',
  timeoutSeconds: 90,
  memoryMB: 1024,
  runtime: 22,
})
