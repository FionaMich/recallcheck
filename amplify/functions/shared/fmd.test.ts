import { describe, expect, it } from 'vitest'
import { decommission, isExpired, undo, verify, type RegisteredPack } from './fmd'

const now = new Date('2026-12-12T10:00:00Z')
const HERE = 'pharmacy-a'
const pack: RegisteredPack = {
  gtin: '09520000001014',
  serial: 'EUSYN0001',
  lot: 'SYN-P201',
  expiry: '2028-03-31',
  batchRecalled: false,
  status: { state: 'active' },
}
const code = { gtin: pack.gtin, serial: pack.serial, lot: pack.lot, expiry: pack.expiry }
const supplied = (at: string, location = HERE): RegisteredPack => ({ ...pack, status: { state: 'inactive', reason: 'supplied', at, location } })

describe('FMD verification', () => {
  it('passes an active pack whose code matches the upload', () => {
    expect(verify(pack, code, HERE, now)).toEqual({ result: 'active' })
  })

  it('EC-FMD-001 raises an alert for a serial the manufacturer never uploaded', () => {
    expect(verify('unknown_pack', code, HERE, now)).toEqual({ result: 'alert', alert: 'unknown_pack' })
    expect(decommission('unknown_pack', code, 'supplied', HERE, now)).toEqual({ ok: false, refusal: 'alert' })
  })

  it('EC-FMD-002 raises an alert when the printed lot or expiry differs from the upload', () => {
    expect(verify(pack, { ...code, lot: 'SYN-P999' }, HERE, now)).toEqual({ result: 'alert', alert: 'lot_mismatch' })
    expect(verify(pack, { ...code, expiry: '2029-03-31' }, HERE, now)).toEqual({ result: 'alert', alert: 'expiry_mismatch' })
  })

  it('EC-FMD-003 reports a pack already supplied elsewhere, and refuses to supply it twice', () => {
    const elsewhere = supplied('2026-12-01T09:00:00Z', 'pharmacy-b')
    expect(verify(elsewhere, code, HERE, now)).toMatchObject({ result: 'inactive', reason: 'supplied', sameLocation: false })
    expect(decommission(elsewhere, code, 'supplied', HERE, now)).toEqual({ ok: false, refusal: 'already_inactive' })
  })

  it('EC-FMD-004 refuses to supply a pack from a recalled batch, but lets it be destroyed', () => {
    const recalled = { ...pack, batchRecalled: true }
    expect(verify(recalled, code, HERE, now)).toEqual({ result: 'recalled' })
    expect(decommission(recalled, code, 'supplied', HERE, now)).toEqual({ ok: false, refusal: 'recalled' })
    expect(decommission(recalled, code, 'destroyed', HERE, now)).toMatchObject({ ok: true, pack: { status: { state: 'inactive', reason: 'destroyed' } } })
  })

  it('EC-FMD-005 refuses to supply an expired pack; a 00 day means the end of the month', () => {
    expect(isExpired('2026-11', now)).toBe(true)
    expect(isExpired('2026-12', now)).toBe(false)
    expect(isExpired('2026-12-11', now)).toBe(true)
    const expired = { ...pack, expiry: '2026-11-30' }
    expect(decommission(expired, { ...code, expiry: expired.expiry }, 'supplied', HERE, now)).toEqual({ ok: false, refusal: 'expired' })
  })
})

describe('FMD undo (Article 13)', () => {
  it('puts a supplied pack back to active at the same pharmacy within ten days', () => {
    expect(undo(supplied('2026-12-05T10:00:00Z'), HERE, now)).toEqual({ ok: true, pack })
  })

  it('EC-FMD-006 refuses an undo after ten days, from another pharmacy, or of a destroyed pack', () => {
    expect(undo(supplied('2026-12-02T09:59:00Z'), HERE, now)).toEqual({ ok: false, refusal: 'too_late' })
    expect(undo(supplied('2026-12-10T10:00:00Z', 'pharmacy-b'), HERE, now)).toEqual({ ok: false, refusal: 'other_location' })
    const destroyed: RegisteredPack = { ...pack, status: { state: 'inactive', reason: 'destroyed', at: '2026-12-11T10:00:00Z', location: HERE } }
    expect(undo(destroyed, HERE, now)).toEqual({ ok: false, refusal: 'destroyed' })
    expect(undo({ ...supplied('2026-12-11T10:00:00Z'), batchRecalled: true }, HERE, now)).toEqual({ ok: false, refusal: 'recalled' })
  })
})
