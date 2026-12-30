import { ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3'
import type { Context } from 'aws-lambda'
import { readNotice } from '../shared/archive'
import type { EventMap } from '../shared/events'
import { embed, EMBED_MODEL } from '../shared/rag/bedrock-models'
import { isIndexed, writeIndex } from '../shared/rag/index-store'
import { PASSAGE_VERSION, toPassage } from '../shared/rag/passage'

const s3 = new S3Client({})

/** True when the notice was embedded now; one already indexed costs nothing. */
async function index(noticeHash: string): Promise<boolean> {
  if (await isIndexed(noticeHash, EMBED_MODEL)) return false
  const passage = toPassage(await readNotice(noticeHash))
  const { vector, tokens } = await embed(passage.text)
  await writeIndex({ ...passage, vector, model: EMBED_MODEL, version: PASSAGE_VERSION })
  console.log(JSON.stringify({ agent: 'indexer', notice: noticeHash.slice(0, 8), tokens }))
  return true
}

async function backfill(context: Context) {
  let token: string | undefined
  let indexed = 0
  let seen = 0
  do {
    const page = await s3.send(new ListObjectsV2Command({ Bucket: process.env.NOTICE_BUCKET, Prefix: 'notice/', ContinuationToken: token }))
    for (const object of page.Contents ?? []) {
      // Stop cleanly near the timeout: running it again carries on where it left off.
      if (context.getRemainingTimeInMillis() < 15_000) return { seen, indexed, finished: false }
      const hash = object.Key?.match(/^notice\/([0-9a-f]{64})\.json$/)?.[1]
      if (!hash) continue
      seen++
      if (await index(hash)) indexed++
    }
    token = page.NextContinuationToken
  } while (token)
  return { seen, indexed, finished: true }
}

/**
 * Input: public notice text only. New notices arrive as RecallNotice.v1 (and the nightly Recall run
 * re-announces the last 30 days, so a miss is retried). `{"backfill": true}` indexes the whole archive.
 */
export const handler = async (event: { backfill?: boolean; detail?: EventMap['RecallNotice.v1'] }, context: Context) => {
  if (event.backfill) return backfill(context)
  if (event.detail) await index(event.detail.noticeHash)
}
