import { canonicalJson } from '../canonical'
import { sha256Hex } from '../hash'
import { findNdcs, parseNdc, type Ndc } from '../ndc'
import { extractLots, type ProductRef, type RecallNotice } from '../notice'

/** One record of https://api.fda.gov/drug/enforcement.json, with only the fields we read typed. */
export interface OpenFdaEnforcement {
  recall_number: string
  event_id?: string
  status: string
  classification: string
  recalling_firm: string
  product_description: string
  reason_for_recall: string
  code_info: string
  more_code_info?: string
  recall_initiation_date: string
  report_date: string
  openfda?: {
    product_ndc?: string[]
    package_ndc?: string[]
    generic_name?: string[]
    brand_name?: string[]
    substance_name?: string[]
  }
  [key: string]: unknown
}

export const OPENFDA_URL = 'https://api.fda.gov/drug/enforcement.json'

function ref(ndc: Ndc): ProductRef {
  return { system: 'NDC', code: ndc.written, normalised: ndc.normalised, productKey: ndc.productKey }
}

function isoDate(yyyymmdd: string): string {
  return /^\d{8}$/.test(yyyymmdd) ? `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6, 8)}` : ''
}

function status(raw: string): RecallNotice['status'] {
  const s = raw.toLowerCase()
  if (s.includes('terminated')) return 'terminated'
  if (s.includes('completed')) return 'completed'
  return 'ongoing'
}

/**
 * The NDCs written in product_description are the recalled ones. The openfda block lists every
 * NDC of the product family (other strengths and pack sizes), so those are kept only as related
 * products: matching on them would alert people taking a different strength.
 */
export function parseOpenFda(record: OpenFdaEnforcement): RecallNotice {
  const described = findNdcs(record.product_description)
  const products = described.map(ref)

  const relatedRaw = [...(record.openfda?.package_ndc ?? []), ...(record.openfda?.product_ndc ?? [])]
  const seen = new Set(products.map((p) => p.normalised))
  const relatedProducts: ProductRef[] = []
  for (const raw of relatedRaw) {
    const n = parseNdc(raw)
    if (n && !seen.has(n.normalised)) {
      seen.add(n.normalised)
      relatedProducts.push(ref(n))
    }
  }

  // openFDA writes "N/A" for a recall it has not numbered yet.
  const number = record.recall_number && record.recall_number !== 'N/A' ? record.recall_number : ''

  const ingredients = (record.openfda?.substance_name ?? record.openfda?.generic_name ?? []).map((s) => s.toLowerCase())

  return {
    market: 'US',
    source: 'openFDA',
    // A recall the FDA has not classified yet has no recall number; its event id still finds it.
    sourceId: number || `FDA-EVENT-${record.event_id}`,
    sourceHash: sha256Hex(canonicalJson(record)),
    title: record.product_description.split(',')[0]!.trim(),
    description: record.product_description,
    reason: record.reason_for_recall,
    classification: record.classification,
    status: status(record.status),
    firm: record.recalling_firm,
    products,
    relatedProducts,
    lots: extractLots(`${record.code_info} ${record.more_code_info ?? ''}`),
    ingredients,
    brandNames: (record.openfda?.brand_name ?? []).map((b) => b.toLowerCase()),
    recallDate: isoDate(record.recall_initiation_date),
    reportDate: isoDate(record.report_date),
    url: `https://api.fda.gov/drug/enforcement.json?search=${number ? `recall_number:"${number}"` : `event_id:"${record.event_id}"`}`,
  }
}
