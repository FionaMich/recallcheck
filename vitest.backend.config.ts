import { defineConfig } from 'vitest/config'

// Backend unit tests: the domain core and the agent handlers, in Node, with no AWS calls. The web app's
// pure lib tests run here too, so their edge cases (pharmacy counter, pack check) reach the report.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['amplify/**/*.test.ts', 'evals/**/*.test.ts', 'src/lib/**/*.spec.ts', 'hosting/*.test.mjs'],
    exclude: ['**/node_modules/**'],
  },
})
