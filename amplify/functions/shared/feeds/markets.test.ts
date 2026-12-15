import { describe, expect, it } from 'vitest'
import ema from '../__fixtures__/ema-dhpc-caelyx.json'
import hc from '../__fixtures__/healthcanada-2026-12.json'
import { matchMedicine } from '../match'
import { isQualityDefect, parseEmaDhpc, type EmaDhpc } from './ema'
import { isDrugRecall, parseHcProducts, parseHealthCanada, type HcRecord } from './healthcanada'

const [teva, asa, peg] = hc.items.map((i) => {
  const record = i.record as HcRecord
  const rows = parseHcProducts(i.affectedProductsTable)
  return { record, rows, notice: parseHealthCanada(record, rows) }
})
const saved = (over: object) => ({ medicineId: 'm1', householdId: 'h1', market: 'CA' as const, ...over })

describe('Health Canada feed', () => {
  it('reads DIN and every lot from the Affected products table', () => {
    expect(teva!.notice).toMatchObject({
      market: 'CA',
      source: 'HealthCanada',
      sourceId: 'RA-83036',
      classification: 'Type II',
      products: [{ system: 'DIN', code: '02171929' }],
      url: 'https://recalls-rappels.canada.ca/en/alert-recall/teva-5-asa-400mg-tablets-out-specification-dissolution',
    })
    expect(teva!.notice.lots).toHaveLength(8)
    expect(teva!.notice.lots).toContain('100078476')
  })

  it('EC-FEED-001 reads lots separated by line breaks, and two DINs for one recall', () => {
    expect(asa!.notice.products.map((p) => p.code).sort()).toEqual(['02252228', '02426625'])
    expect(asa!.notice.lots).toContain('3L450B5WPV')
    expect(asa!.notice.ingredients).toEqual(['acetylsalicylic acid', 'methocarbamol'])
    expect(peg!.notice.products[0]!.code).toBe('00777838')
  })

  it('EC-FEED-003 reads two lots that share one table cell, separated only by spaces', () => {
    // Health Canada RA-82965, Taro-Candesartan: the cell holds "PTG5442A  PTG5443A".
    const table = '<table class="field_affected_products"><tr><td data-label="Product">Taro-Candesartan</td><td data-label="DIN, NPN, DIN-HIM">DIN 02380692</td><td data-label="Lot">PTG5442A&nbsp; PTG5443A</td></tr></table>'
    const rows = parseHcProducts(table)
    expect(rows[0]!.lots).toEqual(['PTG5442A', 'PTG5443A'])
    const notice = parseHealthCanada(teva!.record, rows)
    expect(matchMedicine(notice, saved({ codeSystem: 'DIN', productCode: '02380692', lot: 'PTG5442A' }))?.verdict).toBe('match')
  })

  it('matches a saved DIN and lot, and refuses a lot the recall does not list', () => {
    expect(matchMedicine(teva!.notice, saved({ codeSystem: 'DIN', productCode: '02171929', lot: '100063034' }))).toMatchObject({ verdict: 'match' })
    expect(matchMedicine(teva!.notice, saved({ codeSystem: 'DIN', productCode: '02171929', lot: '999' }))).toBeNull()
    expect(matchMedicine(teva!.notice, saved({ market: 'US', codeSystem: 'DIN', productCode: '02171929' }))).toBeNull()
  })

  it('EC-FEED-002 keeps only drug recalls with a hazard class', () => {
    expect(isDrugRecall(teva!.record)).toBe(true)
    expect(isDrugRecall({ ...teva!.record, 'Recall class': '' })).toBe(false)
    expect(isDrugRecall({ ...teva!.record, Category: 'Medical devices' })).toBe(false)
  })
})

describe('EMA feed (EU)', () => {
  const record = ema.record as EmaDhpc
  const notice = parseEmaDhpc(record)

  it('turns a quality-defect DHPC into an EU notice matched by name', () => {
    expect(isQualityDefect(record)).toBe(true)
    expect(isQualityDefect({ ...record, dhpc_type: 'Safety signal' })).toBe(false)
    expect(notice).toMatchObject({ market: 'EU', source: 'EMA', recallDate: '2026-10-30', products: [], lots: [] })
    const eu = { medicineId: 'm1', householdId: 'h1', market: 'EU' as const }
    expect(matchMedicine(notice, { ...eu, name: 'Caelyx 2 mg/ml' })).toMatchObject({ verdict: 'name_candidate' })
    expect(matchMedicine(notice, { ...eu, name: 'doxorubicin' })).toMatchObject({ verdict: 'name_candidate' })
    expect(matchMedicine(notice, { ...eu, name: 'Paracetamol 500 mg' })).toBeNull()
  })
})
