import { defineFunction } from '@aws-amplify/backend'

export const writer = defineFunction({
  name: 'writer',
  entry: './handler.ts',
  timeoutSeconds: 90,
  memoryMB: 1024,
  runtime: 22,
})
