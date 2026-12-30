import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DeleteCommand, DynamoDBDocumentClient, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb'
import { CURRENT, PREVIOUS, type Release } from './releases'

/**
 * One record, beside the question counters: the ID of the release that was taken out of use. It names a
 * release, so deploying a new one makes the record stale and the new release is used.
 */
const Key = { pk: 'rollback' }
const TableName = () => process.env.LIMITS_TABLE

let db: DynamoDBDocumentClient | undefined
const client = () => (db ??= DynamoDBDocumentClient.from(new DynamoDBClient({})))

export const choose = (withdrawn: string | undefined): Release => (withdrawn === CURRENT.id ? PREVIOUS : CURRENT)

const readWithdrawn = async () =>
  (await client().send(new GetCommand({ TableName: TableName(), Key, ConsistentRead: true }))).Item?.releaseId as string | undefined

let cache: { at: number; release: Release } | undefined

/** The release in use, read at most once a minute. If it cannot be read, the last one known, or the current one. */
export async function activeRelease(read = readWithdrawn, now = Date.now()): Promise<Release> {
  if (cache && now - cache.at < 60_000) return cache.release
  try {
    cache = { at: now, release: choose(await read()) }
    return cache.release
  } catch (e) {
    console.error(JSON.stringify({ agent: 'ask', stage: 'release', error: (e as Error).name }))
    return cache?.release ?? CURRENT
  }
}

export async function withdraw(releaseId: string): Promise<void> {
  await client().send(new PutCommand({ TableName: TableName(), Item: { ...Key, releaseId, at: new Date().toISOString() } }))
  cache = undefined
}

export async function restore(): Promise<void> {
  await client().send(new DeleteCommand({ TableName: TableName(), Key }))
  cache = undefined
}
