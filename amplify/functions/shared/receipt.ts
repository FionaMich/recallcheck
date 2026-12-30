import type { MatchHypothesis } from './match'
import type { RecallNotice } from './notice'

export type CheckerStance = 'agree' | 'disagree' | 'unsure' | 'not_run'

/**
 * The public alert receipt: what was matched, against which notice, and what the second model
 * thought. It carries no household, medicine or person, so publishing it reveals nothing about who
 * received the alert; the owner's private Alert row points to it by `receiptHash`.
 */
export interface Receipt {
  v: 1
  /** Random per alert, so two households alerted by one notice get different receipts. */
  alertRef: string
  market: RecallNotice['market']
  source: RecallNotice['source']
  noticeId: string
  noticeHash: string
  noticeUrl: string
  product: { system: string; code: string } | null
  lotListed: boolean
  verdict: MatchHypothesis['verdict']
  rule: MatchHypothesis['rule']
  checker: { stance: CheckerStance; model: string }
  issuedAt: string
  /** The KMS key that signs it; its public key is in /.well-known/jwks.json under this kid. */
  kid: string
}

export interface SignedReceipt {
  receipt: Receipt
  /** SHA-256 of canonicalJson(receipt), hex: the address of /verify/{hash}. */
  receiptHash: string
  /** ECDSA P-256 over canonicalJson(receipt), raw r||s (64 bytes), base64url: the form WebCrypto verifies. */
  signature: string
  alg: 'ES256'
}

/**
 * KMS returns ECDSA signatures DER-encoded; WebCrypto and JWS want the fixed 64-byte r||s form.
 */
export function derToP1363(der: Uint8Array, size = 32): Uint8Array {
  let i = 0
  if (der[i++] !== 0x30) throw new Error('DER: expected SEQUENCE')
  if (der[i]! & 0x80) i += (der[i]! & 0x7f) + 1
  else i += 1
  const readInt = (): Uint8Array => {
    if (der[i++] !== 0x02) throw new Error('DER: expected INTEGER')
    const len = der[i++]!
    let bytes = der.slice(i, i + len)
    i += len
    while (bytes.length > size && bytes[0] === 0) bytes = bytes.slice(1)
    if (bytes.length > size) throw new Error('DER: integer too long')
    const out = new Uint8Array(size)
    out.set(bytes, size - bytes.length)
    return out
  }
  const r = readInt()
  const s = readInt()
  const out = new Uint8Array(size * 2)
  out.set(r, 0)
  out.set(s, size)
  return out
}

export function base64url(bytes: Uint8Array): string {
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function fromBase64url(text: string): Uint8Array {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4)
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
}
