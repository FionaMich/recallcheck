import { createServerAdmin } from '@aws-amplifygen3/auth-js/server'
import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm'
import type { EventBridgeHandler } from 'aws-lambda'
import { database, rows } from '../shared/database'
import { alertEmail, skipEmail } from '../shared/email'
import type { EventMap } from '../shared/events'

const ssm = new SSMClient({})

/** The Resend key is set by a person in SSM; until then emails are skipped, never a failed deploy. */
async function resendKey(): Promise<string | undefined> {
  try {
    const out = await ssm.send(new GetParameterCommand({ Name: process.env.RESEND_KEY_PARAM, WithDecryption: true }))
    return out.Parameter?.Value
  } catch (e) {
    if ((e as { name?: string }).name === 'ParameterNotFound') return undefined
    throw e
  }
}

/** The owner's address, only once they have confirmed it from the email we sent. */
async function ownerEmail(id: string): Promise<string | undefined> {
  const admin = createServerAdmin({ baseUrl: `${process.env.AMPLIFY_BACKEND_URL}/auth` })
  const { data, error } = await admin.getUser({ id })
  if (error) throw new Error(`Could not look the owner up: ${error.code ?? error.status}`)
  return data?.user?.emailVerified ? data.user.email : undefined
}

// Logs carry the first 8 characters of the alert ID and an outcome: never an address or a medicine.
const log = (alertId: string, outcome: string) => console.log(JSON.stringify({ agent: 'notifier', alert: alertId.slice(0, 8), outcome }))

export const handler: EventBridgeHandler<'AlertPublished.v1', EventMap['AlertPublished.v1'], void> = async (event) => {
  const { alertId } = event.detail
  const alert = await rows(
    database()
      .from('alerts')
      .select('owner_id, household_id, message, message_status, notice_title, notice_hash, receipt_hash')
      .eq('id', alertId)
      .maybeSingle(),
  )
  const household = alert && (await rows(database().from('households').select('email_alerts').eq('id', alert.household_id).maybeSingle()))
  const skip = skipEmail(alert && { message: alert.message, messageStatus: alert.message_status, owner: alert.owner_id }, household?.email_alerts)
  if (skip || !alert) return log(alertId, skip ?? 'nothing_to_send')

  const key = await resendKey()
  if (!key) return log(alertId, 'not_configured')
  const to = await ownerEmail(alert.owner_id)
  if (!to) return log(alertId, 'no_verified_email')

  const site = process.env.SITE_URL!.replace(/\/+$/, '')
  const mail = alertEmail({
    title: alert.notice_title ?? 'A recall notice',
    message: alert.message,
    recallUrl: `${site}/recall/${alert.notice_hash}?receipt=${alert.receipt_hash}`,
    verifyUrl: `${site}/verify/${alert.receipt_hash}`,
  })
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      // A redelivered event sends nothing twice: Resend keeps this key for 24 hours.
      'Idempotency-Key': `alert-${alertId}`,
    },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], ...mail }),
  })
  if (!res.ok) throw new Error(`Resend answered ${res.status}`) // EventBridge retries, then the dead-letter queue
  log(alertId, 'sent')
}
