import { defineConfig } from 'vitest/config'

// Backend unit tests: the domain core and the agent handlers, in Node, with no AWS calls.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['amplify/**/*.test.ts', 'evals/**/*.test.ts'],
    exclude: ['**/node_modules/**'],
  },
})
