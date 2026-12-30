/** Asks the live site's own API one question and prints which release answered: npx tsx scripts/ask-live.ts "question" */
import { readFileSync } from 'node:fs'

const { url, api_key } = JSON.parse(readFileSync(new URL('../amplify_outputs.json', import.meta.url), 'utf8')).data
const res = await fetch(url, {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-api-key': api_key },
  body: JSON.stringify({ query: 'query($q: String!) { askRecalls(question: $q) }', variables: { q: process.argv[2] ?? 'Which capsules had metal contamination?' } }),
})
const { data, errors } = (await res.json()) as { data?: { askRecalls: string }; errors?: { message: string }[] }
if (!data?.askRecalls) throw new Error(errors?.[0]?.message ?? `HTTP ${res.status}`)
let r = JSON.parse(data.askRecalls)
if (typeof r === 'string') r = JSON.parse(r)
console.log(`release ${r.meta.promptVersion}  ${r.outcome}  ${r.meta.ms} ms\n${r.sentences.map((s: { text: string }) => s.text).join(' ')}`)
