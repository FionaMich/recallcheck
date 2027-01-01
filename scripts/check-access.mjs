// Who can see and change what in the Gen 3 database, tried through the Data API as an owner, a caregiver, a
// stranger and a signed-out visitor. Needs a backend: `aws amplifygen3 local run`, then
//   AMPLIFY_BACKEND_URL=http://localhost:3001 AMPLIFY_BACKEND_PUBLISHABLE_KEY=hpk_v1.local node scripts/check-access.mjs
// It makes its own test users and deletes them, and their rows with them. Never point it at production.
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { createServerAdmin } from '@aws-amplifygen3/auth-js/server'
import { createClient } from '@aws-amplifygen3/backend-client-js'

const url = process.env.AMPLIFY_BACKEND_URL
const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY
const signed = async () => ({ accessKeyId: 'local', secretAccessKey: 'local' }) // the local stack checks only that it is signed
const local = /^http:\/\/localhost(:\d+)?$/.test(url ?? '')
assert(local, 'Local stack only')
const admin = createServerAdmin({ baseUrl: `${url}/auth` })
const agent = createClient(url, { awsCredentialsProvider: signed })
const password = randomBytes(18).toString('base64')
const made = []

async function person(name) {
  const email = `access-${name}-${Date.now()}@example.com`
  const { data, error } = await admin.createUser({ email, password, name, data: { emailVerified: true } })
  assert.equal(error, null, `create ${name}: ${error?.message}`)
  made.push(data.user.id)
  const client = createClient(url, key)
  const signIn = await client.auth.signIn.email({ email, password })
  assert.equal(signIn.error, null, `sign in ${name}: ${signIn.error?.message}`)
  return Object.assign(client, { id: data.user.id })
}
const ok = async (what, query) => {
  const { data, error } = await query
  assert.equal(error, null, `${what}: ${error?.code} ${error?.message}`)
  console.log(`  allowed  ${what}`)
  return data
}
/** Refused outright, or nothing matched: either way no row came back or changed. */
const refused = async (what, query) => {
  const { data, error } = await query
  assert(error || data?.length === 0, `${what}: expected a refusal, got ${JSON.stringify(data)}`)
  console.log(`  refused  ${what}`)
}

try {
  const [owner, caregiver, stranger] = [await person('owner'), await person('caregiver'), await person('stranger')]
  const visitor = createClient(url, key)

  const home = await ok('owner creates a household', owner.from('households').insert({ label: 'Synthetic', market: 'US' }).select().single())
  const other = await ok('stranger creates their own', stranger.from('households').insert({ market: 'US' }).select().single())
  const pack = { household_id: home.id, market: 'US', code_system: 'NDC', product_code: '51991-817-01', product_key: '519910817' }
  const med = await ok('owner saves a pack', owner.from('medicines').insert(pack).select().single())
  await refused("stranger adds a pack to the owner's household", stranger.from('medicines').insert(pack).select())
  await refused('a pack in another market than its household', owner.from('medicines').insert({ ...pack, market: 'CA' }).select())
  await refused('a household owned by someone else', stranger.from('households').insert({ market: 'US', owner_id: owner.id }).select())

  const alert = {
    id: randomUUID(), household_id: home.id, owner_id: owner.id, market: 'US', medicine_id: med.id, notice_hash: 'n', receipt_hash: 'r',
    verdict: 'match', checker_stance: 'agree', message: 'Synthetic', message_status: 'published',
  }
  await ok('an agent writes an alert', agent.from('alerts').insert(alert).select())
  const again = await ok('the same alert twice is ignored', agent.from('alerts').upsert(alert, { onConflict: 'id', ignoreDuplicates: true }).select())
  assert.equal(again.length, 0)
  await refused('an owner writes an alert', owner.from('alerts').insert({ ...alert, id: randomUUID() }).select())
  await refused("an owner rewrites an alert's message", owner.from('alerts').update({ message: 'changed' }).eq('id', alert.id).select())
  assert.equal((await ok('owner marks it seen', owner.from('alerts').update({ seen_at: new Date().toISOString() }).eq('id', alert.id).select())).length, 1)

  const mine = { households: home.id, medicines: med.id, alerts: alert.id }
  for (const [who, client] of [['stranger', stranger], ['visitor', visitor], ['caregiver before consent', caregiver]])
    for (const [table, id] of Object.entries(mine)) await refused(`${who} reads ${table}`, client.from(table).select().eq('id', id))

  const consent = await ok('owner names a caregiver', owner.from('caregiver_consents').insert({ household_id: home.id, market: 'US', caregiver_id: caregiver.id }).select().single())
  await refused("stranger names a caregiver on the owner's household", stranger.from('caregiver_consents').insert({ household_id: home.id, market: 'US', caregiver_id: stranger.id }).select())
  for (const [table, id] of Object.entries(mine)) assert.equal((await ok(`caregiver reads ${table}`, caregiver.from(table).select().eq('id', id))).length, 1)
  assert.equal((await ok('caregiver corrects a lot', caregiver.from('medicines').update({ lot: 'PK1' }).eq('id', med.id).select())).length, 1)
  await refused('caregiver moves a pack to another household', caregiver.from('medicines').update({ household_id: other.id }).eq('id', med.id).select())
  await refused('caregiver deletes a pack', caregiver.from('medicines').delete().eq('id', med.id).select())
  await refused('caregiver deletes an alert', caregiver.from('alerts').delete().eq('id', alert.id).select())
  await refused('caregiver extends their own consent', caregiver.from('caregiver_consents').update({ revoked_at: null }).eq('id', consent.id).select())
  await ok('owner revokes', owner.from('caregiver_consents').update({ revoked_at: new Date().toISOString() }).eq('id', consent.id).select())
  for (const [table, id] of Object.entries(mine)) await refused(`caregiver after revocation reads ${table}`, caregiver.from(table).select().eq('id', id))

  // What "Delete my data" does, then the account itself.
  const second = await ok('owner saves a second household', owner.from('households').insert({ market: 'CA' }).select().single())
  await refused("stranger deletes the owner's households", stranger.from('households').delete().eq('owner_id', owner.id).select())
  await ok('owner deletes their households', owner.from('households').delete().eq('id', home.id).select())
  for (const [table, id] of Object.entries(mine)) assert.equal((await ok(`no ${table} left after it`, agent.from(table).select().eq('id', id))).length, 0)
  assert.equal((await ok('nor the consent', owner.from('caregiver_consents').select().eq('id', consent.id))).length, 0)

  await admin.deleteUser({ userId: made.shift() })
  assert.equal((await ok("deleting an account deletes its rows", agent.from('households').select().eq('id', second.id))).length, 0)
  console.log('Access rules hold.')
} finally {
  for (const userId of made) await admin.deleteUser({ userId })
}
