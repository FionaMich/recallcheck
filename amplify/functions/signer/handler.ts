import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime'
import type { EventBridgeHandler } from 'aws-lambda'
import { Amplify } from 'aws-amplify'
import { generateClient } from 'aws-amplify/data'
import { env } from '$amplify/env/signer'
import type { Schema } from '../../data/resource'
import { readNotice } from '../shared/archive'
import { emit, type EventMap } from '../shared/events'
import { sha256Hex } from '../shared/hash'
import { putReceipt } from '../shared/receipts'
import type { Receipt } from '../shared/receipt'
import { signReceipt } from './sign'

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env)
Amplify.configure(resourceConfig, libraryOptions)
const client = generateClient<Schema>()

/** The same (notice, medicine) pair always gets the same alert ID, so retries and re-runs collapse. */
function alertIdFor(noticeHash: string, medicineId: string): string {
  const h = sha256Hex(`${noticeHash}:${medicineId}`)
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`
}

export const handler: EventBridgeHandler<'CheckedMatch.v1', EventMap['CheckedMatch.v1'], void> = async (event) => {
  const m = event.detail
  const alertId = alertIdFor(m.noticeHash, m.medicineId)
  // Idempotency: the alert ID is derived from the pair, so an existing alert means this pair is done.
  // Checked before signing, and AppSync refuses a second create with the same ID if two runs race.
  if ((await client.models.Alert.get({ id: alertId })).data) return

  const [notice, med] = await Promise.all([readNotice(m.noticeHash), client.models.Medicine.get({ id: m.medicineId })])
  if (!med.data) return

  const receipt: Receipt = {
    v: 1,
    alertRef: crypto.randomUUID(),
    market: notice.market,
    source: notice.source,
    noticeId: notice.sourceId,
    noticeHash: notice.sourceHash,
    noticeUrl: notice.url,
    product: med.data.codeSystem && med.data.productCode ? { system: med.data.codeSystem, code: med.data.productCode } : null,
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
  const created = await client.models.Alert.create({
    id: alertId,
    householdId: m.householdId,
    medicineId: m.medicineId,
    market: notice.market,
    noticeHash: notice.sourceHash,
    receiptHash: signed.receiptHash,
    noticeTitle: notice.title,
    noticeUrl: notice.url,
    verdict: m.verdict,
    checkerStance: m.stance,
    checkerReason: m.reason,
    messageStatus: held ? 'held_for_review' : 'drafting',
    owner: med.data.owner ?? undefined,
    caregivers: med.data.caregivers?.filter((c): c is string => !!c) ?? [],
  })
  if (created.errors?.length) {
    if (created.errors.some((e) => /conditional/i.test(e.message))) return // a racing run created it first
    throw new Error(`Alert create failed: ${created.errors.map((e) => e.message).join('; ')}`)
  }

  await emit('AlertSigned.v1', [{ alertId, receiptHash: signed.receiptHash, noticeHash: notice.sourceHash, market: notice.market }])
  console.log(JSON.stringify({ agent: 'signer', receipt: signed.receiptHash.slice(0, 12), held }))
}
