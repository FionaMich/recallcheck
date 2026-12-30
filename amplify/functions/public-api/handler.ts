import { GetPublicKeyCommand, KMSClient } from '@aws-sdk/client-kms'
import type { LambdaFunctionURLHandler, LambdaFunctionURLResult } from 'aws-lambda'
import { createPublicKey } from 'node:crypto'
import { readNotice } from '../shared/archive'
import { getReceipt } from '../shared/receipts'

const kms = new KMSClient({})
let jwksCache: string | undefined

function json(status: number, body: unknown, maxAge = 0): LambdaFunctionURLResult {
  return {
    statusCode: status,
    headers: {
      'content-type': 'application/json',
      'cache-control': maxAge ? `public, max-age=${maxAge}, immutable` : 'no-store',
      'x-content-type-options': 'nosniff',
    },
    body: JSON.stringify(body),
  }
}

async function jwks(): Promise<string> {
  if (jwksCache) return jwksCache
  const kid = process.env.SIGNING_KEY_ID!
  const out = await kms.send(new GetPublicKeyCommand({ KeyId: kid }))
  const jwk = createPublicKey({ key: Buffer.from(out.PublicKey!), format: 'der', type: 'spki' }).export({ format: 'jwk' })
  jwksCache = JSON.stringify({ keys: [{ ...jwk, kid, alg: 'ES256', use: 'sig' }] })
  return jwksCache
}

export const handler: LambdaFunctionURLHandler = async (event) => {
  if (event.requestContext.http.method !== 'GET') return json(405, { error: 'GET only' })
  const path = event.rawPath.replace(/\/+$/, '')

  if (path === '/jwks.json' || path === '/.well-known/jwks.json') return json(200, JSON.parse(await jwks()), 3600)

  const receipt = path.match(/^\/receipts\/([0-9a-f]{64})$/)
  if (receipt) {
    const r = await getReceipt(receipt[1]!)
    return r ? json(200, r, 86_400) : json(404, { error: 'No receipt with this hash' })
  }

  const notice = path.match(/^\/notices\/([0-9a-f]{64})$/)
  if (notice) {
    try {
      return json(200, await readNotice(notice[1]!), 86_400)
    } catch (e) {
      if ((e as { name?: string }).name === 'NoSuchKey') return json(404, { error: 'No notice with this hash' })
      throw e
    }
  }
  return json(404, { error: 'Not found' })
}
