import type { EventBridgeHandler } from 'aws-lambda'
import { readNotice } from '../shared/archive'
import { database, rows } from '../shared/database'
import { chatModel, MODELS } from '../shared/bedrock'
import { emit, type EventMap } from '../shared/events'
import { checkAlertText } from '../shared/claimcheck'
import { templateAlert, writeAlert, type Drafter } from './graph'

/** Call card: docs/ai-governance/model-calls/writer.md. Input: public notice text only. */
const bedrockDrafter: Drafter = async (prompt) => {
  const msg = await chatModel(MODELS.writer).invoke(prompt)
  return typeof msg.content === 'string' ? msg.content : msg.content.map((c) => ('text' in c ? c.text : '')).join('')
}

export const handler: EventBridgeHandler<'AlertSigned.v1', EventMap['AlertSigned.v1'], void> = async (event) => {
  const { alertId, noticeHash } = event.detail
  const alert = await rows(database().from('alerts').select('verdict, message, message_status').eq('id', alertId).maybeSingle())
  if (!alert || alert.message) return // gone, or already written (a redelivered event)

  const notice = await readNotice(noticeHash)
  const written = await writeAlert(bedrockDrafter, notice, alert.verdict === 'match').catch(async (e) => {
    // Model unavailable: the template alone, still checked.
    console.error(JSON.stringify({ agent: 'writer', error: (e as Error).name }))
    const text = templateAlert(notice, alert.verdict === 'match')
    return { text, source: 'template' as const, attempts: 0, violations: checkAlertText(text, notice) }
  })

  const publishable = written.violations.length === 0 && alert.message_status !== 'held_for_review'
  await rows(
    database()
      .from('alerts')
      .update({ message: written.text, message_status: publishable ? 'published' : 'held_for_review' })
      .eq('id', alertId),
  )
  console.log(JSON.stringify({ agent: 'writer', alert: alertId.slice(0, 8), source: written.source, attempts: written.attempts, publishable }))
  if (publishable) await emit('AlertPublished.v1', [{ alertId }])
}
