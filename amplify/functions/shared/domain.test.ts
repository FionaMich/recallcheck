import { generateKeyPairSync, sign } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { canonicalJson } from './canonical'
import { checkAlertText } from './claimcheck'
import propranolol from './__fixtures__/openfda-D-0194-2027.json'
import oxycodone from './__fixtures__/openfda-D-0195-2027.json'
import { parseOpenFda, type OpenFdaEnforcement } from './feeds/openfda'
import { matchMedicine, type SavedMedicine } from './match'
import { findNdcs, parseNdc } from './ndc'
import { extractLots, modelSafeDescription } from './notice'
import { base64url, derToP1363, fromBase64url } from './receipt'

const notice = parseOpenFda(propranolol as OpenFdaEnforcement)
const med = (over: Partial<SavedMedicine>): SavedMedicine => ({
  medicineId: 'm1',
  householdId: 'h1',
  market: 'US',
  codeSystem: 'NDC',
  productCode: '51991-817-01',
  lot: 'PK25110035',
  ...over,
})

describe('NDC', () => {
  it('pads every 10-digit shape to the same 11 digits', () => {
    expect(parseNdc('51991-817-01')?.normalised).toBe('51991081701')
    expect(parseNdc('51991-0817-01')?.normalised).toBe('51991081701')
    expect(parseNdc('51991081701')?.productKey).toBe('519910817')
    expect(parseNdc('1234-5678-90')?.normalised).toBe('01234567890')
  })

  it('refuses a bare 10-digit code, because its shape is ambiguous', () => {
    expect(parseNdc('5199181701')).toBeNull()
  })

  it('finds every NDC written in a description', () => {
    const codes = findNdcs(oxycodone.product_description).map((n) => n.written)
    expect(codes).toEqual(['68084-354-01', '68084-354-11'])
  })
})

describe('openFDA notice', () => {
  it('keeps the described NDC as the recalled product and the family as related only', () => {
    expect(notice.products.map((p) => p.code)).toEqual(['51991-817-01'])
    expect(notice.relatedProducts.map((p) => p.code)).toContain('51991-818-01')
    expect(notice.lots).toEqual(['PK25110035'])
    expect(notice.sourceHash).toMatch(/^[0-9a-f]{64}$/)
  })

  it('hashes the same record to the same notice hash whatever its key order', () => {
    const reordered = Object.fromEntries(Object.entries(propranolol).reverse()) as OpenFdaEnforcement
    expect(parseOpenFda(reordered).sourceHash).toBe(notice.sourceHash)
  })

  it('reads lots in the shapes regulators write them', () => {
    expect(extractLots('Lot #: PK25110035, Exp Date: 05/2029')).toEqual(['PK25110035'])
    expect(extractLots('Lot Numbers: A1234, A1235 and B2001; Exp. 06/2028')).toEqual(['A1234', 'A1235', 'B2001'])
    expect(extractLots('All lots within expiry')).toEqual([])
  })

  it('EC-MATCH-007 reads lots listed per pack as a) and b) after one Lot label', () => {
    expect(extractLots('Lot #: a) 12251163A, Exp 05-31-2027; b) 12251163B, Exp 05-31-2027')).toEqual(['12251163A', '12251163B'])
    expect(extractLots('Lot #: PK25110035; b) not a lot list, Exp 2027')).toEqual(['PK25110035'])
  })

  it('EC-MATCH-009 reads every lot of a list split by semicolons, and never a beyond-use date as a lot', () => {
    // openFDA, Leesar succinylcholine, November 2026: three lots, each with its own BUD date.
    const codeInfo = 'Lot #: SUCCI12020260727, BUD 10/25/2026; SUCC12020260729, BUD 10/27/2026; SUCC12020260730, BUD 10/28/2026.'
    expect(extractLots(codeInfo)).toEqual(['SUCCI12020260727', 'SUCC12020260729', 'SUCC12020260730'])
    expect(extractLots('Lot #: PK25110035; NDC 51991-817-01')).toEqual(['PK25110035'])
  })

  it('EC-MATCH-010 never reads the year of an "Ex. Date" as a lot', () => {
    // openFDA, Gland Pharma phytonadione, December 2026.
    expect(extractLots('Lot #: G2710017 and G2710018, Ex. Date November 2027')).toEqual(['G2710017', 'G2710018'])
  })

  it('EC-FEED-004 names a recall the FDA has not numbered yet by its event, with a link that finds it', () => {
    const unnumbered = parseOpenFda({ ...propranolol, recall_number: '', event_id: '99984' } as OpenFdaEnforcement)
    expect(unnumbered.sourceId).toBe('FDA-EVENT-99984')
    expect(unnumbered.url).toBe('https://api.fda.gov/drug/enforcement.json?search=event_id:"99984"')
    expect(parseOpenFda({ ...propranolol, recall_number: 'N/A', event_id: '99984' } as OpenFdaEnforcement).sourceId).toBe('FDA-EVENT-99984')
  })
})

