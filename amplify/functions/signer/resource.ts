import { defineFunction } from '@aws-amplify/backend'

export const signer = defineFunction({
  name: 'signer',
  entry: './handler.ts',
  timeoutSeconds: 30,
  memoryMB: 512,
  runtime: 22,
})
