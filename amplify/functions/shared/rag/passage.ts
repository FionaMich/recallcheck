import { modelSafeDescription, type Market, type RecallNotice } from '../notice'

/** Change this when the passage's wording changes: the Indexer then embeds every notice again. */
export const PASSAGE_VERSION = 2

const CLASS_MEANING: Record<string, string> = {
  'Class I': 'The most serious kind: using the product could cause serious harm.',
  'Class II': 'Using the product could cause a temporary or treatable health problem; serious harm is unlikely.',
  'Class III': 'Using the product is unlikely to cause a health problem.',
  'Type I': 'The most serious kind: using the product could cause serious harm or death.',
  'Type II': 'Using the product could cause a temporary or treatable health problem; serious harm is unlikely.',
  'Type III': 'Using the product is unlikely to cause a health problem.',
}

/** What search and the answer model see of a notice: public regulator text, no addresses. */
export interface Passage {
  noticeHash: string
  market: Market
  source: RecallNotice['source']
  sourceId: string
  title: string
  classification: string
  status: RecallNotice['status']
  url: string
  reportDate: string
  text: string
}

const longDate = (iso: string) =>
  iso ? `${new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })} (${iso})` : 'not given'

export function toPassage(n: RecallNotice): Passage {
  const lines = [
    `Product: ${modelSafeDescription(n.description)}`,
    n.brandNames.length ? `Brand names: ${n.brandNames.join(', ')}` : '',
    n.ingredients.length ? `Active ingredients: ${n.ingredients.join(', ')}` : '',
    `Reason: ${n.reason}`,
    `Classification: ${n.classification}. ${CLASS_MEANING[n.classification] ?? ''}`.trim(),
    `Status: ${n.status}`,
    n.firm ? `Recalling firm: ${n.firm}` : '',
    n.products.length ? `Product codes: ${n.products.map((p) => `${p.system} ${p.code}`).join(', ')}` : '',
    n.lots.length ? `Lot numbers: ${n.lots.join(', ')}` : 'Lot numbers: none listed in the notice',
    // The EMA's letters are quality-defect letters, not recalls: calling the date a recall taught the model to say so.
    `${n.source === 'EMA' ? 'Letter sent' : 'Recall started'}: ${longDate(n.recallDate)}. Published: ${longDate(n.reportDate)}.`,
  ]
  return {
    noticeHash: n.sourceHash,
    market: n.market,
    source: n.source,
    sourceId: n.sourceId,
    title: n.title,
    classification: n.classification,
    status: n.status,
    url: n.url,
    reportDate: n.reportDate,
    text: lines.filter(Boolean).join('\n'),
  }
}