describe('Matcher rules', () => {
  it('matches the recalled package and lot', () => {
    expect(matchMedicine(notice, med({}))?.verdict).toBe('match')
  })

  it('matches a different pack size of the same product when the lot is listed', () => {
    expect(matchMedicine(notice, med({ productCode: '51991-817-05' }))?.rule).toBe('product_code_and_lot')
  })

  it('EC-MATCH-001 refuses a different strength from the same product family', () => {
    expect(matchMedicine(notice, med({ productCode: '51991-818-01' }))).toBeNull()
  })

  it('EC-MATCH-002 refuses a saved lot the notice does not list', () => {
    expect(matchMedicine(notice, med({ lot: 'PK99999999' }))).toBeNull()
  })

  it('EC-MATCH-003 asks the person to check the box when no lot was saved', () => {
    expect(matchMedicine(notice, med({ lot: undefined }))?.verdict).toBe('check_lot')
  })

  it('EC-MATCH-004 refuses a medicine saved in another market', () => {
    expect(matchMedicine(notice, med({ market: 'IE' }))).toBeNull()
  })

  it('EC-MATCH-005 matches lots written with different spacing or case', () => {
    expect(matchMedicine(notice, med({ lot: 'pk 2511-0035' }))?.verdict).toBe('match')
  })

  it('EC-MATCH-006 does not treat a shared salt word as the same medicine', () => {
    expect(matchMedicine(notice, med({ codeSystem: undefined, productCode: undefined, name: 'metformin hydrochloride 500 mg' }))).toBeNull()
    expect(matchMedicine(notice, med({ codeSystem: undefined, productCode: undefined, name: 'Propranolol 60mg' }))?.verdict).toBe('name_candidate')
  })

  it('EC-MATCH-008 rules out a name-only medicine whose strength the notice does not list', () => {
    const byName = (name: string) => matchMedicine(notice, med({ codeSystem: undefined, productCode: undefined, name }))
    expect(byName('propranolol 10 mg tablets')).toBeNull()
    expect(byName('propranolol ER 60 mg capsules')?.verdict).toBe('name_candidate')
    expect(byName('propranolol')?.verdict).toBe('name_candidate')
  })
})

describe('Writer claim checks', () => {
  const good =
    'Breckenridge Pharmaceutical has recalled Propranolol Hydrochloride 60 mg extended-release capsules, lot PK25110035, because metal pieces were found. Check the lot number on your bottle and speak to your pharmacist before your next dose.'

  it('passes an alert that only repeats the notice', () => {
    expect(checkAlertText(good, notice)).toEqual([])
  })

  it('EC-WRITE-001 refuses an alert that tells someone to stop taking a medicine', () => {
    expect(checkAlertText(`${good} Stop taking it now.`, notice).map((v) => v.rule)).toContain('stop_taking')
  })

  it('EC-WRITE-002 refuses a date the notice does not contain', () => {
    expect(checkAlertText(`${good} The recall began on 2026-12-01.`, notice).map((v) => v.rule)).toContain('date_not_in_notice')
  })

  it('EC-WRITE-003 refuses certainty the notice does not state', () => {
    expect(checkAlertText(`${good} The capsules will harm you.`, notice).map((v) => v.rule)).toContain('certainty_raised')
  })

  it('EC-WRITE-004 refuses a leftover placeholder', () => {
    expect(checkAlertText(`${good} Dear [PATIENT NAME],`, notice).map((v) => v.rule)).toContain('placeholder')
  })

  it('EC-WRITE-005 refuses an alert without the pharmacist line', () => {
    expect(checkAlertText('Propranolol lot PK25110035 has been recalled.', notice).map((v) => v.rule)).toContain('missing_pharmacist_line')
  })

  it('EC-WRITE-006 refuses a strength or lot the notice does not contain', () => {
    const rules = checkAlertText(`${good} Lot PK25110036 of the 80 mg capsules too.`, notice).map((v) => v.rule)
    expect(rules).toEqual(expect.arrayContaining(['lot_not_in_notice', 'number_not_in_notice']))
  })
})

describe('Receipt signatures', () => {
  it('canonical JSON is independent of key order', () => {
    expect(canonicalJson({ b: 1, a: { d: [1, { f: 2, e: 3 }], c: null } })).toBe('{"a":{"c":null,"d":[1,{"e":3,"f":2}]},"b":1}')
  })

  it('a KMS-style DER signature converts to the form WebCrypto verifies', async () => {
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
    const message = new TextEncoder().encode(canonicalJson({ hello: 'world' }))
    for (let i = 0; i < 20; i++) {
      const der = sign('sha256', message, { key: privateKey, dsaEncoding: 'der' })
      const raw = new Uint8Array(fromBase64url(base64url(derToP1363(new Uint8Array(der))))) // copy onto a plain ArrayBuffer for WebCrypto
      const key = await crypto.subtle.importKey('jwk', publicKey.export({ format: 'jwk' }), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
      expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, raw, message)).toBe(true)
    }
  })
})

describe('modelSafeDescription', () => {
  const text = parseOpenFda(propranolol as OpenFdaEnforcement).description

  it('drops the firms’ business addresses, which the Guardrail blocks as addresses', () => {
    const safe = modelSafeDescription(text)
    expect(safe).not.toMatch(/Berkeley Heights|Vandalia|07922|04377|Manufactured by|Distributed by/)
  })

  it('keeps what the Checker and Writer need: product, strength, form, pack and code', () => {
    expect(modelSafeDescription(text)).toBe('Propranolol Hydrochloride, 60 mg, Extended-Release Capsules, USP, 100-count bottles, Rx only. NDC: 51991-817-01')
  })
})
