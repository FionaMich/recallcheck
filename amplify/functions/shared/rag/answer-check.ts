import { CERTAIN, STOP_PATTERNS } from '../claimcheck'
import type { CheckedSentence } from './types'

/** Claims no search of an archive can support, and advice the app never gives. */
const UNSAFE = [
  /\b(is|are|be)\s+(safe|fine|unaffected)\b/i,
  /\b(safe|fine|ok|okay)\s+to\s+(take|use|keep|continue)\b/i,
  /\b(keep|continue|carry on)\s+(taking|using)\b/i,
  /\bno\s+recalls?\b/i,
  /\b(not|never)\s+(been\s+)?(recalled|affected)\b/i,
  /\bno need to\b/i,
]

export interface CheckedAnswer {
  sentences: CheckedSentence[]
  dropped: number
}

/** Codes, lots, dates and strengths: every token holding a digit, without thousands commas. */
const figures = (s: string) => s.replace(/(\d),(?=\d{3}\b)/g, '$1').match(/\d+/g) ?? []
const codes = (s: string) => (s.match(/\b(?=[A-Z0-9-]*\d)(?=[A-Z0-9-]*[A-Z])[A-Z0-9-]{5,}\b/g) ?? []).map((c) => c.toUpperCase())

/**
 * "50mg tablets found in bottles of 100mg tablets" turned round reads just as well and is wrong. So from a
 * sentence's first strength to its last, the words must be the notice's own; spaces and capitals may differ.
 */
const rewordsStrengths = (sentence: string, evidence: string) => {
  const found = [...sentence.matchAll(/\d[\d.,]*\s?(?:mg|mcg|g|ml|%)(?![a-z])/gi)]
  const last = found.at(-1)
  if (!last || found.length < 2) return false
  const plain = (s: string) => s.replace(/\s/g, '').toLowerCase()
  return !plain(evidence).includes(plain(sentence.slice(found[0]!.index, last.index + last[0].length)))
}

/**
 * The model drafts, code decides, one sentence at a time. A sentence stays only if it cites a source it
 * was given, its figures and lot numbers appear in that source, and it gives no advice or reassurance.
 */
export function checkAnswer(draft: string, sources: string[]): CheckedAnswer {
  // "...capsules. [1]" belongs to the sentence before it.
  const joined = draft.replace(/([.!?])((?:\s*\[\d+\])+)/g, '$2$1')
  const all = joined
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"])|\n+/)
    .map((s) => s.trim())
    .filter(Boolean)
  const sentences: CheckedSentence[] = []
  const reasonsGiven = new Set<number>()

  for (const sentence of all) {
    const cites = [...new Set([...sentence.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])))]
    if (!cites.length || cites.some((n) => n < 1 || n > sources.length)) continue
    const text = sentence.replace(/\s*\[\d+\]/g, '').trim()
    const evidence = cites.map((n) => sources[n - 1]!).join('\n')
    const known = new Set(figures(evidence))
    const upper = evidence.toUpperCase()
    const lower = evidence.toLowerCase()

    if ([...STOP_PATTERNS, ...UNSAFE].some((p) => p.test(text))) continue
    if (/\{[A-Z_]+\}/.test(text)) continue // the Guardrail masked a word: the sentence would not read
    if (figures(text).some((f) => !known.has(f))) continue
    if (rewordsStrengths(text, evidence)) {
      // The reader still needs this fact, so the notice's own reason takes the sentence's place.
      const n = cites[0]!
      const own = sources[n - 1]!.match(/^Reason: (.+?)\.?$/m)?.[1]
      if (own && !reasonsGiven.has(n)) {
        reasonsGiven.add(n)
        sentences.push({ text: `Reason given: ${own}.`, cites: [n] })
      }
      continue
    }
    if (/\brecall/i.test(text) && !lower.includes('recall')) continue // an EMA letter is not a recall
    if (codes(text).some((c) => !upper.includes(c))) continue
    if ([...text.matchAll(CERTAIN)].some((m) => !lower.includes(m[0].toLowerCase()))) continue
    sentences.push({ text, cites })
  }
  return { sentences, dropped: all.length - sentences.length + reasonsGiven.size }
}
