import { CognitoIdentityProviderClient, AdminGetUserCommand } from '@aws-sdk/client-cognito-identity-provider'
import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm'
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime'
import type { EventBridgeHandler } from 'aws-lambda'
import { Amplify } from 'aws-amplify'
import { generateClient } from 'aws-amplify/data'
import { env } from '$amplify/env/notifier'
import type { Schema } from '../../data/resource'
import { alertEmail, skipEmail } from '../shared/email'
import type { EventMap } from '../shared/events'

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env)
Amplify.configure(resourceConfig, libraryOptions)
const client = generateClient<Schema>()
const ssm = new SSMClient({})
const cognito = new CognitoIdentityProviderClient({})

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

/** Amplify stores the owner as "sub::username"; Cognito looks the person up by username. */
async function ownerEmail(owner: string): Promise<string | undefined> {
  const username = owner.includes('::') ? owner.split('::')[1]! : owner
  const out = await cognito.send(new AdminGetUserCommand({ UserPoolId: process.env.USER_POOL_ID, Username: username }))
  const attr = (name: string) => out.UserAttributes?.find((a) => a.Name === name)?.Value
  return attr('email_verified') === 'true' ? attr('email') : undefined
}

// Logs carry the first 8 characters of the alert ID and an outcome: never an address or a medicine.
const log = (alertId: string, outcome: string) => console.log(JSON.stringify({ agent: 'notifier', alert: alertId.slice(0, 8), outcome }))

export const handler: EventBridgeHandler<'AlertPublished.v1', EventMap['AlertPublished.v1'], void> = async (event) => {
  const { alertId } = event.detail
  const alert = (await client.models.Alert.get({ id: alertId })).data
  const household = alert && (await client.models.Household.get({ id: alert.householdId })).data
  const skip = skipEmail(alert, household?.emailAlerts)
  if (skip || !alert?.owner || !alert.message) return log(alertId, skip ?? 'nothing_to_send')

  const key = await resendKey()
  if (!key) return log(alertId, 'not_configured')
  const to = await ownerEmail(alert.owner)
  if (!to) return log(alertId, 'no_verified_email')

  const site = process.env.SITE_URL!.replace(/\/+$/, '')
  const mail = alertEmail({
    title: alert.noticeTitle ?? 'A recall notice',
    message: alert.message,
    recallUrl: `${site}/recall/${alert.noticeHash}?receipt=${alert.receiptHash}`,
    verifyUrl: `${site}/verify/${alert.receiptHash}`,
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
