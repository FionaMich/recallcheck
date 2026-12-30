/**
 * Runs the real pipeline code offline against a real openFDA recall (D-0194-2027) and synthetic
 * saved medicines, one stage per run: npx tsx scripts/pipeline-demo.ts notice|match|write|sign.
 * No AWS account, no model: the Writer's model is replaced by two scripted drafts, and a local
 * P-256 key stands in for KMS. Used for the README screenshots and the demo video.
 */
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto'
import { canonicalJson } from '../amplify/functions/shared/canonical'
import { checkAlertText } from '../amplify/functions/shared/claimcheck'
import record from '../amplify/functions/shared/__fixtures__/openfda-D-0194-2027.json'
import { parseOpenFda, type OpenFdaEnforcement } from '../amplify/functions/shared/feeds/openfda'
import { sha256Hex } from '../amplify/functions/shared/hash'
import { matchMedicine, type SavedMedicine } from '../amplify/functions/shared/match'
import { base64url, derToP1363, fromBase64url, type Receipt } from '../amplify/functions/shared/receipt'
import { writeAlert } from '../amplify/functions/writer/graph'

const notice = parseOpenFda(record as OpenFdaEnforcement)
const stage = process.argv[2]

const synthetic = (id: string, over: Partial<SavedMedicine>, why: string) => ({ why, med: { medicineId: id, householdId: 'hh-synthetic-01', market: 'US' as const, codeSystem: 'NDC' as const, ...over } })
const medicines = [
  synthetic('med-a', { productCode: '51991-817-01', lot: 'PK25110035' }, 'same pack, same lot'),
  synthetic('med-b', { productCode: '51991-0817-01', lot: 'pk 2511 0035' }, 'same pack written as 11 digits, lot typed loosely (EC-MATCH-005)'),
  synthetic('med-c', { productCode: '51991-817-01' }, 'same pack, no lot saved (EC-MATCH-003)'),
  synthetic('med-d', { productCode: '51991-818-01', lot: 'PK25110035' }, 'another strength in the same family (EC-MATCH-001)'),
  synthetic('med-e', { productCode: '51991-817-01', lot: 'PK25110099' }, 'same pack, lot not in the notice (EC-MATCH-002)'),
  synthetic('med-f', { market: 'CA', codeSystem: 'DIN', productCode: '02042231' }, 'saved in Canada (EC-MATCH-004)'),
  synthetic('med-g', { codeSystem: undefined, name: 'propranolol 60 mg' }, 'no code saved, name only'),
]

const drafts = [
  'Your propranolol has been recalled. Stop taking it now: the capsules are contaminated with metal and must be returned by 12/20/2026 to {{pharmacy_name}}.',
  `Breckenridge Pharmaceutical has recalled Propranolol Hydrochloride 60 mg extended-release capsules (NDC 51991-817-01) because of a foreign substance: metal contamination identified as austenitic stainless steel. The lot you saved, PK25110035, is listed. Please speak to your pharmacist before your next dose.`,
]

function show(label: string, value: string) {
  console.log(`  ${label.padEnd(16)}${value}`)
}

if (stage === 'notice') {
  console.log('Watcher: parse and hash one openFDA enforcement record\n')
  show('recall number', notice.sourceId)
  show('firm', notice.firm)
  show('product', notice.title)
  show('class', notice.classification)
  show('status', notice.status)
  show('recalled NDC', notice.products.map((p) => p.code).join(', '))
  const related = notice.relatedProducts.map((p) => p.code)
  show('related only', `${related.slice(0, 3).join(', ')} and ${related.length - 3} more (other strengths and packs: never matched alone)`)
  show('lots', notice.lots.join(', '))
  show('ingredients', notice.ingredients.join(', '))
  show('notice hash', notice.sourceHash)
  const reordered = parseOpenFda(Object.fromEntries(Object.entries(record).reverse()) as OpenFdaEnforcement)
  console.log(`\n  Same record with its keys reversed hashes the same: ${reordered.sourceHash === notice.sourceHash ? 'Passed' : 'failed: 1'}`)
  console.log('  The archive key is the hash, so a notice seen twice is stored once.')
}

if (stage === 'match') {
  console.log(`Matcher: notice ${notice.sourceId} against 7 synthetic saved medicines (no model)\n`)
  for (const { med, why } of medicines) {
    const h = matchMedicine(notice, med)
    console.log(`  ${med.medicineId}  ${(h ? `${h.verdict} (${h.rule})` : 'no alert').padEnd(40)}${why}`)
  }
  console.log('\n  match: alert. check_lot: alert asking the person to check the box.')
  console.log('  name_candidate: the Checker model gives a second opinion and a person confirms.')
}

if (stage === 'write') {
  console.log('Writer: draft, check and redraft (scripted drafts stand in for Amazon Nova Lite)\n')
  let n = 0
  const out = await writeAlert(async () => drafts[Math.min(n++, drafts.length - 1)]!, notice, true)
  console.log('  Draft 1:')
  console.log(`    "${drafts[0]}"`.replace(/(.{1,110})(\s|$)/g, '$1\n    ').trimEnd())
  for (const v of checkAlertText(drafts[0]!, notice)) console.log(`    refused  ${v.rule.padEnd(24)}${v.detail}`)
  console.log('\n  Draft 2:')
  console.log(`    "${out.text}"`.replace(/(.{1,110})(\s|$)/g, '$1\n    ').trimEnd())
  console.log(`    ${out.violations.length === 0 ? 'Passed' : 'failed: ' + out.violations.length}  every claim found in the notice, pharmacist line present`)
  console.log(`\n  Published from the ${out.source} after ${out.attempts} drafts. After 3 failed drafts the notice's own words are used.`)
}

if (stage === 'sign') {
  console.log('Signer: hash the public receipt, sign it, verify it the way /verify/{hash} does in the browser\n')
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const receipt: Receipt = {
    v: 1,
    alertRef: randomUUID(),
    market: notice.market,
    source: notice.source,
    noticeId: notice.sourceId,
    noticeHash: notice.sourceHash,
    noticeUrl: notice.url,
    product: { system: 'NDC', code: '51991-817-01' },
    lotListed: true,
    verdict: 'match',
    rule: 'package_code_and_lot',
    checker: { stance: 'not_run', model: 'none' },
    issuedAt: new Date().toISOString(),
    kid: 'local-demo-key',
  }
  const body = canonicalJson(receipt)
  const receiptHash = sha256Hex(body)
  const signature = base64url(derToP1363(new Uint8Array(sign('sha256', Buffer.from(body), { key: privateKey, dsaEncoding: 'der' }))))
  console.log(`  receipt         ${body.slice(0, 96)}...`)
  console.log('  household, medicine, person: not in the receipt')
  console.log(`  receipt hash    ${receiptHash}`)
  console.log(`  signature       ${signature.slice(0, 64)}...  (ES256, 64 bytes r||s)`)
  const key = await crypto.subtle.importKey('jwk', publicKey.export({ format: 'jwk' }), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
  const verify = (text: string) => crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, new Uint8Array(fromBase64url(signature)), new TextEncoder().encode(text))
  console.log(`\n  WebCrypto verify, receipt as issued:        ${(await verify(body)) ? 'Passed' : 'failed: 1'}`)
  const tampered = canonicalJson({ ...receipt, lotListed: false })
  console.log(`  WebCrypto verify, one field changed:        ${(await verify(tampered)) ? 'accepted (wrong)' : 'refused, as it should be'}`)
  console.log('\n  In AWS the private key never leaves KMS; the public key is served at /.well-known/jwks.json.')
}
