import { defineFunction } from '@aws-amplify/backend'

export const checker = defineFunction({
  name: 'checker',
  entry: './handler.ts',
  timeoutSeconds: 60,
  memoryMB: 512,
  runtime: 22,
})
