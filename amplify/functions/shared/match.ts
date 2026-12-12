import { parseNdc } from './ndc'
import { normaliseLot, type CodeSystem, type Market, type RecallNotice } from './notice'

/** A saved medicine as the pipeline sees it: no owner, no name of a person, only an opaque household ID. */
export interface SavedMedicine {
  medicineId: string
  householdId: string
  market: Market
  codeSystem?: CodeSystem
  productCode?: string
  lot?: string
  /** What the user typed, such as "propranolol 60 mg". Only used when there is no product code. */
  name?: string
}

export type MatchVerdict =
  /** Product code matches and the lot is listed, or the notice lists no lots. */
  | 'match'
  /** Product code matches, the notice lists lots, and no lot was saved: ask the person to check the box. */
  | 'check_lot'
  /** No product code saved; the name shares an ingredient with the notice. A model decides; a person confirms. */
  | 'name_candidate'

export interface MatchHypothesis {
  noticeHash: string
  medicineId: string
  householdId: string
  verdict: MatchVerdict
  /** Which rule produced the verdict, for the alert record and the evaluation report. */
  rule: 'package_code_and_lot' | 'product_code_and_lot' | 'product_code_no_lots_listed' | 'product_code_lot_unknown' | 'name_ingredient'
}

function normalisedCode(system: CodeSystem, code: string): { normalised: string; productKey: string } | null {
  if (system === 'NDC') {
    const n = parseNdc(code)
    return n ? { normalised: n.normalised, productKey: n.productKey } : null
  }
  const plain = code.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
  return plain ? { normalised: plain, productKey: plain } : null
}

/**
 * Decides, without a model, whether a notice concerns a saved medicine.
 * Rules, in order: the market must agree; a saved lot that the notice does not list rules the
 * medicine out; related products (other strengths) never match on their own.
 */
export function matchMedicine(notice: RecallNotice, med: SavedMedicine): MatchHypothesis | null {
  if (med.market !== notice.market) return null
  const base = { noticeHash: notice.sourceHash, medicineId: med.medicineId, householdId: med.householdId }
  const listedLots = new Set(notice.lots.map(normaliseLot))
  const savedLot = med.lot ? normaliseLot(med.lot) : ''

  if (med.codeSystem && med.productCode) {
    const code = normalisedCode(med.codeSystem, med.productCode)
    if (!code) return null
    const sameSystem = notice.products.filter((p) => p.system === med.codeSystem)
    const exact = sameSystem.some((p) => p.normalised === code.normalised)
    const sameProduct = exact || sameSystem.some((p) => p.productKey === code.productKey)
    if (!sameProduct) return null

    if (listedLots.size === 0) return { ...base, verdict: 'match', rule: 'product_code_no_lots_listed' }
    if (!savedLot) return { ...base, verdict: 'check_lot', rule: 'product_code_lot_unknown' }
    if (!listedLots.has(savedLot)) return null
    return { ...base, verdict: 'match', rule: exact ? 'package_code_and_lot' : 'product_code_and_lot' }
  }

  if (med.name) {
    // Compare the active base only ("propranolol" of "propranolol hydrochloride"): salt words such as
    // "hydrochloride" or "sodium" are shared by unrelated medicines.
    const words = new Set(med.name.toLowerCase().split(/[^a-z]+/))
    const hit = notice.ingredients.some((ing) => {
      const base = ing.split(/\s+/)[0] ?? ''
      return base.length > 3 && words.has(base)
    })
    if (hit) return { ...base, verdict: 'name_candidate', rule: 'name_ingredient' }
  }
  return null
}

export function matchNotice(notice: RecallNotice, medicines: SavedMedicine[]): MatchHypothesis[] {
  return medicines.map((m) => matchMedicine(notice, m)).filter((h): h is MatchHypothesis => h !== null)
}
