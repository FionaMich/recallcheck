import { matchMedicine } from '../../amplify/functions/shared/match'
import { parseNdc } from '../../amplify/functions/shared/ndc'
import type { RecallNotice } from '../../amplify/functions/shared/notice'

export type PackResult = 'affected' | 'check_lot' | 'lot_not_listed' | 'related_product' | 'other_product' | 'bad_code'

/**
 * "Is my pack affected?" in the browser, with the Matcher's own rules: nothing typed here leaves the page.
 * A second, lot-less match tells "your lot is not listed" apart from "this product is not named".
 */
export function checkPack(notice: RecallNotice, code: string, lot: string): PackResult {
  const system = notice.products[0]?.system ?? 'NDC'
  const parsed = system === 'NDC' ? parseNdc(code) : null
  if (system === 'NDC' && !parsed) return 'bad_code'

  const med = { medicineId: 'page', householdId: 'page', market: notice.market, codeSystem: system, productCode: code.trim() }
  const hit = matchMedicine(notice, { ...med, lot: lot.trim() || undefined })
  if (hit) return hit.verdict === 'match' ? 'affected' : 'check_lot'
  if (matchMedicine(notice, med)) return 'lot_not_listed'
  const key = parsed?.productKey ?? code.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
  return notice.relatedProducts.some((p) => p.productKey === key) ? 'related_product' : 'other_product'
}
