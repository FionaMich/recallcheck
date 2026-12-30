import { isExpired, type Outcome, type PackCode, type Refusal, type Verification } from '../../amplify/functions/shared/fmd'
import { digitalLink, type Scan } from './gs1'

/**
 * Pharmacy mode: every pack is a serialised unit (GTIN + serial). Each move between stock states is
 * recorded as one EPCIS 2.0 ObjectEvent, which is what DSCSA package-level tracing exchanges in the
 * US; in the EU each supply or destruction also decommissions the pack in the national system.
 */
export type PharmacyMarket = 'US' | 'EU'
export type StockState = 'in_stock' | 'dispensed' | 'quarantined' | 'destroyed'
export type StockAction = 'receive' | 'dispense' | 'quarantine' | 'destroy' | 'return'

/** An EPCIS 2.0 ObjectEvent in JSON-LD, using CBV 2.0 short names for the business step and disposition. */
export interface EpcisEvent {
  type: 'ObjectEvent'
  eventID: string
  eventTime: string
  eventTimeZoneOffset: '+00:00'
  epcList: [string]
  action: 'OBSERVE'
  bizStep: string
  disposition: string
  readPoint: { id: string }
  bizLocation: { id: string }
}

export interface StockPack {
  id: string
  gtin: string
  serial: string
  lot: string
  expiry: string
  name: string
  state: StockState
  events: EpcisEvent[]
}

/** The only legal moves: `null` is a pack this pharmacy has never held. */
export const MOVES: Record<StockAction, { from: (StockState | null)[]; to: StockState; bizStep: string; disposition: string }> = {
  receive: { from: [null], to: 'in_stock', bizStep: 'receiving', disposition: 'in_progress' },
  dispense: { from: ['in_stock'], to: 'dispensed', bizStep: 'dispensing', disposition: 'dispensed' },
  quarantine: { from: ['in_stock'], to: 'quarantined', bizStep: 'holding', disposition: 'recalled' },
  destroy: { from: ['in_stock', 'quarantined'], to: 'destroyed', bizStep: 'destroying', disposition: 'destroyed' },
  return: { from: ['dispensed'], to: 'in_stock', bizStep: 'receiving', disposition: 'returned' },
}

/** A serialised scan: package-level tracing needs the serial, which only the 2D code carries. */
export type PackScan = Scan & { serial: string; lot: string; expiry: string }

export const isPackScan = (s: Scan): s is PackScan => !!(s.serial && s.lot && s.expiry)

export interface Place {
  /** The pharmacy's GLN as a GS1 Digital Link URI. */
  gln: string
  now: Date
}

function move(pack: StockPack | undefined, scan: PackScan, name: string, action: StockAction, at: Place): StockPack {
  const m = MOVES[action]
  const event: EpcisEvent = {
    type: 'ObjectEvent',
    eventID: `urn:uuid:${crypto.randomUUID()}`,
    eventTime: at.now.toISOString(),
    eventTimeZoneOffset: '+00:00',
    epcList: [digitalLink(scan.gtin, scan.serial)],
    action: 'OBSERVE',
    bizStep: m.bizStep,
    disposition: m.disposition,
    readPoint: { id: at.gln },
    bizLocation: { id: at.gln },
  }
  const base = pack ?? { id: event.epcList[0], gtin: scan.gtin, serial: scan.serial, lot: scan.lot, expiry: scan.expiry, name, events: [] }
  return { ...base, state: m.to, events: [...base.events, event] }
}

/** The national verification system, local in the demo and a Lambda for signed-in pharmacists. */
export interface Imvs {
  verify(code: PackCode): Promise<Verification>
  decommission(code: PackCode, reason: 'supplied' | 'destroyed'): Promise<Outcome>
  undo(code: PackCode): Promise<Outcome>
}

export type StationResult =
  | { ok: true; pack: StockPack; verification?: Verification; warning?: 'recalled' | 'expired' }
  | { ok: false; why: 'not_serialised' | 'wrong_state' | 'recalled_lot' | 'expired' | 'fmd'; state?: StockState; verification?: Verification; refusal?: Refusal }

export interface StationInput {
  action: StockAction
  scan: Scan
  pack: StockPack | undefined
  name: string
  market: PharmacyMarket
  /** Named in a recall: a US notice, or a batch flagged in the EU system. */
  recalled: boolean
  imvs: Imvs
  at: Place
}

/**
 * One scan at the counter. Stock rules are checked before the national system is touched, so a
 * refused move never leaves the two out of step.
 */
export async function runStation(i: StationInput): Promise<StationResult> {
  if (!isPackScan(i.scan)) return { ok: false, why: 'not_serialised' }
  const scan = i.scan
  const state = i.pack?.state ?? null
  if (!MOVES[i.action].from.includes(state)) return { ok: false, why: 'wrong_state', state: state ?? undefined }
  const expired = isExpired(scan.expiry, i.at.now)
  if (i.action === 'dispense' && i.recalled) return { ok: false, why: 'recalled_lot' }
  if (i.action === 'dispense' && expired) return { ok: false, why: 'expired' }

  let verification: Verification | undefined
  if (i.market === 'EU') {
    if (i.action === 'receive') {
      verification = await i.imvs.verify(scan)
      if (verification.result === 'alert' || verification.result === 'inactive') return { ok: false, why: 'fmd', verification }
    } else if (i.action !== 'quarantine') {
      const out =
        i.action === 'return' ? await i.imvs.undo(scan) : await i.imvs.decommission(scan, i.action === 'dispense' ? 'supplied' : 'destroyed')
      if (!out.ok) return { ok: false, why: 'fmd', refusal: out.refusal }
    }
  }
  const pack = move(i.pack, scan, i.name, i.action, i.at)
  const recalled = i.recalled || verification?.result === 'recalled'
  const warning = i.action === 'receive' ? (recalled ? 'recalled' : expired ? 'expired' : undefined) : undefined
  return { ok: true, pack, verification, warning }
}

/** The pharmacy's events as one EPCIS 2.0 document, ready for a trading partner or an inspector. */
export function epcisDocument(stock: StockPack[], now: Date) {
  return {
    '@context': ['https://ref.gs1.org/standards/epcis/2.0.0/epcis-context.jsonld'],
    type: 'EPCISDocument',
    schemaVersion: '2.0',
    creationDate: now.toISOString(),
    epcisBody: { eventList: stock.flatMap((p) => p.events).sort((a, b) => a.eventTime.localeCompare(b.eventTime)) },
  }
}

export interface LotTrace {
  gtin: string
  lot: string
  name: string
  counts: Record<StockState, number>
  packs: StockPack[]
}

/** Recall tracer: every recalled lot this pharmacy has held, and where each of its packs is now. */
export function traceRecall(stock: StockPack[], isRecalled: (p: StockPack) => boolean): LotTrace[] {
  const lots = new Map<string, LotTrace>()
  for (const p of stock.filter(isRecalled)) {
    const key = `${p.gtin}|${p.lot}`
    const t = lots.get(key) ?? { gtin: p.gtin, lot: p.lot, name: p.name, counts: { in_stock: 0, dispensed: 0, quarantined: 0, destroyed: 0 }, packs: [] }
    t.counts[p.state]++
    t.packs.push(p)
    lots.set(key, t)
  }
  return [...lots.values()]
}
