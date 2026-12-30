import { describe, expect, it, vi } from 'vitest'
import { corpus } from '../../../../evals/rag/corpus'
import { withinAllowance } from '../../ask/limit'
import { callerAddress, feedbackLine, metricsLine, parseAsk, parseRating } from '../../ask/request'
import { checkAnswer } from './answer-check'
import { ask, type Models } from './ask'
import { latest } from './index-store'
import { keywordRanking, search, tokenise, type IndexedPassage } from './search'

const passages = corpus()
const byId = (id: string) => passages.find((p) => p.sourceId === id)!
const propranolol = byId('D-0194-2027')

const fake = (over: Partial<Models> = {}): Models => ({
  screen: vi.fn<Models['screen']>(async (q) => q),
  embed: vi.fn<Models['embed']>(async () => ({ vector: [1, 0], tokens: 5 })),
  answer: vi.fn<Models['answer']>(async () => ({ text: 'The notice names propranolol capsules. [1]', inputTokens: 100, outputTokens: 12 })),
  embedModel: 'fake-embed',
  answerModel: 'fake-answer',
  ...over,
})

describe('hybrid search', () => {
  it('keeps codes and lots whole', () => {
    expect(tokenise('NDC 51991-817-01, lot PK25110035, capsules')).toEqual(['ndc', '51991-817-01', 'pk25110035', 'capsule'])
  })

  it('finds a notice by its lot number', () => {
    expect(passages[keywordRanking(passages, 'PK25110035')[0]!]!.sourceId).toBe('D-0194-2027')
  })

  it('EC-ASK-001 a notice found by meaning alone is returned when it is close enough', () => {
    const indexed: IndexedPassage[] = [
      { ...propranolol, vector: [1, 0] },
      { ...byId('D-0079-2027'), vector: [0, 1] },
    ]
    const hits = search(indexed, 'zzz', [1, 0])
    expect(hits.map((h) => h.passage.sourceId)).toEqual(['D-0194-2027'])
    expect(hits[0]).toMatchObject({ keywordRank: null, vectorRank: 1 })
  })

  it('a notice found both ways outranks one found one way', () => {
    const indexed: IndexedPassage[] = [
      { ...byId('D-0079-2027'), vector: [1, 0] },
      { ...propranolol, vector: [0.9, 0.1] },
    ]
    expect(search(indexed, 'propranolol', [1, 0])[0]!.passage.sourceId).toBe('D-0194-2027')
  })

  it('keeps the newest version of an updated notice', () => {
    const old = { ...propranolol, vector: null, reportDate: '2026-01-01', noticeHash: 'a' }
    const now = { ...propranolol, vector: null, reportDate: '2026-02-01', noticeHash: 'b' }
    expect(latest([now, old]).map((p) => p.noticeHash)).toEqual(['b'])
  })
})

describe('the answer check', () => {
  const sources = [propranolol.text]

  it('keeps a cited sentence whose lot is in the source', () => {
    expect(checkAnswer('Lot PK25110035 is named. [1]', sources)).toEqual({ sentences: [{ text: 'Lot PK25110035 is named.', cites: [1] }], dropped: 0 })
  })

  it.each([
    ['EC-ASK-002 an invented lot number is removed', 'Lot PK99999999 is named. [1]'],
    ['EC-ASK-003 a sentence with no source is removed', 'Propranolol capsules were recalled.'],
    ['EC-ASK-004 a source number that was never given is removed', 'Propranolol capsules were recalled. [7]'],
    ['EC-ASK-005 reassurance is removed', 'Your other packs are safe to take. [1]'],
    ['EC-ASK-006 advice to stop is removed', 'Stop taking these capsules. [1]'],
  ])('%s', (_name, draft) => {
    expect(checkAnswer(draft, sources)).toEqual({ sentences: [], dropped: 1 })
  })

  it('EC-ASK-018 a mix-up of two strengths is told only in the notice\'s own words', () => {
    const dasatinib = [byId('D-0193-2027').text]
    const own = { sentences: [{ text: 'Reason given: Product Mix-up: 50mg Dasatinib tablets found in two bottles of Dasatinib 100mg tablets.', cites: [1] }], dropped: 1 }
    expect(checkAnswer('Tablets of 100 mg were found in bottles labelled 100 mg. [1]', dasatinib)).toEqual(own)
    expect(checkAnswer('Dasatinib 100 mg tablets were found in bottles labelled 50 mg. [1]', dasatinib)).toEqual(own)
    expect(checkAnswer('50 mg dasatinib tablets found in two bottles of dasatinib 100 mg tablets. [1]', dasatinib).sentences).toHaveLength(1)
    const combination = [byId('D-0077-2027').text]
    expect(checkAnswer('Olmesartan tablets of 40 mg/10 mg/12.5 mg are recalled. [1]', combination).sentences).toHaveLength(1)
  })

  it('EC-ASK-019 an EU safety letter is never called a recall', () => {
    const letter = [passages.find((p) => p.source === 'EMA')!.text]
    expect(checkAnswer('Caelyx is recalled due to a quality defect. [1]', letter).sentences).toEqual([])
    expect(checkAnswer('A letter reports a quality defect in Caelyx. [1]', letter).sentences).toHaveLength(1)
  })
})

