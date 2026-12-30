import { GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import type { IndexedPassage } from './search'
import { PASSAGE_VERSION } from './passage'

/**
 * The search index: one object per notice, `index/{hash}.json`, beside the notice archive. Vectors are
 * held in the function's memory and compared in code, which suits an archive of a few thousand notices
 * and costs nothing while idle.
 */
export interface IndexEntry extends IndexedPassage {
  model: string
  version: number
}

const s3 = new S3Client({})
const key = (hash: string) => `index/${hash}.json`
const bucket = () => process.env.NOTICE_BUCKET!

async function read(objectKey: string): Promise<IndexEntry> {
  const out = await s3.send(new GetObjectCommand({ Bucket: bucket(), Key: objectKey }))
  return JSON.parse(await out.Body!.transformToString()) as IndexEntry
}

/** True when this notice is already indexed with this model and passage wording. */
export async function isIndexed(hash: string, model: string): Promise<boolean> {
  try {
    const entry = await read(key(hash))
    return entry.model === model && entry.version === PASSAGE_VERSION
  } catch (e) {
    if ((e as { name?: string }).name === 'NoSuchKey') return false
    throw e
  }
}

export async function writeIndex(entry: IndexEntry): Promise<void> {
  await s3.send(
    new PutObjectCommand({ Bucket: bucket(), Key: key(entry.noticeHash), Body: JSON.stringify(entry), ContentType: 'application/json' }),
  )
}

/** A regulator that updates a notice publishes a new record: keep the newest of each. */
export function latest<T extends IndexedPassage>(entries: T[]): T[] {
  const newest = new Map<string, T>()
  for (const e of [...entries].sort((a, b) => a.reportDate.localeCompare(b.reportDate))) {
    newest.set(`${e.source}|${e.sourceId}|${e.title}`, e)
  }
  return [...newest.values()]
}

let cache: { at: number; entries: IndexEntry[] } | undefined
const loaded = new Map<string, IndexEntry>()

/** Lists the index at most every ten minutes and reads only the objects it has not seen. */
export async function loadIndex(maxAgeMs = 600_000): Promise<IndexEntry[]> {
  if (cache && Date.now() - cache.at < maxAgeMs) return cache.entries
  const keys: string[] = []
  let token: string | undefined
  do {
    const out = await s3.send(new ListObjectsV2Command({ Bucket: bucket(), Prefix: 'index/', ContinuationToken: token }))
    for (const o of out.Contents ?? []) if (o.Key) keys.push(`${o.Key}|${o.ETag}`)
    token = out.NextContinuationToken
  } while (token)

  const unseen = keys.filter((k) => !loaded.has(k))
  for (let i = 0; i < unseen.length; i += 25) {
    await Promise.all(unseen.slice(i, i + 25).map(async (k) => loaded.set(k, await read(k.split('|')[0]!))))
  }
  cache = { at: Date.now(), entries: latest(keys.map((k) => loaded.get(k)!)) }
  return cache.entries
}
