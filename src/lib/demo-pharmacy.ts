import { decommission, undo, verify, type Lookup, type PackCode, type RegisteredPack } from '../../amplify/functions/shared/fmd'
import { checkDigit } from './gs1'
import type { Imvs, PharmacyMarket } from './pharmacy'

const gtin = (body: string) => body + checkDigit(body)
/** GS1 prefix 952 is reserved for demonstrations, so these EU codes belong to no real company. */
const EU_PROPRANOLOL = gtin('0952000000101')
const EU_AMLODIPINE = gtin('0952000000202')
/** The real US code from recall D-0194-2027 (NDC 51991-817-01); the serials and second lot are synthetic. */
const US_PROPRANOLOL = '00351991817017'

export const PRODUCTS: Record<string, string> = {
  [US_PROPRANOLOL]: 'Propranolol HCl 60 mg ER capsules',
  [EU_PROPRANOLOL]: 'Propranolol 40 mg tablets (synthetic)',
  [EU_AMLODIPINE]: 'Amlodipine 5 mg tablets (synthetic)',
}

export interface DemoPack {
  gtin: string
  serial: string
  lot: string
  /** YYYY-MM-DD, as the barcode's (17) field reads back. */
  expiry: string
  /** What the delivery note says about it, for the person running the demo. */
  note: string
}

export const DELIVERY: Record<PharmacyMarket, DemoPack[]> = {
  US: [
    { gtin: US_PROPRANOLOL, serial: 'SYNTH0001', lot: 'PK25110035', expiry: '2029-05-31', note: 'Lot named in recall D-0194-2027' },
    { gtin: US_PROPRANOLOL, serial: 'SYNTH0002', lot: 'PK25110035', expiry: '2029-05-31', note: 'Lot named in recall D-0194-2027' },
    { gtin: US_PROPRANOLOL, serial: 'SYNTH0101', lot: 'SYN2507A01', expiry: '2028-07-31', note: 'Lot not in any recall' },
    { gtin: US_PROPRANOLOL, serial: 'SYNTH0102', lot: 'SYN2507A01', expiry: '2028-07-31', note: 'Lot not in any recall' },
  ],
  EU: [
    { gtin: EU_PROPRANOLOL, serial: 'EUSYN0001', lot: 'SYN-P201', expiry: '2028-03-31', note: 'Active pack' },
    { gtin: EU_PROPRANOLOL, serial: 'EUSYN0002', lot: 'SYN-P201', expiry: '2028-03-31', note: 'Active pack' },
    { gtin: EU_PROPRANOLOL, serial: 'EUSYN0004', lot: 'SYN-P201', expiry: '2028-03-31', note: 'Already supplied by another pharmacy' },
    { gtin: EU_PROPRANOLOL, serial: 'EUSYN9999', lot: 'SYN-P201', expiry: '2028-03-31', note: 'Serial never uploaded: suspect falsified' },
    { gtin: EU_AMLODIPINE, serial: 'EUSYN0101', lot: 'SYN-A102', expiry: '2027-09-30', note: 'Batch recalled in the national system' },
    { gtin: EU_AMLODIPINE, serial: 'EUSYN0102', lot: 'SYN-A102', expiry: '2027-09-30', note: 'Batch recalled in the national system' },
    { gtin: EU_AMLODIPINE, serial: 'EUSYN0090', lot: 'SYN-A090', expiry: '2026-10-31', note: 'Expired' },
  ],
}

/** The bracketed GS1 element string a pack's DataMatrix encodes. */
export const elementString = (p: DemoPack) =>
  `(01)${p.gtin}(17)${p.expiry.slice(2, 4)}${p.expiry.slice(5, 7)}${p.expiry.slice(8, 10)}(10)${p.lot}(21)${p.serial}`

export const DEMO_PHARMACY = 'demo-pharmacy'

/** What the manufacturers uploaded to the mock Irish system: every EU pack except the falsified one. */
function registry(): Map<string, RegisteredPack> {
  const packs = DELIVERY.EU.filter((p) => p.serial !== 'EUSYN9999').map<RegisteredPack>((p) => ({
    gtin: p.gtin,
    serial: p.serial,
    lot: p.lot,
    expiry: p.expiry,
    batchRecalled: p.lot === 'SYN-A102',
    status: p.serial === 'EUSYN0004' ? { state: 'inactive', reason: 'supplied', at: '2026-12-01T09:00:00.000Z', location: 'pharmacy-elsewhere' } : { state: 'active' },
  }))
  return new Map(packs.map((p) => [`${p.gtin}|${p.serial}`, p]))
}

/** The mock Irish Medicines Verification System, in this browser tab only. */
export function demoImvs(now: () => Date): Imvs & { recalledBatches(): Set<string> } {
  const packs = registry()
  const known = new Set([...packs.values()].map((p) => p.gtin))
  const find = (c: PackCode): Lookup => packs.get(`${c.gtin}|${c.serial}`) ?? (known.has(c.gtin) ? 'unknown_pack' : 'unknown_product')
  const save = (out: ReturnType<typeof undo>) => {
    if (out.ok) packs.set(`${out.pack.gtin}|${out.pack.serial}`, out.pack)
    return out
  }
  return {
    verify: async (c) => verify(find(c), c, DEMO_PHARMACY, now()),
    decommission: async (c, reason) => save(decommission(find(c), c, reason, DEMO_PHARMACY, now())),
    undo: async (c) => save(undo(find(c), DEMO_PHARMACY, now())),
    recalledBatches: () => new Set([...packs.values()].filter((p) => p.batchRecalled).map((p) => `${p.gtin}|${p.lot}`)),
  }
}
