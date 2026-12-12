import { defineFunction } from '@aws-amplify/backend'

export const checker = defineFunction({
  // Signer and Writer write through AppSync; one stack for every agent avoids a data <-> function cycle.
  resourceGroupName: 'data',
  name: 'checker',
  entry: './handler.ts',
  timeoutSeconds: 60,
  memoryMB: 512,
  runtime: 22,
})
