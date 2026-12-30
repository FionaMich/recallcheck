// Runs the backend tests and prints every edge-case ID with its result: node scripts/edge-case-report.mjs
// Writes the same table to $GITHUB_STEP_SUMMARY in CI. Exits 1 if any edge case fails or none is found.
import { execFileSync } from 'node:child_process'
import { appendFileSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const out = join(mkdtempSync(join(tmpdir(), 'edge-')), 'results.json')
try {
  execFileSync('npx', ['vitest', 'run', '--config', 'vitest.backend.config.ts', '--reporter=json', `--outputFile=${out}`], { stdio: 'ignore' })
} catch {
  // a failing test makes vitest exit non-zero; the table below reports it
}
const results = JSON.parse(readFileSync(out, 'utf8'))
const rows = results.testResults
  .flatMap((file) => file.assertionResults)
  .map((t) => ({ id: t.title.match(/^(EC-[A-Z]+-\d{3})\b/)?.[1], title: t.title, status: t.status }))
  .filter((t) => t.id)
  .sort((a, b) => a.id.localeCompare(b.id))

const table = ['| ID | Result | Test |', '| --- | --- | --- |', ...rows.map((r) => `| ${r.id} | ${r.status === 'passed' ? 'pass' : 'FAIL'} | ${r.title.slice(r.id.length + 1)} |`)].join('\n')
console.log(table)
const failed = rows.filter((r) => r.status !== 'passed')
console.log(`\n${rows.length} edge cases, ${failed.length} failing`)
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Edge cases\n\n${table}\n`)
process.exit(rows.length === 0 || failed.length > 0 ? 1 : 0)
