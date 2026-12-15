import { canonicalJson } from '../canonical'
import { sha256Hex } from '../hash'
import type { RecallNotice } from '../notice'

/**
 * EU-wide: the European Medicines Agency's Direct Healthcare Professional Communications (DHPCs),
 * which EMA publishes as JSON twice a day and allows to be reused with EMA acknowledged as the
 * source. Only quality-defect DHPCs for human medicines are recall signals. They name the medicine
 * and its active substances, not pack codes or batches, so matching is by name and a person checks
 * the batch in the letter. https://www.ema.europa.eu/en/about-us/about-website/download-website-data-json-data-format
 */
export const EMA_DHPC_URL = 'https://www.ema.europa.eu/en/documents/report/dhpc-output-json-report_en.json'

/** One record of the DHPC JSON, as published. */
export interface EmaDhpc {
  category: string
  name_of_medicine: string
  active_substances: string
  dhpc_type: string
  dissemination_date: string
  first_published_date: string
  dhpc_url: string
  [key: string]: unknown
}

export const isQualityDefect = (r: EmaDhpc) => r.category === 'Human' && r.dhpc_type.split(';').includes('Quality defect')

/** "30/10/2026" to "2026-10-30". */
const iso = (ddmmyyyy: string) => ddmmyyyy.split('/').reverse().join('-')

export function parseEmaDhpc(record: EmaDhpc): RecallNotice {
  const ingredients = record.active_substances.split(';').map((s) => s.trim().toLowerCase()).filter(Boolean)
  return {
    market: 'EU',
    source: 'EMA',
    sourceId: record.dhpc_url.split('/').pop()!,
    sourceHash: sha256Hex(canonicalJson(record)),
    title: record.name_of_medicine,
    description: `${record.name_of_medicine} (${ingredients.join(', ')}). Direct healthcare professional communication: ${record.dhpc_type}.`,
    reason: 'Quality defect. The affected batches are named in the letter to healthcare professionals.',
    classification: 'DHPC: quality defect',
    status: 'ongoing',
    firm: '',
    products: [],
    relatedProducts: [],
    lots: [],
    ingredients,
    brandNames: [record.name_of_medicine.toLowerCase()],
    recallDate: iso(record.dissemination_date),
    reportDate: iso(record.first_published_date || record.dissemination_date),
    url: record.dhpc_url,
  }
}
