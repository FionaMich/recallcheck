import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { createHash } from 'node:crypto'

/**
 * A public endpoint that calls a model needs a ceiling on what it can spend. Two counters a day, one for
 * the caller and one for everyone. The caller is stored only as a hash of address and date, for two days.
 */
export type Take = (pk: string, limit: number) => Promise<boolean>

let db: DynamoDBDocumentClient | undefined

const take: Take = async (pk, limit) => {
  db ??= DynamoDBDocumentClient.from(new DynamoDBClient({}))
  try {
    await db.send(
      new UpdateCommand({
        TableName: process.env.LIMITS_TABLE,
        Key: { pk },
        UpdateExpression: 'ADD #n :one SET #ttl = :ttl',
        ConditionExpression: 'attribute_not_exists(#n) OR #n < :limit',
        ExpressionAttributeNames: { '#n': 'count', '#ttl': 'ttl' },
        ExpressionAttributeValues: { ':one': 1, ':limit': limit, ':ttl': Math.floor(Date.now() / 1000) + 172_800 },
      }),
    )
    return true
  } catch (e) {
    if ((e as { name?: string }).name === 'ConditionalCheckFailedException') return false
    throw e
  }
}

/** False when either allowance is spent, or when it cannot be checked: then no model is called. */
export async function withinAllowance(address: string, now = new Date(), counter: Take = take, kind: 'ask' | 'feedback' = 'ask'): Promise<boolean> {
  const day = now.toISOString().slice(0, 10)
  const caller = createHash('sha256').update(`${day}|${address}`).digest('hex').slice(0, 24)
  try {
    if (!(await counter(`caller#${kind}#${day}#${caller}`, Number(process.env.CALLER_DAILY_LIMIT ?? '30')))) return false
    return await counter(`all#${kind}#${day}`, Number(process.env.DAILY_LIMIT ?? '500'))
  } catch (e) {
    console.error(JSON.stringify({ agent: 'ask', stage: 'limit', error: (e as Error).name }))
    return false
  }
}
