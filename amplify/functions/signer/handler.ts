import type { EventBridgeHandler } from 'aws-lambda'
import { readNotice } from '../shared/archive'
import { database, rows } from '../shared/database'
import { emit, type EventMap } from '../shared/events'
import { sha256Hex } from '../shared/hash'
import { putReceipt } from '../shared/receipts'
import type { Receipt } from '../shared/receipt'
import { signReceipt } from './sign'

/** The same (notice, medicine) pair always gets the same alert ID, so retries and re-runs collapse. */
function alertIdFor(noticeHash: string, medicineId: string): string {
  const h = sha256Hex(`${noticeHash}:${medicineId}`)
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`
}

export const handler: EventBridgeHandler<'CheckedMatch.v1', EventMap['CheckedMatch.v1'], void> = async (event) => {
  const m = event.detail
  const alertId = alertIdFor(m.noticeHash, m.medicineId)
  // Idempotency: the alert ID is derived from the pair, so an existing alert means this pair is done.
  // Checked before signing, and the primary key refuses a second create if two runs race.
  if (await rows(database().from('alerts').select('id').eq('id', alertId).maybeSingle())) return

  const [notice, med] = await Promise.all([
    readNotice(m.noticeHash),
    rows(database().from('medicines').select('household_id, owner_id, market, code_system, product_code').eq('id', m.medicineId).maybeSingle()),
  ])
  if (!med) return

  const receipt: Receipt = {
    v: 1,
    alertRef: crypto.randomUUID(),
    market: notice.market,
    source: notice.source,
    noticeId: notice.sourceId,
    noticeHash: notice.sourceHash,
    noticeUrl: notice.url,
    product: med.code_system && med.product_code ? { system: med.code_system, code: med.product_code } : null,
    lotListed: notice.lots.length > 0,
    verdict: m.verdict,
    rule: m.rule,
    checker: { stance: m.stance, model: m.checkerModel },
    issuedAt: new Date().toISOString(),
    kid: process.env.SIGNING_KEY_ID!,
  }
  const signed = await signReceipt(receipt)
  await putReceipt(signed)

  // A checker disagreement or a name-only match holds the message for a person to review.
  const held = m.stance === 'disagree' || m.verdict === 'name_candidate'
  // With ignoreDuplicates a racing run that created it first leaves nothing to insert, and nothing is returned.
  const created = await rows(
    database()
      .from('alerts')
      .upsert(
        {
          id: alertId,
          household_id: med.household_id,
          owner_id: med.owner_id,
          market: med.market,
          medicine_id: m.medicineId,
          notice_hash: notice.sourceHash,
          receipt_hash: signed.receiptHash,
          notice_title: notice.title,
          notice_url: notice.url,
          verdict: m.verdict,
          checker_stance: m.stance,
          checker_reason: m.reason,
          message_status: held ? 'held_for_review' : 'drafting',
        },
        { onConflict: 'id', ignoreDuplicates: true },
      )
      .select('id'),
  )
  if (!created?.length) return

  await emit('AlertSigned.v1', [{ alertId, receiptHash: signed.receiptHash, noticeHash: notice.sourceHash, market: notice.market }])
  console.log(JSON.stringify({ agent: 'signer', receipt: signed.receiptHash.slice(0, 12), held }))
}
