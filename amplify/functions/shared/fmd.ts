/**
 * EU Falsified Medicines Directive pack checks, as a national medicines verification system applies
 * them (Delegated Regulation (EU) 2016/161). Pure rules, shared by the in-browser demo and the mock
 * Irish Medicines Verification System, so both answer a scan the same way.
 */

/** The reasons a pharmacy decommissions a pack: handed to a patient, or destroyed. */
export type DecommissionReason = 'supplied' | 'destroyed'

export type PackStatus = { state: 'active' } | { state: 'inactive'; reason: DecommissionReason; at: string; location: string }

/** A pack the manufacturer uploaded. `expiry` is YYYY-MM-DD, or YYYY-MM for the end of that month. */
export interface RegisteredPack {
  gtin: string
  serial: string
  lot: string
  expiry: string
  batchRecalled: boolean
  status: PackStatus
}

/** What the barcode says. */
export interface PackCode {
  gtin: string
  serial: string
  lot?: string
  expiry?: string
}

/** What the repository found: the pack, or which part of the code it does not know. */
export type Lookup = RegisteredPack | 'unknown_product' | 'unknown_pack'

/** An alert means the pack may be falsified: it must not be supplied, and the system logs it. */
export type FmdAlert = 'unknown_product' | 'unknown_pack' | 'lot_mismatch' | 'expiry_mismatch'

export type Verification =
  | { result: 'active' }
  | { result: 'alert'; alert: FmdAlert }
  | { result: 'inactive'; reason: DecommissionReason; at: string; sameLocation: boolean }
  | { result: 'recalled' }
  | { result: 'expired' }

export type Refusal = 'alert' | 'already_inactive' | 'recalled' | 'expired' | 'not_inactive' | 'other_location' | 'too_late' | 'destroyed'

export type Outcome = { ok: true; pack: RegisteredPack } | { ok: false; refusal: Refusal }

/** Article 13: a decommissioned pack may be put back only by the same pharmacy within ten days. */
export const UNDO_WINDOW_HOURS = 240

/** The last day the pack may be used: the day printed, or the end of the month when the day is 00. */
export function isExpired(expiry: string, now: Date): boolean {
  const [y, m, d] = expiry.split('-').map(Number) as [number, number, number?]
  const lastDay = d ?? new Date(Date.UTC(y, m, 0)).getUTCDate()
  return now.toISOString().slice(0, 10) > `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
}

export function verify(found: Lookup, code: PackCode, location: string, now: Date): Verification {
  if (typeof found === 'string') return { result: 'alert', alert: found }
  if (code.lot !== undefined && code.lot !== found.lot) return { result: 'alert', alert: 'lot_mismatch' }
  if (code.expiry !== undefined && code.expiry !== found.expiry) return { result: 'alert', alert: 'expiry_mismatch' }
  if (found.status.state === 'inactive') {
    const { reason, at } = found.status
    return { result: 'inactive', reason, at, sameLocation: found.status.location === location }
  }
  if (found.batchRecalled) return { result: 'recalled' }
  if (isExpired(found.expiry, now)) return { result: 'expired' }
  return { result: 'active' }
}

/** Supply needs an active pack; a recalled or expired one may only be destroyed. */
export function decommission(found: Lookup, code: PackCode, reason: DecommissionReason, location: string, now: Date): Outcome {
  const v = verify(found, code, location, now)
  if (v.result === 'alert') return { ok: false, refusal: 'alert' }
  if (v.result === 'inactive') return { ok: false, refusal: 'already_inactive' }
  if (reason === 'supplied' && v.result !== 'active') return { ok: false, refusal: v.result }
  const pack = found as RegisteredPack
  return { ok: true, pack: { ...pack, status: { state: 'inactive', reason, at: now.toISOString(), location } } }
}

/** Puts a supplied pack back to active: same pharmacy, within ten days, not destroyed, recalled or expired. */
export function undo(found: Lookup, location: string, now: Date): Outcome {
  if (typeof found === 'string') return { ok: false, refusal: 'alert' }
  const s = found.status
  if (s.state !== 'inactive') return { ok: false, refusal: 'not_inactive' }
  if (s.reason === 'destroyed') return { ok: false, refusal: 'destroyed' }
  if (s.location !== location) return { ok: false, refusal: 'other_location' }
  if (now.getTime() - Date.parse(s.at) > UNDO_WINDOW_HOURS * 3_600_000) return { ok: false, refusal: 'too_late' }
  if (found.batchRecalled) return { ok: false, refusal: 'recalled' }
  if (isExpired(found.expiry, now)) return { ok: false, refusal: 'expired' }
  return { ok: true, pack: { ...found, status: { state: 'active' } } }
}
