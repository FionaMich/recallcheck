/**
 * Saves one synthetic household per live market into a real account, each watching a pack named in a
 * real, current recall, then re-runs the pipeline so the alerts, receipts and emails are produced
 * by the deployed agents: AWS_PROFILE=recallcheck npx tsx scripts/seed-live.ts <email of a signed-up account>
 *
 * The recalls are official records: openFDA D-0194-2027 (US), Health Canada RA-83036 (Canada) and
 * EMA's quality-defect letter on Caelyx (EU). The households, nicknames and lots saved are synthetic.
 * IDs are derived from the account and market, so running it twice changes nothing.
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createServerAdmin } from '../amplify/functions/node_modules/@aws-amplifygen3/auth-js/dist/server.mjs'
import { database, rows } from '../amplify/functions/shared/database'

const aws = (...args: string[]) => execFileSync('aws', [...args, '--region', 'eu-north-1'], { encoding: 'utf8' }).trim()

const SEED = [
  { market: 'US', label: 'Synthetic: US household', medicine: { name: 'Propranolol HCl 60 mg ER', code_system: 'NDC', product_code: '51991-817-01', product_key: '519910817', lot: 'PK25110035' } },
  { market: 'CA', label: 'Synthetic: Canada household', medicine: { name: 'Teva-5 ASA 400 mg', code_system: 'DIN', product_code: '02171929', product_key: '02171929', lot: '100063034' } },
  { market: 'EU', label: 'Synthetic: EU household', medicine: { name: 'Caelyx 2 mg/ml' } },
] as const

const email = process.argv[2]
if (!email || !/^[^@\s]+@[^@\s]+$/.test(email)) throw new Error('Usage: npx tsx scripts/seed-live.ts <email of a signed-up account>')

process.env.AWS_REGION ??= 'eu-north-1'
process.env.AMPLIFY_BACKEND_URL ??= aws('amplifygen3', 'backend', 'info', '--app', 'recallcheck', '--env', 'production', '--query', 'BackendUrl', '--output', 'text')

const admin = createServerAdmin({ baseUrl: `${process.env.AMPLIFY_BACKEND_URL}/auth` })
const { data, error } = await admin.listUsers({ search: { field: 'email', value: email } })
if (error) throw new Error(`Could not look the account up: ${error.code ?? error.status}`)
const owner = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase())
if (!owner) throw new Error('No account with that email has signed up on the site yet.')

/** A stable UUID-shaped ID from the account and what it names. */
const id = (...parts: string[]) => createHash('sha256').update(parts.join('|')).digest('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*/, '$1-$2-$3-$4-$5')

for (const { market, label, medicine } of SEED) {
  const household_id = id(owner.id, market, 'household')
  await rows(database().from('households').upsert({ id: household_id, owner_id: owner.id, label, market }))
  await rows(database().from('medicines').upsert({ id: id(owner.id, market, 'medicine'), household_id, owner_id: owner.id, market, ...medicine }))
  console.log(`${market}  household ${household_id.slice(0, 8)}  watching ${medicine.name}`)
}

const recall = aws('lambda', 'list-functions', '--query', "Functions[?contains(FunctionName, 'recalllambda')].FunctionName | [0]", '--output', 'text')
if (recall === 'None') throw new Error('No Recall function deployed')
aws('lambda', 'invoke', '--function-name', recall, '--cli-binary-format', 'raw-in-base64-out', '--payload', '{}', '/dev/null')
console.log('Recall re-run started: alerts appear in the app as the agents finish.')
