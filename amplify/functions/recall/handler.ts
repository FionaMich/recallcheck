import { ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3'
import type { EventBridgeHandler } from 'aws-lambda'
import { readNotice } from '../shared/archive'
import { emit } from '../shared/events'

const s3 = new S3Client({})

/**
 * Re-announces every notice archived in the look-back window with isNew false. The Matcher runs
 * again; the Signer skips pairs that already have an alert, so only newly saved medicines alert.
 */
export const handler: EventBridgeHandler<'Scheduled Event', unknown, { notices: number }> = async () => {
  const since = Date.now() - Number(process.env.LOOKBACK_DAYS ?? '30') * 86_400_000
  const hashes: string[] = []
  let token: string | undefined
  do {
    const out = await s3.send(new ListObjectsV2Command({ Bucket: process.env.NOTICE_BUCKET, Prefix: 'notice/', ContinuationToken: token }))
    for (const o of out.Contents ?? []) {
      if (o.Key && o.LastModified && o.LastModified.getTime() >= since) hashes.push(o.Key.slice(7, 71))
    }
    token = out.NextContinuationToken
  } while (token)

  const details = await Promise.all(hashes.map(async (noticeHash) => ({ noticeHash, market: (await readNotice(noticeHash)).market, isNew: false })))
  await emit('RecallNotice.v1', details)
  console.log(JSON.stringify({ agent: 'recall', notices: details.length }))
  return { notices: details.length }
}
