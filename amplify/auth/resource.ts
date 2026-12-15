import { defineAuth } from '@aws-amplify/backend'

/**
 * Email sign-in with optional authenticator-app MFA. Caregivers are ordinary accounts: a household
 * owner grants one access by adding them to the household's `caregivers` list, after the caregiver
 * has accepted (CaregiverConsent in the data schema). Nobody signs in on another person's behalf.
 */
export const auth = defineAuth({
  loginWith: { email: true },
  multifactor: { mode: 'OPTIONAL', totp: true },
  accountRecovery: 'EMAIL_ONLY',
})
