import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb'
import type { SignedReceipt } from './receipt'

/**
 * Receipts table (custom CDK, not AppSync): partition key `pk`.
 * - `receipt#{receiptHash}`: the public signed receipt, written once.
 */
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}))
const table = (): string => {
  const t = process.env.RECEIPTS_TABLE
  if (!t) throw new Error('RECEIPTS_TABLE is not set')
  return t
}

export async function putReceipt(r: SignedReceipt): Promise<void> {
  await db.send(
    new PutCommand({
      TableName: table(),
      Item: { pk: `receipt#${r.receiptHash}`, ...r },
      ConditionExpression: 'attribute_not_exists(pk)',
    }),
  )
}

export async function getReceipt(hash: string): Promise<SignedReceipt | null> {
  if (!/^[0-9a-f]{64}$/.test(hash)) return null
  const out = await db.send(new GetCommand({ TableName: table(), Key: { pk: `receipt#${hash}` } }))
  if (!out.Item) return null
  const { receipt, receiptHash, signature, alg } = out.Item as SignedReceipt
  return { receipt, receiptHash, signature, alg }
}
