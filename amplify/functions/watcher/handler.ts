import type { EventBridgeHandler } from 'aws-lambda'
import { archiveNotice } from '../shared/archive'
import { canonicalJson } from '../shared/canonical'
import { emit } from '../shared/events'
import { OPENFDA_URL, parseOpenFda, type OpenFdaEnforcement } from '../shared/feeds/openfda'

const PAGE = 100

function yyyymmdd(d: Date): string {
  return d.toISOString().slice(0, 10).replace(/-/g, '')
}

/** openFDA answers 404 with "No matches found" when a window has no reports: that is zero, not an outage. */
async function fetchPage(from: string, to: string, skip: number): Promise<OpenFdaEnforcement[]> {
  const url = `${OPENFDA_URL}?search=report_date:[${from}+TO+${to}]&limit=${PAGE}&skip=${skip}&sort=report_date:desc`
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) })
    if (res.status === 404) return []
    if (res.ok) return ((await res.json()) as { results: OpenFdaEnforcement[] }).results
    if (res.status < 500 && res.status !== 429) throw new Error(`openFDA answered ${res.status}`)
    await new Promise((r) => setTimeout(r, attempt * 2000))
  }
  throw new Error('openFDA unavailable after 3 attempts')
}

export const handler: EventBridgeHandler<'Scheduled Event', unknown, { seen: number; added: number }> = async () => {
  const days = Number(process.env.LOOKBACK_DAYS ?? '30')
  const to = yyyymmdd(new Date())
  const from = yyyymmdd(new Date(Date.now() - days * 86_400_000))

  let seen = 0
  const added: string[] = []
  for (let skip = 0; skip < 1000; skip += PAGE) {
    const page = await fetchPage(from, to, skip)
    for (const record of page) {
      seen++
      const notice = parseOpenFda(record)
      if (await archiveNotice(canonicalJson(record), notice)) added.push(notice.sourceHash)
    }
    if (page.length < PAGE) break
  }

  await emit('RecallNotice.v1', added.map((noticeHash) => ({ noticeHash, market: 'US' as const, isNew: true })))
  // Counts only: no notice text and nothing about any user is logged.
  console.log(JSON.stringify({ agent: 'watcher', market: 'US', seen, added: added.length }))
  return { seen, added: added.length }
}
