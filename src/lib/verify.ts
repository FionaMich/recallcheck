import { canonicalJson } from '../../amplify/functions/shared/canonical'
import { fromBase64url, type SignedReceipt } from '../../amplify/functions/shared/receipt'

export interface Jwks {
  keys: (JsonWebKey & { kid?: string })[]
}

/** Each check the /verify page animates, in order. Any false stops the chain. */
export interface VerifyResult {
  hashMatches: boolean
  keyFound: boolean
  signatureValid: boolean
}

async function sha256Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Checks a receipt entirely in the browser: rebuild the signed bytes from the receipt itself, compare
 * their SHA-256 with the hash in the URL, then verify the ES256 signature with the public key named by
 * the receipt's kid. Nothing the server says about validity is trusted.
 */
export async function checkReceipt(signed: SignedReceipt, expectedHash: string, jwks: Jwks): Promise<VerifyResult> {
  const result: VerifyResult = { hashMatches: false, keyFound: false, signatureValid: false }
  const bytes = new TextEncoder().encode(canonicalJson(signed.receipt))
  result.hashMatches = (await sha256Hex(bytes)) === expectedHash.toLowerCase()
  if (!result.hashMatches) return result

  const jwk = jwks.keys.find((k) => k.kid === signed.receipt.kid)
  result.keyFound = !!jwk && jwk.kty === 'EC' && jwk.crv === 'P-256'
  if (!result.keyFound) return result

  const { kty, crv, x, y } = jwk!
  const key = await crypto.subtle.importKey('jwk', { kty, crv, x, y }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
  const signature = new Uint8Array(fromBase64url(signed.signature))
  result.signatureValid =
    signed.alg === 'ES256' &&
    signature.length === 64 &&
    (await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, signature, bytes))
  return result
}
