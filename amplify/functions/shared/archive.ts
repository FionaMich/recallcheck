import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import type { RecallNotice } from './notice'

/**
 * The notice archive: a versioned, private S3 bucket keyed by notice hash. `source/{hash}.json`
 * holds the regulator's record byte for byte; `notice/{hash}.json` holds the parsed RecallNotice.
 * Objects are written once: a hash names its content, so a second write would be identical.
 */
const s3 = new S3Client({})

function bucket(): string {
  const b = process.env.NOTICE_BUCKET
  if (!b) throw new Error('NOTICE_BUCKET is not set')
  return b
}

/** Returns false when the notice was already archived (the same hash was seen before). */
export async function archiveNotice(sourceJson: string, notice: RecallNotice): Promise<boolean> {
  try {
    await s3.send(
      new PutObjectCommand({
        Bucket: bucket(),
        Key: `source/${notice.sourceHash}.json`,
        Body: sourceJson,
        ContentType: 'application/json',
        IfNoneMatch: '*',
      }),
    )
  } catch (e) {
    if ((e as { name?: string }).name === 'PreconditionFailed') return false
    throw e
  }
  await s3.send(
    new PutObjectCommand({
      Bucket: bucket(),
      Key: `notice/${notice.sourceHash}.json`,
      Body: JSON.stringify(notice),
      ContentType: 'application/json',
    }),
  )
  return true
}

export async function readNotice(hash: string): Promise<RecallNotice> {
  if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error('readNotice: not a SHA-256 hash')
  const out = await s3.send(new GetObjectCommand({ Bucket: bucket(), Key: `notice/${hash}.json` }))
  return JSON.parse(await out.Body!.transformToString()) as RecallNotice
}
