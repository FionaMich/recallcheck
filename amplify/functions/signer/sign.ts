import { KMSClient, SignCommand } from '@aws-sdk/client-kms'
import { canonicalJson } from '../shared/canonical'
import { sha256Hex } from '../shared/hash'
import { base64url, derToP1363, type Receipt, type SignedReceipt } from '../shared/receipt'

const kms = new KMSClient({})

/** Signs canonicalJson(receipt) with the KMS ECC_NIST_P256 key. The private key never leaves KMS. */
export async function signReceipt(receipt: Receipt): Promise<SignedReceipt> {
  const bytes = new TextEncoder().encode(canonicalJson(receipt))
  const out = await kms.send(
    new SignCommand({ KeyId: process.env.SIGNING_KEY_ID, Message: bytes, MessageType: 'RAW', SigningAlgorithm: 'ECDSA_SHA_256' }),
  )
  if (!out.Signature) throw new Error('KMS returned no signature')
  return { receipt, receiptHash: sha256Hex(bytes), signature: base64url(derToP1363(out.Signature)), alg: 'ES256' }
}
