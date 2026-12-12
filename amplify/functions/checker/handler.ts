import type { EventBridgeHandler } from 'aws-lambda'
import { readNotice } from '../shared/archive'
import { emit, type EventMap } from '../shared/events'
import { readMedicineCodes } from '../shared/medicines'
import { review } from './review'

export const handler: EventBridgeHandler<'MatchHypothesis.v1', EventMap['MatchHypothesis.v1'], void> = async (event) => {
  const h = event.detail
  const [notice, med] = await Promise.all([readNotice(h.noticeHash), readMedicineCodes(h.medicineId)])
  if (!med) return // deleted since the match: nothing to alert
  const r = await review(notice, med, h)
  await emit('CheckedMatch.v1', [{ ...h, stance: r.stance, reason: r.reason, checkerModel: r.model }])
  console.log(JSON.stringify({ agent: 'checker', notice: h.noticeHash.slice(0, 12), stance: r.stance }))
}
