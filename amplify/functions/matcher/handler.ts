import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, QueryCommand } from '@aws-sdk/lib-dynamodb'
import type { EventBridgeHandler } from 'aws-lambda'
import { readNotice } from '../shared/archive'
import { emit, type EventMap } from '../shared/events'
import { matchNotice, type SavedMedicine } from '../shared/match'
import type { RecallNotice } from '../shared/notice'

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}))

interface MedicineRow {
  id: string
  householdId: string
  market: SavedMedicine['market']
  codeSystem?: SavedMedicine['codeSystem']
  productCode?: string
  productKey?: string
  lot?: string
  name?: string
}

async function queryAll(index: string, key: string, value: string): Promise<MedicineRow[]> {
  const rows: MedicineRow[] = []
  let start: Record<string, unknown> | undefined
  do {
    const out = await db.send(
      new QueryCommand({
        TableName: process.env.MEDICINE_TABLE,
        IndexName: index,
        KeyConditionExpression: '#k = :v',
        ExpressionAttributeNames: { '#k': key },
        ExpressionAttributeValues: { ':v': value },
        ExclusiveStartKey: start,
      }),
    )
    rows.push(...((out.Items ?? []) as MedicineRow[]))
    start = out.LastEvaluatedKey
  } while (start)
  return rows
}

/** Candidates: medicines sharing a product key with the notice, plus code-less medicines in the market. */
export async function candidates(notice: RecallNotice): Promise<SavedMedicine[]> {
  const byId = new Map<string, MedicineRow>()
  for (const key of new Set(notice.products.map((p) => p.productKey))) {
    for (const row of await queryAll('byProductKey', 'productKey', key)) byId.set(row.id, row)
  }
  if (notice.ingredients.length) {
    for (const row of await queryAll('byMarket', 'market', notice.market)) if (!row.productCode) byId.set(row.id, row)
  }
  return [...byId.values()].map((r) => ({
    medicineId: r.id,
    householdId: r.householdId,
    market: r.market,
    codeSystem: r.codeSystem,
    productCode: r.productCode,
    lot: r.lot,
    name: r.name,
  }))
}

export const handler: EventBridgeHandler<'RecallNotice.v1', EventMap['RecallNotice.v1'], { matches: number }> = async (event) => {
  const notice = await readNotice(event.detail.noticeHash)
  const hypotheses = matchNotice(notice, await candidates(notice))
  await emit('MatchHypothesis.v1', hypotheses.map((h) => ({ ...h, market: notice.market })))
  console.log(JSON.stringify({ agent: 'matcher', notice: notice.sourceHash.slice(0, 12), matches: hypotheses.length }))
  return { matches: hypotheses.length }
}
