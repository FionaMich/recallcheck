import { describe, expect, it } from 'vitest'
import { canonicalJson } from '../../../amplify/functions/shared/canonical'
import { base64url, type Receipt, type SignedReceipt } from '../../../amplify/functions/shared/receipt'
import { checkReceipt } from '../verify'

const receipt: Receipt = {
  v: 1,
  alertRef: 'a1b2c3',
  market: 'US',
  source: 'openFDA',
  noticeId: 'D-0194-2027',
  noticeHash: '0'.repeat(64),
  noticeUrl: 'https://api.fda.gov/drug/enforcement.json',
  product: { system: 'NDC', code: '51991-817-01' },
  lotListed: true,
  verdict: 'match',
  rule: 'package_code_and_lot',
  checker: { stance: 'agree', model: 'test' },
  issuedAt: '2026-12-12T00:00:00.000Z',
  kid: 'test-key',
}

async function signed() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const bytes = new TextEncoder().encode(canonicalJson(receipt))
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, bytes))
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('')
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey)
  const s: SignedReceipt = { receipt, receiptHash: hash, signature: base64url(sig), alg: 'ES256' }
  return { s, hash, jwks: { keys: [{ ...jwk, kid: 'test-key' }] } }
}

describe('checkReceipt (browser verify)', () => {
  it('accepts a receipt signed by the published key', async () => {
    const { s, hash, jwks } = await signed()
    expect(await checkReceipt(s, hash, jwks)).toEqual({ hashMatches: true, keyFound: true, signatureValid: true })
  })

  it('EC-SIGN-001 refuses a receipt whose content was changed after signing', async () => {
    const { s, hash, jwks } = await signed()
    const tampered = { ...s, receipt: { ...s.receipt, lotListed: false } }
    expect((await checkReceipt(tampered, hash, jwks)).hashMatches).toBe(false)
  })

  it('EC-SIGN-002 refuses a signature from a key that is not published', async () => {
    const { s, hash } = await signed()
    const other = await signed()
    expect(await checkReceipt(s, hash, other.jwks)).toEqual({ hashMatches: true, keyFound: true, signatureValid: false })
  })

  it('refuses a receipt naming an unknown kid', async () => {
    const { s, hash } = await signed()
    expect((await checkReceipt(s, hash, { keys: [] })).keyFound).toBe(false)
  })
})
