import type { RecallNotice } from '../../amplify/functions/shared/notice'

/** What a pack's barcode says, in GS1 Application Identifiers: (01) GTIN, (17) expiry, (10) lot, (21) serial. */
export interface Scan {
  gtin: string
  /** YYYY-MM-DD, or YYYY-MM when the day is 00 (the end of that month). */
  expiry?: string
  lot?: string
  serial?: string
}

const GS = '\x1d'
/** Fixed-length AIs we read or must skip past; the variable ones end at GS or at the end. */
const FIXED: Record<string, number> = { '01': 14, '11': 6, '15': 6, '17': 6 }
const VARIABLE = new Set(['10', '21'])

/** The GS1 mod-10 check digit for the digits before it (GTIN, GLN). */
export function checkDigit(body: string): number {
  const sum = body.split('').reverse().reduce((s, c, i) => s + Number(c) * (i % 2 === 0 ? 3 : 1), 0)
  return (10 - (sum % 10)) % 10
}

const gtinValid = (g: string) => /^\d{14}$/.test(g) && checkDigit(g.slice(0, 13)) === Number(g[13])

/** A serialised pack as a GS1 Digital Link URI, the identifier EPCIS 2.0 accepts in place of an SGTIN URN. */
export const digitalLink = (gtin: string, serial: string) => `https://id.gs1.org/01/${gtin}/21/${encodeURIComponent(serial)}`

const date = (yymmdd: string) => `20${yymmdd.slice(0, 2)}-${yymmdd.slice(2, 4)}${yymmdd.slice(4) === '00' ? '' : '-' + yymmdd.slice(4)}`

function fields(raw: string): Map<string, string> {
  const out = new Map<string, string>()
  if (raw.includes('(')) {
    for (const m of raw.matchAll(/\((\d{2})\)([^(]*)/g)) out.set(m[1]!, m[2]!.trim())
    return out
  }
  let s = raw.replace(new RegExp(`^${GS}+`), '')
  while (s.length >= 2) {
    const ai = s.slice(0, 2)
    if (FIXED[ai]) {
      out.set(ai, s.slice(2, 2 + FIXED[ai]))
      s = s.slice(2 + FIXED[ai]).replace(new RegExp(`^${GS}`), '')
    } else if (VARIABLE.has(ai)) {
      const end = s.indexOf(GS)
      out.set(ai, end === -1 ? s.slice(2) : s.slice(2, end))
      s = end === -1 ? '' : s.slice(end + 1)
    } else break // an AI we do not read: the fields before it are still good
  }
  return out
}

/**
 * Reads what a camera or photo decoded: a GS1 DataMatrix (raw with GS separators, or the bracketed
 * form), a GS1 DataBar from a unit-dose tray, a UPC-A from a US bottle, or an EAN-13. Returns null for anything that is not a valid GTIN.
 */
export function parseScan(text: string): Scan | null {
  const raw = text.trim().replace(/^\]([dCQe])\d/, '')
  if (/^\d{12}$/.test(raw)) return gtinValid('00' + raw) ? { gtin: '00' + raw } : null
  if (/^\d{13}$/.test(raw)) return gtinValid('0' + raw) ? { gtin: '0' + raw } : null
  const f = fields(raw)
  const gtin = f.get('01')
  if (!gtin || !gtinValid(gtin)) return null
  const scan: Scan = { gtin }
  if (f.get('17')) scan.expiry = date(f.get('17')!)
  if (f.get('10')) scan.lot = f.get('10')
  if (f.get('21')) scan.serial = f.get('21')
  return scan
}

/**
 * The product code a notice uses for a scanned GTIN, as the notice writes it. A US drug GTIN is
 * indicator + "03" + the 10-digit NDC + check digit; the NDC's dash pattern is not in the barcode,
 * so the digits are compared with every code the notice names. Other markets name the GTIN itself.
 */
export function codeFromGtin(notice: RecallNotice, gtin: string): string | null {
  const all = [...notice.products, ...notice.relatedProducts]
  const ndc10 = gtin.slice(1, 3) === '03' ? gtin.slice(3, 13) : ''
  const hit = all.find((p) => (p.system === 'NDC' ? ndc10 && p.code.replace(/\D/g, '') === ndc10 : p.normalised === gtin))
  return hit?.code ?? null
}
