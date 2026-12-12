import { defineFunction } from '@aws-amplify/backend'

export const matcher = defineFunction({
  name: 'matcher',
  entry: './handler.ts',
  timeoutSeconds: 60,
  memoryMB: 512,
  runtime: 22,
})
