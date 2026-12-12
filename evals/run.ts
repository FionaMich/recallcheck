/**
 * Scores the Matcher against the golden set: npx tsx evals/run.ts
 * Truth labels were written from each notice's text before any model ran. Exits 1 below a threshold.
 * The Matcher is code, so one run is enough; the Checker column needs Bedrock and joins after deploy.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { parseOpenFda, type OpenFdaEnforcement } from '../amplify/functions/shared/feeds/openfda'
import { matchMedicine, type MatchVerdict, type SavedMedicine } from '../amplify/functions/shared/match'

type Label = 'alert' | 'check' | 'none'
interface Item { id: string; notice: string; medicine: Omit<SavedMedicine, 'medicineId' | 'householdId'>; expected: Label; why: string }

const here = new URL('.', import.meta.url)
const golden = JSON.parse(readFileSync(new URL('golden-v1.json', here), 'utf8')) as { version: number; items: Item[] }
const thresholds = JSON.parse(readFileSync(new URL('thresholds.json', here), 'utf8'))
const notice = (id: string) =>
  parseOpenFda(JSON.parse(readFileSync(new URL(`../amplify/functions/shared/__fixtures__/openfda-${id}.json`, here), 'utf8')) as OpenFdaEnforcement)

const asLabel: Record<MatchVerdict, Label> = { match: 'alert', check_lot: 'check', name_candidate: 'check' }

const rows = golden.items.map((item) => {
  const h = matchMedicine(notice(item.notice), { medicineId: item.id, householdId: 'hh-golden', ...item.medicine })
  return { ...item, got: h ? asLabel[h.verdict] : ('none' as Label), rule: h?.rule ?? '-' }
})

const affected = rows.filter((r) => r.expected !== 'none')
const unaffected = rows.filter((r) => r.expected === 'none')
const missed = affected.filter((r) => r.got === 'none')
const falseAlarms = unaffected.filter((r) => r.got !== 'none')
const result = {
  design: 'matcher-alone',
  golden: `v${golden.version}`,
  ranAt: new Date().toISOString(),
  items: rows.length,
  missed_alerts: missed.length,
  false_alarm_rate: Number((falseAlarms.length / unaffected.length).toFixed(3)),
  label_accuracy: Number((rows.filter((r) => r.got === r.expected).length / rows.length).toFixed(3)),
  rows: rows.map(({ id, notice: n, expected, got, rule }) => ({ id, notice: n, expected, got, rule })),
}

console.log(`Golden set v${golden.version}: ${rows.length} recall and medicine pairs, Matcher alone (no model)\n`)
console.log('  id   notice        expected  got     rule')
for (const r of rows) console.log(`  ${r.id}  ${r.notice}  ${r.expected.padEnd(8)}  ${r.got.padEnd(6)}  ${r.rule}${r.got === r.expected ? '' : '   <- ' + r.why}`)

const checks = [
  ['missed_alerts', result.missed_alerts, result.missed_alerts <= thresholds.missed_alerts.max, `max ${thresholds.missed_alerts.max}`],
  ['false_alarm_rate', result.false_alarm_rate, result.false_alarm_rate <= thresholds.false_alarm_rate.max, `max ${thresholds.false_alarm_rate.max}`],
  ['label_accuracy', result.label_accuracy, result.label_accuracy >= thresholds.label_accuracy.min, `min ${thresholds.label_accuracy.min}`],
] as const
console.log('')
for (const [name, value, ok, limit] of checks) console.log(`  ${ok ? 'Passed' : 'failed: 1'}  ${name.padEnd(17)} ${String(value).padEnd(6)} (${limit})`)

mkdirSync(new URL('results/', here), { recursive: true })
writeFileSync(new URL('results/matcher-alone.json', here), JSON.stringify(result, null, 2) + '\n')
console.log('\n  Matcher with Checker: not run yet (needs Amazon Bedrock after the first deploy).')
process.exit(checks.every(([, , ok]) => ok) ? 0 : 1)
