import { type ClientSchema, a, defineData } from '@aws-amplify/backend'
import { ask } from '../functions/ask/resource'

/**
 * AppSync serves "Ask the recalls". The models below are the tables from before households, medicines,
 * alerts and consents moved to the Amplify Gen 3 database (migrations/): kept, with owner-only rules,
 * so nothing saved in them is lost. No page or agent reads them.
 */
const schema = a
  .schema({
    Market: a.enum(['US', 'CA', 'AU', 'IE', 'EU']),
    CodeSystem: a.enum(['NDC', 'DIN', 'ARTG', 'GTIN']),
    Verdict: a.enum(['match', 'check_lot', 'name_candidate']),
    CheckerStance: a.enum(['agree', 'disagree', 'unsure', 'not_run']),
    MessageStatus: a.enum(['drafting', 'published', 'held_for_review']),

    Household: a
      .model({
        label: a.string(),
        market: a.ref('Market').required(),
        caregivers: a.string().array(),
        emailAlerts: a.boolean(),
      })
      .authorization((allow) => [allow.owner(), allow.ownersDefinedIn('caregivers').to(['read'])]),

    Medicine: a
      .model({
        householdId: a.id().required(),
        market: a.ref('Market').required(),
        codeSystem: a.ref('CodeSystem'),
        productCode: a.string(),
        /** Comparable form of the code (an 11-digit NDC's first 9 digits), computed by the client. */
        productKey: a.string(),
        lot: a.string(),
        name: a.string(),
        caregivers: a.string().array(),
      })
      .secondaryIndexes((index) => [
        index('productKey').name('byProductKey').queryField('medicinesByProductKey'),
        index('householdId').name('byHousehold').queryField('medicinesByHousehold'),
        index('market').name('byMarket').queryField('medicinesByMarket'),
      ])
      .authorization((allow) => [allow.owner(), allow.ownersDefinedIn('caregivers').to(['read', 'update'])]),

    Alert: a
      .model({
        householdId: a.id().required(),
        medicineId: a.id().required(),
        market: a.ref('Market').required(),
        noticeHash: a.string().required(),
        receiptHash: a.string().required(),
        noticeTitle: a.string(),
        noticeUrl: a.url(),
        verdict: a.ref('Verdict').required(),
        checkerStance: a.ref('CheckerStance').required(),
        checkerReason: a.string(),
        message: a.string(),
        messageStatus: a.ref('MessageStatus').required(),
        seenAt: a.datetime(),
        owner: a.string(),
        caregivers: a.string().array(),
      })
      .secondaryIndexes((index) => [index('householdId').name('alertsByHousehold').queryField('alertsByHousehold')])
      .authorization((allow) => [
        allow.owner().to(['read', 'update', 'delete']),
        allow.ownersDefinedIn('caregivers').to(['read']),
      ]),

    CaregiverConsent: a
      .model({
        householdId: a.id().required(),
        /** The caregiver's Cognito username (sub), entered by the owner from the caregiver's invite code. */
        caregiver: a.string().required(),
        grantedAt: a.datetime().required(),
        revokedAt: a.datetime(),
      })
      // The caregiver can read the consent and withdraw it by deleting it; the owner can revoke it.
      .authorization((allow) => [allow.owner(), allow.ownerDefinedIn('caregiver').to(['read', 'delete'])]),

    // "Ask the recalls". Public regulator notices only, so visitors need no account; the API key reaches
    // these two operations and no model or data table above.
    askRecalls: a
      .query()
      .arguments({ question: a.string().required(), market: a.string() })
      .returns(a.json())
      .handler(a.handler.function(ask))
      .authorization((allow) => [allow.publicApiKey()]),
    rateAnswer: a
      .mutation()
      .arguments({ id: a.string().required(), helpful: a.boolean().required() })
      .returns(a.boolean())
      .handler(a.handler.function(ask))
      .authorization((allow) => [allow.publicApiKey()]),
  })

export type Schema = ClientSchema<typeof schema>

export const data = defineData({
  schema,
  // The key covers judging and is renewed by any deploy.
  authorizationModes: { defaultAuthorizationMode: 'userPool', apiKeyAuthorizationMode: { expiresInDays: 365 } },
})
