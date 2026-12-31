import type { EventBridgeHandler } from 'aws-lambda'
import { readNotice } from '../shared/archive'
import { allRows, database } from '../shared/database'
import { emit, type EventMap } from '../shared/events'
import { matchNotice, type SavedMedicine } from '../shared/match'
import type { RecallNotice } from '../shared/notice'

const COLUMNS = 'id, household_id, market, code_system, product_code, lot, name'

/** Candidates: medicines sharing a product key with the notice, plus code-less medicines in the market. */
export async function candidates(notice: RecallNotice): Promise<SavedMedicine[]> {
  const found = []
  const keys = [...new Set(notice.products.map((p) => p.productKey))]
  // In batches: the keys travel in the request's address, and one notice can name hundreds of packs.
  for (let i = 0; i < keys.length; i += 100) {
    const batch = keys.slice(i, i + 100)
    found.push(...(await allRows((from, to) => database().from('medicines').select(COLUMNS).in('product_key', batch).order('id').range(from, to))))
  }
  if (notice.ingredients.length) {
    found.push(...(await allRows((from, to) => database().from('medicines').select(COLUMNS).eq('market', notice.market).is('product_code', null).order('id').range(from, to))))
  }
  return [...new Map(found.map((r) => [r.id, r])).values()].map((r) => ({
    medicineId: r.id,
    householdId: r.household_id,
    market: r.market,
    codeSystem: r.code_system ?? undefined,
    productCode: r.product_code ?? undefined,
    lot: r.lot ?? undefined,
    name: r.name ?? undefined,
  }))
}

export const handler: EventBridgeHandler<'RecallNotice.v1', EventMap['RecallNotice.v1'], { matches: number }> = async (event) => {
  const notice = await readNotice(event.detail.noticeHash)
  const hypotheses = matchNotice(notice, await candidates(notice))
  await emit('MatchHypothesis.v1', hypotheses.map((h) => ({ ...h, market: notice.market })))
  console.log(JSON.stringify({ agent: 'matcher', notice: notice.sourceHash.slice(0, 12), matches: hypotheses.length }))
  return { matches: hypotheses.length }
}
