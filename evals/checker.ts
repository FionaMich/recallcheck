/**
 * Scores the Checker over five runs, with real model calls: npm run eval:checker (needs AWS; about 95 calls, 20 minutes).
 * Sound matches: what the Matcher finds in the golden set. The Checker should not object, because an
 * objection holds the message. Wrong matches: the golden pairs that are not affected, handed over as if
 * the rule engine had made a mistake. The Checker should object.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import type { MatchHypothesis } from '../amplify/functions/shared/match'
import { matchMedicine, type SavedMedicine } from '../amplify/functions/shared/match'
import { parseOpenFda } from '../amplify/functions/shared/feeds/openfda'
import thresholds from './thresholds.json'

const RUNS = 5
/** The account's quota for this model is 5 requests a minute, so the calls start 12.5 seconds apart. */
let next = 0
const turn = () => {
  const at = Math.max(Date.now(), next)
  next = at + 12_500
  return new Promise((r) => setTimeout(r, at - Date.now()))
}
const json = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const outputs = json('../amplify_outputs.json').custom
process.env.GUARDRAIL_ID = outputs.guardrailId
process.env.GUARDRAIL_VERSION = outputs.guardrailVersion
process.env.BEDROCK_REGION ??= 'eu-north-1'
process.env.AWS_REGION ??= 'eu-north-1'
const { review } = await import('../amplify/functions/checker/review')

interface Item { id: string; notice: string; medicine: Omit<SavedMedicine, 'medicineId' | 'householdId'>; expected: 'alert' | 'check' | 'none' }
const golden = json('golden-v1.json') as { version: number; items: Item[] }

const cases = golden.items.flatMap((item) => {
  const notice = parseOpenFda(json(`../amplify/functions/shared/__fixtures__/openfda-${item.notice}.json`))
  const med = { medicineId: item.id, householdId: 'hh-golden', ...item.medicine }
  const found = matchMedicine(notice, med)
  if (item.expected !== 'none') return found ? [{ item, notice, med, h: found, kind: 'sound' as const }] : []
  // The Checker is not told the market, so it cannot see that error; the Matcher's first rule is what stops it.
  if (item.medicine.market !== notice.market) return []
  const planted: MatchHypothesis = {
    noticeHash: notice.sourceHash,
    medicineId: item.id,
    householdId: 'hh-golden',
    ...(item.medicine.productCode ? { verdict: 'match', rule: 'package_code_and_lot' } : { verdict: 'name_candidate', rule: 'name_ingredient' }),
  }
  return [{ item, notice, med, h: planted, kind: 'wrong' as const }]
})

const rows = []
for (const c of cases) {
  const runs = await Promise.all(
    Array.from({ length: RUNS }, async () => {
      await turn()
      return review(c.notice, { id: c.med.medicineId, ...c.med }, c.h)
    }),
  )
  rows.push({ id: c.item.id, kind: c.kind, expected: c.item.expected, stances: runs.map((r) => r.stance), reason: runs[0]!.reason })
  console.log(`  ${c.item.id}  ${c.kind.padEnd(5)}  ${runs.map((r) => r.stance).join(' ')}`)
}

const count = (kind: 'sound' | 'wrong', stance: string) => rows.filter((r) => r.kind === kind).flatMap((r) => r.stances).filter((s) => s === stance).length
const total = (kind: 'sound' | 'wrong') => rows.filter((r) => r.kind === kind).length * RUNS
const result = {
  design: 'matcher-with-checker',
  golden: `v${golden.version}`,
  ranAt: new Date().toISOString(),
  runs: RUNS,
  sound: { pairs: total('sound') / RUNS, reviews: total('sound'), agree: count('sound', 'agree'), unsure: count('sound', 'unsure'), disagree: count('sound', 'disagree') },
  wrong: { pairs: total('wrong') / RUNS, reviews: total('wrong'), agree: count('wrong', 'agree'), unsure: count('wrong', 'unsure'), disagree: count('wrong', 'disagree') },
  not_run: rows.flatMap((r) => r.stances).filter((s) => s === 'not_run').length,
  sound_matches_held: count('sound', 'disagree'),
  wrong_matches_flagged: Number((count('wrong', 'disagree') / total('wrong')).toFixed(3)),
  rows,
}
writeFileSync(new URL('results/matcher-with-checker.json', import.meta.url), JSON.stringify(result, null, 2) + '\n')
console.table({ sound: result.sound, wrong: result.wrong })
const { sound_matches_held: held, wrong_matches_flagged: flagged } = thresholds.checker
const ok = result.not_run === 0 && result.sound_matches_held <= held.max && result.wrong_matches_flagged >= flagged.min
console.log(`  ${ok ? 'Passed' : 'FAILED'}  sound matches held ${result.sound_matches_held} (max ${held.max}), wrong matches flagged ${result.wrong_matches_flagged} (min ${flagged.min}), not run ${result.not_run}`)
process.exit(ok ? 0 : 1)
