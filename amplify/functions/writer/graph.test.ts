import { describe, expect, it } from 'vitest'
import propranolol from '../shared/__fixtures__/openfda-D-0194-2027.json'
import oxycodone from '../shared/__fixtures__/openfda-D-0195-2027.json'
import { checkAlertText } from '../shared/claimcheck'
import { parseOpenFda, type OpenFdaEnforcement } from '../shared/feeds/openfda'
import { MAX_DRAFTS, templateAlert, writeAlert, type Drafter } from './graph'

const notice = parseOpenFda(propranolol as OpenFdaEnforcement)
const GOOD =
  'Breckenridge Pharmaceutical has recalled Propranolol Hydrochloride 60 mg extended-release capsules, lot PK25110035, because metal pieces were found. Please speak to your pharmacist before your next dose.'

function scripted(...replies: string[]): Drafter & { prompts: string[] } {
  const prompts: string[] = []
  const d = async (p: string) => {
    prompts.push(p)
    return replies[Math.min(prompts.length - 1, replies.length - 1)]!
  }
  return Object.assign(d, { prompts })
}

describe('Writer graph', () => {
  it('publishes a first draft that passes every check', async () => {
    const out = await writeAlert(scripted(GOOD), notice, true)
    expect(out).toMatchObject({ text: GOOD, source: 'model', attempts: 1, violations: [] })
  })

  it('EC-WRITE-007 redrafts with the broken rules named, and keeps the fixed draft', async () => {
    const drafter = scripted(`${GOOD} Stop taking it.`, GOOD)
    const out = await writeAlert(drafter, notice, true)
    expect(out.attempts).toBe(2)
    expect(out.text).toBe(GOOD)
    expect(drafter.prompts[1]).toContain('stop_taking')
  })

  it(`EC-WRITE-008 falls back to the fixed alert after ${MAX_DRAFTS} failed drafts`, async () => {
    const out = await writeAlert(scripted('You must stop taking this now!'), notice, true)
    expect(out.source).toBe('template')
    expect(out.attempts).toBe(MAX_DRAFTS)
    expect(out.violations).toEqual([])
  })

  it('the fixed alert passes the checks for every fixture, lot known or not', () => {
    for (const record of [propranolol, oxycodone]) {
      const n = parseOpenFda(record as OpenFdaEnforcement)
      for (const lotKnown of [true, false]) expect(checkAlertText(templateAlert(n, lotKnown), n)).toEqual([])
    }
  })

  it('asks the reader to check the pack when no lot was saved', async () => {
    const drafter = scripted(GOOD)
    await writeAlert(drafter, notice, false)
    expect(drafter.prompts[0]).toContain('check the lot number on the pack')
  })
})
