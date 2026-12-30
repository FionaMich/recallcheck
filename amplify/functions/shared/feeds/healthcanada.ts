import { canonicalJson } from '../canonical'
import { sha256Hex } from '../hash'
import { normaliseLot, type ProductRef, type RecallNotice } from '../notice'

/**
 * Health Canada's Recalls and Safety Alerts. The list is the open dataset (Open Government Licence -
 * Canada, updated daily); DIN and lot numbers are only on each recall's page, in its "Affected
 * products" table, which canada.ca allows to be reproduced for non-commercial use with the title and
 * the page's address. https://open.canada.ca/data/en/dataset/d38de914-c94c-429b-8ab1-8776c31643e3
 */
export const HEALTH_CANADA_URL = 'https://recalls-rappels.canada.ca/sites/default/files/opendata-donneesouvertes/HCRSAMOpenData.json'

/** One record of the open dataset, as published. */
export interface HcRecord {
  NID: string
  Title: string
  URL: string
  Organization: string
  Product: string
  Issue: string
  Category: string
  'Recall class': string
  'Last updated': string
  Archived: string
  [key: string]: unknown
}

/** One row of the page's "Affected products" table. */
export interface HcProductRow {
  brand: string
  product: string
  authorization: string
  strength: string
  lots: string[]
}

/** Drug recalls with a hazard class (Type I, II or III); advisories and seizures have none. */
export const isDrugRecall = (r: HcRecord) => r.Category === 'Drugs' && /^Type I{1,3}$/.test(r['Recall class']) && r.Archived !== '1'

const text = (html: string) =>
  html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#0?39;|&rsquo;/g, "'")
    .trim()

/** Reads the "Affected products" table by its column labels, so a reordered table still parses. */
export function parseHcProducts(page: string): HcProductRow[] {
  const table = page.match(/<table[^>]*field_affected_products[\s\S]*?<\/table>/)?.[0] ?? ''
  return [...table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)]
    .map(([, row]) => {
      const cells = new Map<string, string>()
      for (const [, label, value] of row!.matchAll(/<td[^>]*data-label="([^"]*)"[^>]*>([\s\S]*?)<\/td>/g)) cells.set(label!.toLowerCase(), text(value!))
      const get = (part: string) => [...cells].find(([k]) => k.includes(part))?.[1] ?? ''
      const lotCell = get('lot')
      return {
        brand: get('brand'),
        product: get('product'),
        authorization: get('authori') || get('din'),
        strength: get('strength').replace(/\s*\n\s*/g, ', '),
        lots: /all lots/i.test(lotCell) ? [] : lotCell.split(/[,\n;]+|\s{2,}/).map((l) => l.trim()).filter(Boolean),
      }
    })
    .filter((r) => r.product || r.authorization)
}

function dinRef(authorization: string): ProductRef | null {
  const din = authorization.match(/\bDIN[\s:-]*(\d{8})\b/i)?.[1]
  return din ? { system: 'DIN', code: din, normalised: din, productKey: din } : null
}

/** "Acetylsalicylic Acid 500 mg, Methocarbamol 400 mg" gives "acetylsalicylic acid", "methocarbamol". */
const ingredientsOf = (strength: string) =>
  strength
    .split(/[,/]/)
    .map((s) => s.replace(/\d[\s\S]*$/, '').trim().toLowerCase())
    .filter((s) => s.length > 3)

export function parseHealthCanada(record: HcRecord, rows: HcProductRow[]): RecallNotice {
  const products = [...new Map(rows.map((r) => dinRef(r.authorization)).filter((p): p is ProductRef => !!p).map((p) => [p.normalised, p])).values()]
  // A row that says "All lots" leaves the lot list empty, which means every lot of the product.
  const anyAllLots = rows.some((r) => !r.lots.length)
  const lots = anyAllLots ? [] : [...new Set(rows.flatMap((r) => r.lots.map(normaliseLot)))]
  return {
    market: 'CA',
    source: 'HealthCanada',
    sourceId: `RA-${record.NID}`,
    sourceHash: sha256Hex(canonicalJson({ record, products: rows })),
    title: record.Title.split(':')[0]!.trim(),
    description: rows.map((r) => [r.brand, r.product, r.strength, r.authorization].filter(Boolean).join(', ')).join('; ') || record.Product,
    reason: `${record.Issue}. ${record.Title}`,
    classification: record['Recall class'],
    status: 'ongoing',
    firm: '',
    products,
    relatedProducts: [],
    lots,
    ingredients: [...new Set(rows.flatMap((r) => ingredientsOf(r.strength)))],
    brandNames: [...new Set(rows.flatMap((r) => [r.brand, r.product]).map((b) => b.toLowerCase()).filter(Boolean))],
    recallDate: record['Last updated'],
    reportDate: record['Last updated'],
    url: record.URL,
  }
}
