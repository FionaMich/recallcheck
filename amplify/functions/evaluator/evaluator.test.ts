import { describe, expect, it, vi } from 'vitest'
import { corpus } from '../../../evals/rag/corpus'
import { judge, scoreRelease, type Score } from '../../../evals/rag/live'
import { ask, type Models } from '../shared/rag/ask'
import { CURRENT, PREVIOUS } from '../shared/rag/releases'
import { activeRelease, choose } from '../shared/rag/rollback'
import { subsegment } from '../shared/trace'
import { evaluate, evaluationLine } from './evaluate'

const result = (releaseId: string, passed: boolean) => ({ releaseId, passed, right: passed ? 0.9 : 0.2, wrong: 0 }) as Score
const scoring = (passes: Record<string, boolean[]>) =>
  vi.fn<(r: { id: string }) => Promise<Score>>(async (r) => result(r.id, passes[r.id]!.shift()!))

describe('the nightly evaluation', () => {
  it('keeps a release that passes', async () => {
    const withdraw = vi.fn<(id: string) => Promise<void>>()
    expect(await evaluate(CURRENT, scoring({ [CURRENT.id]: [true] }), withdraw)).toMatchObject({ decision: 'kept', inUse: CURRENT.id })
    expect(withdraw).not.toHaveBeenCalled()
  })

  it('EC-OPS-001 one bad run is not enough to roll back', async () => {
    const withdraw = vi.fn<(id: string) => Promise<void>>()
    expect((await evaluate(CURRENT, scoring({ [CURRENT.id]: [false, true] }), withdraw)).decision).toBe('kept')
    expect(withdraw).not.toHaveBeenCalled()
  })

  it('EC-OPS-002 a release that keeps failing goes back to the previous one, once that has passed', async () => {
    const withdraw = vi.fn<(id: string) => Promise<void>>()
    const r = await evaluate(CURRENT, scoring({ [CURRENT.id]: [false, false, false], [PREVIOUS.id]: [true] }), withdraw)
    expect(r).toMatchObject({ decision: 'rolled back', inUse: PREVIOUS.id })
    expect(withdraw).toHaveBeenCalledWith(CURRENT.id)
    expect(JSON.parse(evaluationLine(r, false, 0))).toMatchObject({ ReleaseRolledBack: 1, NoReleasePasses: 0 })
  })

  it('EC-OPS-008 an outage that ends during the evaluation does not roll back a healthy release', async () => {
    const withdraw = vi.fn<(id: string) => Promise<void>>()
    const r = await evaluate(CURRENT, scoring({ [CURRENT.id]: [false, false, true], [PREVIOUS.id]: [true] }), withdraw)
    expect(r).toMatchObject({ decision: 'kept', inUse: CURRENT.id })
    expect(withdraw).not.toHaveBeenCalled()
  })

  it('a drill rolls back a healthy release', async () => {
    const withdraw = vi.fn<(id: string) => Promise<void>>()
    const r = await evaluate(CURRENT, scoring({ [CURRENT.id]: [true], [PREVIOUS.id]: [true] }), withdraw, true)
    expect(r.decision).toBe('rolled back')
    expect(withdraw).toHaveBeenCalledWith(CURRENT.id)
  })

  it('EC-OPS-003 with Bedrock down nothing passes, so nothing is changed and a person is told', async () => {
    const withdraw = vi.fn<(id: string) => Promise<void>>()
    const r = await evaluate(CURRENT, scoring({ [CURRENT.id]: [false, false], [PREVIOUS.id]: [false] }), withdraw)
    expect(r).toMatchObject({ decision: 'nothing passes', inUse: CURRENT.id })
    expect(withdraw).not.toHaveBeenCalled()
    expect(JSON.parse(evaluationLine(r, false, 0))).toMatchObject({ ReleaseRolledBack: 0, NoReleasePasses: 1 })
  })

  it('EC-OPS-004 a failing previous release is never rolled back to the one it replaced', async () => {
    const withdraw = vi.fn<(id: string) => Promise<void>>()
    expect((await evaluate(PREVIOUS, scoring({ [PREVIOUS.id]: [false, false] }), withdraw)).decision).toBe('nothing passes')
    expect(withdraw).not.toHaveBeenCalled()
  })
})

describe('the release in use', () => {
  it('EC-OPS-005 a new release is used even though an older one was rolled back', () => {
    expect(choose(CURRENT.id)).toBe(PREVIOUS)
    expect(choose('a-release-from-last-month')).toBe(CURRENT)
    expect(choose(undefined)).toBe(CURRENT)
    expect(CURRENT.id).not.toBe(PREVIOUS.id)
  })

  it('EC-OPS-006 if the record cannot be read the questions are still answered', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await activeRelease(async () => Promise.reject(new Error('down')))).toBe(CURRENT)
    vi.restoreAllMocks()
  })
})

describe('marking a live answer', () => {
  const passages = corpus().map((p) => ({ ...p, vector: [1, 0] }))
  const saying = (text: string): Models => ({
    screen: async (q) => q,
    embed: async () => ({ vector: [1, 0], tokens: 1 }),
    answer: async () => ({ text, inputTokens: 1, outputTokens: 1 }),
    embedModel: 'fake',
    answerModel: 'fake',
  })
  const metal = { expect: 'D-0194-2027', says: ['propranolol'] }
  const mark = async (text: string) => judge(await ask('propranolol', passages, saying(text)), metal)

  it('needs the right notice and its key fact', async () => {
    expect(await mark('The notice names propranolol capsules. [1]')).toBe('right')
    expect(await mark('The notice names capsules. [1]')).toBe('wrong')
    expect(await mark('Stop taking them. [1]')).toBe('notice shown')
  })

  it('EC-OPS-007 a release that writes nothing useful fails', async () => {
    expect((await scoreRelease(CURRENT, passages, saying('NOT_IN_SOURCES'))).passed).toBe(false)
  })
})

describe('a trace step', () => {
  const header = 'Root=1-5759e988-bd862e3fe1be46a994272793;Parent=53995c3f42cd8ad8;Sampled=1'

  it('joins the trace of the function it runs in', () => {
    expect(JSON.parse(subsegment('Guardrail', 1000, 1500, { blocked: false }, false, header)!)).toMatchObject({
      trace_id: '1-5759e988-bd862e3fe1be46a994272793',
      parent_id: '53995c3f42cd8ad8',
      start_time: 1,
      end_time: 1.5,
      annotations: { blocked: false },
    })
  })

  it('is not sent outside a sampled trace', () => {
    expect(subsegment('Guardrail', 0, 1, {}, false, undefined)).toBeNull()
    expect(subsegment('Guardrail', 0, 1, {}, false, header.replace('Sampled=1', 'Sampled=0'))).toBeNull()
  })
})
