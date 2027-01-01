import { createClient } from '@aws-amplifygen3/backend-client-js'

/**
 * Sign-in and the signed-in person's own rows, on Amplify Gen 3. The address and the publishable key
 * are set when the site is built and are safe in a browser: row level security decides who sees what.
 */
const url = import.meta.env.AMPLIFY_BACKEND_URL
const key = import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY

export type Market = 'US' | 'CA' | 'AU' | 'IE' | 'EU'
export interface Household {
  id: string
  owner_id: string
  label: string | null
  market: Market
  email_alerts: boolean
}
/** One household shared with one caregiver. Revoked consents stay, so the owner can see who once had access. */
export interface Consent {
  id: string
  household_id: string
  caregiver_id: string
  granted_at: string
  revoked_at: string | null
}
export interface Medicine {
  id: string
  name: string | null
  product_code: string | null
  lot: string | null
}
export interface Alert {
  id: string
  household_id: string
  medicine_id: string
  notice_hash: string
  receipt_hash: string
  notice_title: string | null
  notice_url: string | null
  verdict: 'match' | 'check_lot' | 'name_candidate'
  message: string | null
  message_status: 'drafting' | 'published' | 'held_for_review'
  seen_at: string | null
}

export const backendConfigured = !!url && !!key

let client: ReturnType<typeof createClient> | undefined
export function backend() {
  return (client ??= createClient(url, key))
}

const SENTENCES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'That email and password do not match.',
  EMAIL_NOT_VERIFIED: 'Confirm your email first: we have sent you the link again.',
  PASSWORD_TOO_SHORT: 'Use at least 12 characters.',
  INVALID_TOKEN: 'That link has expired or was already used. Ask for a new one.',
  INVALID_CODE: 'That code is not right. Try the newest one.',
  INVALID_BACKUP_CODE: 'That backup code is not right, or was already used.',
  INVALID_PASSWORD: 'That is not your password.',
  ACCOUNT_TEMPORARILY_LOCKED: 'Too many wrong codes. Wait 15 minutes, then try again.',
  over_request_rate_limit: 'Too many tries. Wait a minute, then try again.',
}

/** What to tell the person; the raw message is for logs. */
export function sentence(error: { code?: string; status?: number }): string {
  if (error.status === 0) return 'We cannot reach the server. Check your connection and try again.'
  return SENTENCES[error.code ?? ''] ?? (error.status === 429 ? SENTENCES.over_request_rate_limit! : 'That did not work. Please try again.')
}
