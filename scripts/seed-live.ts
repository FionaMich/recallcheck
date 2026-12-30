/**
 * Saves one synthetic household per live market into a real account, each watching a pack named in a
 * real, current recall, then re-runs the pipeline so the alerts, receipts and emails are produced
 * by the deployed agents: npx tsx scripts/seed-live.ts <email of an account that has signed up>
 *
 * The recalls are official records: openFDA D-0194-2027 (US), Health Canada RA-83036 (Canada) and
 * EMA's quality-defect letter on Caelyx (EU). The households, nicknames and lots saved are synthetic.
 * IDs are derived from the account and market, so running it twice changes nothing.
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

const PROFILE = process.env.PROFILE ?? 'recallcheck'
const aws = (...args: string[]) => execFileSync('aws', [...args, '--profile', PROFILE, '--region', 'eu-north-1', '--output', 'json'], { encoding: 'utf8' })

const SEED = [
  { market: 'US', label: 'Synthetic: US household', medicine: { name: 'Propranolol HCl 60 mg ER', codeSystem: 'NDC', productCode: '51991-817-01', productKey: '519910817', lot: 'PK25110035' } },
  { market: 'CA', label: 'Synthetic: Canada household', medicine: { name: 'Teva-5 ASA 400 mg', codeSystem: 'DIN', productCode: '02171929', productKey: '02171929', lot: '100063034' } },
  { market: 'EU', label: 'Synthetic: EU household', medicine: { name: 'Caelyx 2 mg/ml' } },
] as const

const email = process.argv[2]
if (!email || !/^[^@\s]+@[^@\s]+$/.test(email)) throw new Error('Usage: npx tsx scripts/seed-live.ts <email of a signed-up account>')

const outputs = JSON.parse(readFileSync('amplify_outputs.json', 'utf8')) as { auth: { user_pool_id: string } }
const users = JSON.parse(aws('cognito-idp', 'list-users', '--user-pool-id', outputs.auth.user_pool_id, '--filter', `email = "${email}"`)) as {
  Users: { Username: string; Attributes: { Name: string; Value: string }[] }[]
}
const user = users.Users[0]
if (!user) throw new Error('No account with that email has signed up on the site yet.')
const sub = user.Attributes.find((a) => a.Name === 'sub')!.Value
const owner = `${sub}::${user.Username}`

const tables = (JSON.parse(aws('dynamodb', 'list-tables')) as { TableNames: string[] }).TableNames
const table = (model: string) => {
  const found = tables.filter((t) => t.startsWith(`${model}-`))
  if (found.length !== 1) throw new Error(`Expected one ${model} table, found ${found.length}`)
  return found[0]!
}

/** A stable UUID-shaped ID from the account and what it names. */
const id = (...parts: string[]) => createHash('sha256').update(parts.join('|')).digest('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*/, '$1-$2-$3-$4-$5')
const attr = (v: string | boolean) => (typeof v === 'boolean' ? { BOOL: v } : { S: v })
const put = (tableName: string, item: Record<string, string | boolean>) =>
  aws('dynamodb', 'put-item', '--table-name', tableName, '--item', JSON.stringify(Object.fromEntries(Object.entries(item).map(([k, v]) => [k, attr(v)]))))

const now = new Date().toISOString()
for (const s of SEED) {
  const householdId = id(sub, s.market, 'household')
  put(table('Household'), { id: householdId, __typename: 'Household', owner, label: s.label, market: s.market, emailAlerts: true, createdAt: now, updatedAt: now })
  const medicineId = id(sub, s.market, 'medicine')
  put(table('Medicine'), { id: medicineId, __typename: 'Medicine', owner, householdId, market: s.market, ...s.medicine, createdAt: now, updatedAt: now })
  console.log(`${s.market}  household ${householdId.slice(0, 8)}  watching ${s.medicine.name}`)
}

const recall = (JSON.parse(aws('lambda', 'list-functions')) as { Functions: { FunctionName: string }[] }).Functions.find((f) => f.FunctionName.includes('recalllambda'))
if (!recall) throw new Error('No Recall function deployed')
aws('lambda', 'invoke', '--function-name', recall.FunctionName, '--cli-binary-format', 'raw-in-base64-out', '--payload', '{}', '/dev/null')
console.log('Recall re-run started: alerts appear in the app as the agents finish.')
