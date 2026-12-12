export const MARKETS = ['US', 'CA', 'AU', 'IE'] as const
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
  source: 'openFDA' | 'HealthCanada' | 'TGA' | 'HPRA'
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

/** Lot numbers from text such as "Lot #: PK25110035, Exp Date: 05/2029" or "Lots: A1234, A1235". */
export function extractLots(text: string): string[] {
  const lots = new Set<string>()
  const pattern = /\blot\s*(?:numbers?|nos?\.?|#\s*s?|s)?\s*[:#.]?\s*([^;]*?)(?=\bexp|\bexpir|$|;)/gi
  for (const m of text.matchAll(pattern)) {
    for (const token of m[1]!.split(/[,\s/]+|\band\b/i)) {
      const t = token.replace(/[^A-Za-z0-9-]/g, '').toUpperCase()
      if (t.length >= 3 && /\d/.test(t) && !/^\d{1,2}-\d{4}$/.test(t)) lots.add(t)
    }
  }
  return [...lots]
}

export function normaliseLot(lot: string): string {
  return lot.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
}
