import type { EventBridgeHandler } from 'aws-lambda'
import { archiveNotice } from '../shared/archive'
import { canonicalJson } from '../shared/canonical'
import { emit } from '../shared/events'
import { EMA_DHPC_URL, isQualityDefect, parseEmaDhpc, type EmaDhpc } from '../shared/feeds/ema'
import { HEALTH_CANADA_URL, isDrugRecall, parseHcProducts, parseHealthCanada, type HcRecord } from '../shared/feeds/healthcanada'
import { OPENFDA_URL, parseOpenFda, type OpenFdaEnforcement } from '../shared/feeds/openfda'
import type { RecallNotice } from '../shared/notice'

/** What a feed hands the archive: the source exactly as hashed, and the parsed notice. */
interface Pulled {
  source: unknown
  notice: RecallNotice
}

/** Retries 5xx and 429 three times; anything else is the feed telling us no. */
async function get(url: string, timeoutMs = 20_000): Promise<Response> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: { 'user-agent': 'RecallCheck recall watcher' } })
    if (res.ok || res.status === 404 || (res.status < 500 && res.status !== 429)) return res
    await new Promise((r) => setTimeout(r, attempt * 2000))
  }
  throw new Error(`${new URL(url).host} unavailable after 3 attempts`)
}

const PAGE = 100
const yyyymmdd = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, '')

async function openFda(since: Date): Promise<Pulled[]> {
  const out: Pulled[] = []
  for (let skip = 0; skip < 1000; skip += PAGE) {
    const url = `${OPENFDA_URL}?search=report_date:[${yyyymmdd(since)}+TO+${yyyymmdd(new Date())}]&limit=${PAGE}&skip=${skip}&sort=report_date:desc`
    const res = await get(url)
    // openFDA answers 404 with "No matches found" when a window has no reports: that is zero, not an outage.
    if (res.status === 404) break
    if (!res.ok) throw new Error(`openFDA answered ${res.status}`)
    const page = ((await res.json()) as { results: OpenFdaEnforcement[] }).results
    out.push(...page.map((record) => ({ source: record, notice: parseOpenFda(record) })))
    if (page.length < PAGE) break
  }
  return out
}

async function healthCanada(since: Date): Promise<Pulled[]> {
  const res = await get(HEALTH_CANADA_URL, 60_000)
  if (!res.ok) throw new Error(`Health Canada answered ${res.status}`)
  const day = since.toISOString().slice(0, 10)
  const recent = ((await res.json()) as HcRecord[]).filter((r) => isDrugRecall(r) && r['Last updated'] >= day)
  const out: Pulled[] = []
  for (const record of recent) {
    // Only Health Canada's own recall pages are fetched, whatever the dataset's URL field says.
    if (new URL(record.URL).host !== 'recalls-rappels.canada.ca') continue
    const page = await get(record.URL).catch(() => null)
    if (!page?.ok) continue // not archived, so the next run tries again
    const products = parseHcProducts(await page.text())
    out.push({ source: { record, products }, notice: parseHealthCanada(record, products) })
  }
  return out
}

async function ema(since: Date): Promise<Pulled[]> {
  const res = await get(EMA_DHPC_URL, 60_000)
  if (!res.ok) throw new Error(`EMA answered ${res.status}`)
  const day = since.toISOString().slice(0, 10)
  return ((await res.json()) as { data: EmaDhpc[] }).data
    .filter(isQualityDefect)
    .map((record) => ({ source: record, notice: parseEmaDhpc(record) }))
    .filter((p) => p.notice.reportDate >= day)
}

const FEEDS = { US: openFda, CA: healthCanada, EU: ema } as const
type FeedMarket = keyof typeof FEEDS

export const handler: EventBridgeHandler<'Scheduled Event', unknown, { seen: number; added: number }> = async () => {
  const market = process.env.MARKET as FeedMarket
  if (!(market in FEEDS)) throw new Error(`No feed for market ${market}`)
  const since = new Date(Date.now() - Number(process.env.LOOKBACK_DAYS ?? '30') * 86_400_000)

  const pulled = await FEEDS[market](since)
  const added: string[] = []
  for (const { source, notice } of pulled) if (await archiveNotice(canonicalJson(source), notice)) added.push(notice.sourceHash)

  await emit('RecallNotice.v1', added.map((noticeHash) => ({ noticeHash, market, isNew: true })))
  // Counts only: no notice text and nothing about any user is logged.
  console.log(JSON.stringify({ agent: 'watcher', market, seen: pulled.length, added: added.length }))
  return { seen: pulled.length, added: added.length }
}
