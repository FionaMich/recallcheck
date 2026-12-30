import { describe, expect, it } from 'vitest'
import { DELIVERY, PRODUCTS, demoImvs, elementString } from '../demo-pharmacy'
import { parseScan, type Scan } from '../gs1'
import { epcisDocument, runStation, traceRecall, type PackScan, type PharmacyMarket, type StockAction, type StockPack } from '../pharmacy'

const now = new Date('2026-12-12T10:00:00Z')
const at = { gln: 'https://id.gs1.org/414/9520000000017', now }

function counter(market: PharmacyMarket, recalledLots: string[] = []) {
  const imvs = demoImvs(() => now)
  const stock = new Map<string, StockPack>()
  const run = async (scan: Scan, action: StockAction) => {
    const pack = [...stock.values()].find((p) => p.gtin === scan.gtin && p.serial === scan.serial)
    const recalled = recalledLots.includes(scan.lot ?? '') || imvs.recalledBatches().has(`${scan.gtin}|${scan.lot}`)
    const out = await runStation({ action, scan, pack, name: PRODUCTS[scan.gtin] ?? scan.gtin, market, recalled, imvs, at })
    if (out.ok) stock.set(out.pack.id, out.pack)
    return out
  }
  return { imvs, stock, run }
}

const scanOf = (market: PharmacyMarket, serial: string) => parseScan(elementString(DELIVERY[market].find((p) => p.serial === serial)!)) as PackScan

describe('pharmacy counter, US (DSCSA)', () => {
  it('records receiving and dispensing as EPCIS 2.0 events on the pack', async () => {
    const c = counter('US')
    await c.run(scanOf('US', 'SYNTH0101'), 'receive')
    const out = await c.run(scanOf('US', 'SYNTH0101'), 'dispense')
    expect(out).toMatchObject({ ok: true, pack: { state: 'dispensed', lot: 'SYN2507A01' } })
    const events = out.ok ? out.pack.events : []
    expect(events.map((e) => [e.bizStep, e.disposition])).toEqual([
      ['receiving', 'in_progress'],
      ['dispensing', 'dispensed'],
    ])
    expect(events[0]).toMatchObject({ type: 'ObjectEvent', action: 'OBSERVE', epcList: ['https://id.gs1.org/01/00351991817017/21/SYNTH0101'] })
    expect(epcisDocument([...c.stock.values()], now)).toMatchObject({ type: 'EPCISDocument', schemaVersion: '2.0' })
  })

  it('EC-PHARM-001 refuses a bottle barcode with no serial, and a second receipt of the same pack', async () => {
    const c = counter('US')
    expect(await c.run(parseScan('351991817017')!, 'receive')).toEqual({ ok: false, why: 'not_serialised' })
    await c.run(scanOf('US', 'SYNTH0001'), 'receive')
    expect(await c.run(scanOf('US', 'SYNTH0001'), 'receive')).toEqual({ ok: false, why: 'wrong_state', state: 'in_stock' })
    expect(c.stock.get('https://id.gs1.org/01/00351991817017/21/SYNTH0001')!.events).toHaveLength(1)
  })

  it('EC-PHARM-002 refuses to dispense a recalled lot, quarantines it, and traces where the lot went', async () => {
    const c = counter('US', ['PK25110035'])
    expect(await c.run(scanOf('US', 'SYNTH0001'), 'receive')).toMatchObject({ ok: true, warning: 'recalled' })
    await c.run(scanOf('US', 'SYNTH0002'), 'receive')
    await c.run(scanOf('US', 'SYNTH0101'), 'receive')
    expect(await c.run(scanOf('US', 'SYNTH0001'), 'dispense')).toEqual({ ok: false, why: 'recalled_lot' })
    await c.run(scanOf('US', 'SYNTH0001'), 'quarantine')
    const [trace, ...rest] = traceRecall([...c.stock.values()], (p) => p.lot === 'PK25110035')
    expect(rest).toEqual([])
    expect(trace).toMatchObject({ lot: 'PK25110035', counts: { in_stock: 1, quarantined: 1, dispensed: 0, destroyed: 0 } })
    expect(trace!.packs.find((p) => p.serial === 'SYNTH0001')!.events.at(-1)).toMatchObject({ bizStep: 'holding', disposition: 'recalled' })
  })
})

describe('pharmacy counter, EU (FMD against the mock IMVS)', () => {
  it('verifies on receipt and decommissions on supply; an undo puts the pack back', async () => {
    const c = counter('EU')
    expect(await c.run(scanOf('EU', 'EUSYN0001'), 'receive')).toMatchObject({ ok: true, verification: { result: 'active' } })
    await c.run(scanOf('EU', 'EUSYN0001'), 'dispense')
    expect(await c.imvs.verify(scanOf('EU', 'EUSYN0001'))).toMatchObject({ result: 'inactive', reason: 'supplied', sameLocation: true })
    expect(await c.run(scanOf('EU', 'EUSYN0001'), 'return')).toMatchObject({ ok: true, pack: { state: 'in_stock' } })
    expect(await c.imvs.verify(scanOf('EU', 'EUSYN0001'))).toEqual({ result: 'active' })
  })

  it('EC-PHARM-003 refuses a suspect pack on receipt and keeps it out of stock', async () => {
    const c = counter('EU')
    expect(await c.run(scanOf('EU', 'EUSYN9999'), 'receive')).toMatchObject({ ok: false, why: 'fmd', verification: { result: 'alert', alert: 'unknown_pack' } })
    expect(await c.run(scanOf('EU', 'EUSYN0004'), 'receive')).toMatchObject({ ok: false, why: 'fmd', verification: { result: 'inactive', sameLocation: false } })
    expect(c.stock.size).toBe(0)
  })

  it('EC-PHARM-004 checks stock before the national system, so a refused move changes neither', async () => {
    const c = counter('EU')
    expect(await c.run(scanOf('EU', 'EUSYN0002'), 'dispense')).toEqual({ ok: false, why: 'wrong_state', state: undefined })
    expect(await c.imvs.verify(scanOf('EU', 'EUSYN0002'))).toEqual({ result: 'active' })
  })

  it('EC-PHARM-005 lets a recalled batch be received and destroyed, never dispensed', async () => {
    const c = counter('EU')
    expect(await c.run(scanOf('EU', 'EUSYN0101'), 'receive')).toMatchObject({ ok: true, warning: 'recalled', verification: { result: 'recalled' } })
    expect(await c.run(scanOf('EU', 'EUSYN0101'), 'dispense')).toEqual({ ok: false, why: 'recalled_lot' })
    expect(await c.run(scanOf('EU', 'EUSYN0101'), 'destroy')).toMatchObject({ ok: true, pack: { state: 'destroyed' } })
    expect(await c.imvs.verify(scanOf('EU', 'EUSYN0101'))).toMatchObject({ result: 'inactive', reason: 'destroyed' })
  })
})
