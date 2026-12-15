/**
 * US National Drug Codes come in three 10-digit shapes (4-4-2, 5-3-2, 5-4-1) and are padded to
 * one 11-digit 5-4-2 shape for comparison. Labeler plus product (the first 9 of the 11 digits)
 * identifies the product; the last 2 identify the package size.
 */
export interface Ndc {
  /** 11 digits, 5-4-2, no dashes. Empty package segment when only the product code was given. */
  normalised: string
  /** Labeler and product: the first 9 digits of the 11-digit form. */
  productKey: string
  /** True when the input named a package (3 segments), not only a product. */
  hasPackage: boolean
  /** The code as it was written. */
  written: string
}

const SHAPES: Array<[number, number, number]> = [
  [4, 4, 2],
  [5, 3, 2],
  [5, 4, 1],
  [5, 4, 2],
]

export function parseNdc(raw: string): Ndc | null {
  const text = raw.trim()
  const parts = text.split(/[-\s]/).filter(Boolean)

  if (parts.length === 3 && parts.every((p) => /^\d+$/.test(p))) {
    const [a, b, c] = parts as [string, string, string]
    if (!SHAPES.some(([x, y, z]) => a.length === x && b.length === y && c.length === z)) return null
    const labeler = a.padStart(5, '0')
    const product = b.padStart(4, '0')
    const pkg = c.padStart(2, '0')
    return { normalised: labeler + product + pkg, productKey: labeler + product, hasPackage: true, written: text }
  }

  if (parts.length === 2 && parts.every((p) => /^\d+$/.test(p))) {
    const [a, b] = parts as [string, string]
    const ok = (a.length === 4 && b.length === 4) || (a.length === 5 && (b.length === 3 || b.length === 4))
    if (!ok) return null
    const productKey = a.padStart(5, '0') + b.padStart(4, '0')
    return { normalised: productKey, productKey, hasPackage: false, written: text }
  }

  // Bare 11 digits (the billing form) is unambiguous; bare 10 digits is not, so it is refused.
  if (parts.length === 1 && /^\d{11}$/.test(text)) {
    return { normalised: text, productKey: text.slice(0, 9), hasPackage: true, written: text }
  }
  return null
}

/** Every NDC written in free text, such as openFDA's product_description ("NDC Carton: 68084-354-01"). */
export function findNdcs(text: string): Ndc[] {
  const found = new Map<string, Ndc>()
  for (const m of text.matchAll(/\b(\d{4,5}-\d{3,4}-\d{1,2})\b/g)) {
    const ndc = parseNdc(m[1]!)
    if (ndc) found.set(ndc.normalised, ndc)
  }
  return [...found.values()]
}
