import { normaliseLot, type RecallNotice } from './notice'

export type Violation =
  | { rule: 'stop_taking'; detail: string }
  | { rule: 'missing_pharmacist_line'; detail: string }
  | { rule: 'date_not_in_notice'; detail: string }
  | { rule: 'number_not_in_notice'; detail: string }
  | { rule: 'lot_not_in_notice'; detail: string }
  | { rule: 'certainty_raised'; detail: string }
  | { rule: 'placeholder'; detail: string }
  | { rule: 'too_long'; detail: string }

export const PHARMACIST_LINE = 'speak to your pharmacist'
export const MAX_ALERT_CHARS = 900

/** Telling someone to stop a medicine is clinical advice; the alert only ever sends them to a person. */
export const STOP_PATTERNS = [/\bstop\s+(taking|using)\b/i, /\bdiscontinue\b/i, /\bdo\s+not\s+take\b/i, /\bdon'?t\s+take\b/i, /\bthrow\s+(it\s+)?away\b/i]

/** Words that state a harm as certain. Allowed only when the notice itself is that certain. */
export const CERTAIN = /\b(must|definitely|certainly|will\s+(?:cause|harm|hurt|damage|make\s+you)|is\s+contaminated|are\s+contaminated|is\s+dangerous|are\s+dangerous)\b/gi

const PLACEHOLDER = /\{\{|\}\}|\[[A-Z][A-Z _]{2,}\]|<[a-z_]+>|\bTODO\b|\bXXX\b|lorem ipsum/i

/** Every date-like token: 2026-11-16, 16/11/2026, 05/2029, November 16, 2026. */
const DATE = /\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b|\b\d{1,2}\/\d{4}\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4}\b/gi

function noticeText(n: RecallNotice): string {
  return [n.title, n.description, n.reason, n.classification, n.firm, n.recallDate, n.reportDate, ...n.lots, ...n.products.map((p) => p.code)].join(' \n ')
}

function digitsOf(s: string): string {
  return s.replace(/\D/g, '')
}

/**
 * Checks an alert, written by a model, against the notice it was written from. Returns every
 * violation; an alert is published only when the list is empty. Deterministic on purpose: the
 * model drafts, code decides.
 */
export function checkAlertText(text: string, notice: RecallNotice): Violation[] {
  const out: Violation[] = []
  const source = noticeText(notice)
  const sourceLower = source.toLowerCase()
  const sourceDigits = digitsOf(source)

  for (const p of STOP_PATTERNS) {
    const m = text.match(p)
    if (m) out.push({ rule: 'stop_taking', detail: m[0] })
  }

  if (!text.toLowerCase().includes(PHARMACIST_LINE)) out.push({ rule: 'missing_pharmacist_line', detail: PHARMACIST_LINE })

  for (const m of text.matchAll(DATE)) {
    const d = digitsOf(m[0])
    // ISO dates in the notice (2026-11-16) are compared by their digits; written-out months by text.
    if (!(d && sourceDigits.includes(d)) && !sourceLower.includes(m[0].toLowerCase())) {
      out.push({ rule: 'date_not_in_notice', detail: m[0] })
    }
  }

  const withoutDates = text.replace(DATE, ' ')
  for (const m of withoutDates.matchAll(/\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|%)\b/gi)) {
    const compact = m[0].replace(/\s+/g, '').toLowerCase()
    if (!sourceLower.replace(/\s+/g, '').includes(compact)) out.push({ rule: 'number_not_in_notice', detail: m[0] })
  }

  const lots = new Set(notice.lots.map(normaliseLot))
  for (const m of text.matchAll(/\blot\s*(?:number|no\.?|#)?\s*:?\s*([A-Za-z0-9-]{3,})/gi)) {
    const lot = normaliseLot(m[1]!)
    if (/\d/.test(lot) && !lots.has(lot)) out.push({ rule: 'lot_not_in_notice', detail: m[1]! })
  }

  for (const m of text.matchAll(CERTAIN)) {
    const phrase = m[0].toLowerCase().replace(/\s+/g, ' ')
    if (!sourceLower.replace(/\s+/g, ' ').includes(phrase)) out.push({ rule: 'certainty_raised', detail: m[0] })
  }

  const ph = text.match(PLACEHOLDER)
  if (ph) out.push({ rule: 'placeholder', detail: ph[0] })

  if (text.length > MAX_ALERT_CHARS) out.push({ rule: 'too_long', detail: `${text.length} characters` })
  return out
}