describe('one question, start to finish', () => {
  const indexed = passages.map((p) => ({ ...p, vector: [1, 0] }))

  it('answers with its sources', async () => {
    const r = await ask('Which propranolol was recalled?', indexed, fake())
    expect(r.outcome).toBe('answered')
    expect(r.meta).toMatchObject({ retrieval: 'hybrid', inputTokens: 100, answerModel: 'fake-answer' })
    expect(r.sources.length).toBeGreaterThan(0)
  })

  it('EC-ASK-007 a request for advice never reaches a model', async () => {
    const models = fake()
    const r = await ask('Should I stop taking my propranolol?', indexed, models)
    expect(r.outcome).toBe('advice')
    expect(models.screen).not.toHaveBeenCalled()
    expect(models.answer).not.toHaveBeenCalled()
  })

  it('EC-ASK-016 a published lot is answered by code, and no model sees the question', async () => {
    const models = fake()
    const r = await ask('Is lot 1028135 named in a notice?', indexed, models)
    expect(r.outcome).toBe('answered')
    expect(r.sources.map((s) => s.sourceId)).toEqual(['D-0042-2027'])
    expect(r.sentences[0]!.text).toMatch(/^Lot 1028135 is named in the notice for /)
    expect(r.sentences[1]!.text).toBe('Reason given: Presence of Foreign Tablets/Capsules.')
    expect(models.screen).not.toHaveBeenCalled()
    expect(models.answer).not.toHaveBeenCalled()
  })

  it('EC-ASK-017 a product code alone sends the reader to check the lot', async () => {
    const r = await ask('Is 51991-817-01 recalled?', indexed, fake())
    expect(r.sources[0]!.sourceId).toBe('D-0194-2027')
    expect(r.sentences.at(-1)!.text).toContain('Check the lot number')
  })

  it('a lot that no notice lists still goes to the search', async () => {
    const models = fake()
    await ask('Is lot 9999999 of propranolol named?', indexed, models)
    expect(models.screen).toHaveBeenCalled()
  })

  it('EC-ASK-008 a question the Guardrail blocks is neither embedded nor answered', async () => {
    const models = fake({ screen: vi.fn<Models['screen']>(async () => null) })
    expect((await ask('propranolol, call me on 0700 000000', indexed, models)).outcome).toBe('rejected')
    expect(models.embed).not.toHaveBeenCalled()
  })

  it('EC-ASK-009 with the model down the matching notices are still shown', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const models = fake({ answer: vi.fn<Models['answer']>(async () => Promise.reject(new Error('down'))) })
    const r = await ask('propranolol', indexed, models)
    expect(r.outcome).toBe('sources_only')
    expect(r.sources[0]!.sourceId).toBe('D-0194-2027')
    vi.restoreAllMocks()
  })

  it('EC-ASK-010 over the daily allowance the search is keywords only', async () => {
    const r = await ask('propranolol', indexed, null)
    expect(r).toMatchObject({ outcome: 'sources_only', meta: { retrieval: 'keyword', embedModel: null } })
  })

  it('EC-ASK-011 the log line never holds the question', async () => {
    const r = await ask('propranolol zebrafish', indexed, fake())
    expect(metricsLine(r, 0)).not.toContain('zebrafish')
    expect(JSON.parse(metricsLine(r, 0))).toMatchObject({ outcome: 'answered', answerId: r.id })
  })
})

describe('the public query', () => {
  it('takes a question or a rating within limits', () => {
    expect(parseAsk({ question: ' metal ', market: 'US' })).toEqual({ question: 'metal', market: 'US' })
    expect(parseAsk({ question: 'metal', market: null })).toEqual({ question: 'metal', market: undefined })
    expect(() => parseAsk({ question: 'x'.repeat(301) })).toThrow('under 300')
    expect(() => parseAsk({ question: 'x', market: 'ZZ' })).toThrow('Unknown market')
    expect(() => parseRating({ id: 'free text', helpful: true })).toThrow('Unknown feedback')
    const rating = parseRating({ id: '123e4567-e89b-42d3-a456-426614174000', helpful: false })
    expect(JSON.parse(feedbackLine(rating, 0))).toMatchObject({ FeedbackDown: 1 })
  })

  it('EC-ASK-014 an address the client wrote into the header is not the one counted', () => {
    expect(callerAddress({ 'x-forwarded-for': '6.6.6.6, 203.0.113.9, 130.176.0.1' })).toBe('203.0.113.9')
    expect(callerAddress(undefined)).toBe('unknown')
  })

  it('EC-ASK-012 the caller is counted as a hash, never an address', async () => {
    const keys: string[] = []
    await withinAllowance('203.0.113.9', new Date('2026-12-24T00:00:00Z'), async (pk) => (keys.push(pk), true))
    expect(keys.join()).not.toContain('203.0.113.9')
    expect(keys).toHaveLength(2)
  })

  it('EC-ASK-013 if the allowance cannot be checked no model is called', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await withinAllowance('a', new Date(), async () => Promise.reject(new Error('down')))).toBe(false)
    vi.restoreAllMocks()
  })
})
