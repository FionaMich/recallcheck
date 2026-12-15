export const MARKETS = ['US', 'CA', 'AU', 'IE', 'EU'] as const
export type Market = (typeof MARKETS)[number]

/** NDC (US), DIN (Canada), ARTG (Australia), GTIN (the barcode on the pack, any market). */
export type CodeSystem = 'NDC' | 'DIN' | 'ARTG' | 'GTIN'

export interface ProductRef {
  system: CodeSystem
  /** As written in the notice. */
  code: string
  /** The comparable form: an 11-digit NDC, or the code with separators removed. */
  normalised: string
  /** The product without its package: the NDC labeler and product; equal to `normalised` elsewhere. */
  productKey: string
}

/**
 * A recall notice reduced to what matching needs. The source record is kept byte for byte in S3
 * under `sourceHash`, so the official text survives even if the regulator's page moves.
 */
export interface RecallNotice {
  market: Market
  source: 'openFDA' | 'HealthCanada' | 'TGA' | 'HPRA' | 'EMA'
  sourceId: string
  /** SHA-256 of the canonical JSON of the source record. Identifies the notice everywhere. */
  sourceHash: string
  title: string
  /** The product description exactly as the regulator wrote it (names, strengths, pack, codes). */
  description: string
  reason: string
  classification: string
  status: 'ongoing' | 'completed' | 'terminated' | 'withdrawn'
  firm: string
  /** The products the notice names precisely. */
  products: ProductRef[]
  /** Products only related to the recalled one (other strengths, other packs). Never matched on alone. */
  relatedProducts: ProductRef[]
  /** Upper-cased lot numbers; empty means the notice names no lots. */
  lots: string[]
  /** Active ingredients, lower case, for the name fallback. */
  ingredients: string[]
  brandNames: string[]
  recallDate: string
  reportDate: string
  url: string
}

const LOT_LABEL = /\blot\s*(?:numbers?|nos?\.?|#\s*s?|s)?\s*[:#.]?\s*(.*?)(?=\bexp|\bexpir|\bex\.?\s*date|\bbud\b|\bbeyond[-\s]use|$)/gi
/** A later item of a lettered lot list: "b) 12251163B, Exp 05-31-2027". */
const LOT_ITEM = /^\s*\(?[a-z]\)\s*(.*?)(?=\bexp|\bexpir|$)/i
/** A later item that is a lone lot code, with at most its own date: "SUCC12020260729, BUD 10/27/2026". */
const LOT_CODE_ITEM = /^\s*([A-Z0-9-]*\d[A-Z0-9-]*)\s*(?:,\s*(?:bud|exp|beyond)[^;]*)?[.\s]*$/i

/**
 * Lot numbers from text such as "Lot #: PK25110035, Exp Date: 05/2029", "Lots: A1234, A1235", or
 * "Lot #: a) 12251163A, Exp ...; b) 12251163B, Exp ..." where later items carry no Lot label.
 */
export function extractLots(text: string): string[] {
  const lots = new Set<string>()
  let inList = false
  for (const segment of text.split(';')) {
    const found = [...segment.matchAll(LOT_LABEL)].map((m) => m[1]!)
    const item = !found.length && inList ? (segment.match(LOT_ITEM) ?? segment.match(LOT_CODE_ITEM)) : null
    if (item) found.push(item[1]!)
    inList = found.length > 0
    for (const token of found.flatMap((f) => f.split(/[,\s/]+|\band\b/i))) {
      const t = token.replace(/[^A-Za-z0-9-]/g, '').toUpperCase()
      if (t.length >= 3 && /\d/.test(t) && !/^\d{1,2}-\d{4}$/.test(t)) lots.add(t)
    }
  }
  return [...lots]
}

export function normaliseLot(lot: string): string {
  return lot.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
}

/** "Manufactured by: Firm, City, ST 01234;" and its kin, up to the next clause or the codes. */
const FIRM_CLAUSE = /,?\s*\b(?:Manufactured|Distributed|Marketed|Packaged|Made|Repackaged)\s+(?:for|by)\b[^;]*?(?=;|\.\s*NDC\b|\bNDC\b|$);?/gi

/**
 * The product description as models receive it: without the firms' business addresses. Models need
 * the product, strength, form, pack and codes; an address adds nothing and the Guardrail blocks it.
 */
export function modelSafeDescription(description: string): string {
  return description.replace(FIRM_CLAUSE, '').replace(/[\s,;]+\./g, '.').trim()
}
