import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand } from '@aws-sdk/lib-dynamodb'

/** The fields of a saved medicine an agent may read: codes and lot, never who owns it. */
export interface MedicineCodes {
  id: string
  householdId: string
  codeSystem?: string
  productCode?: string
  lot?: string
  name?: string
}

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}))

export async function readMedicineCodes(id: string): Promise<MedicineCodes | null> {
  const out = await db.send(
    new GetCommand({
      TableName: process.env.MEDICINE_TABLE,
      Key: { id },
      ProjectionExpression: 'id, householdId, codeSystem, productCode, lot, #n',
      ExpressionAttributeNames: { '#n': 'name' },
    }),
  )
  return (out.Item as MedicineCodes | undefined) ?? null
}
