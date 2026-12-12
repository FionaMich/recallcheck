import { z } from 'zod'
import { chatModel, MODELS } from '../shared/bedrock'
import type { MatchHypothesis } from '../shared/match'
import type { MedicineCodes } from '../shared/medicines'
import { modelSafeDescription, type RecallNotice } from '../shared/notice'
import type { CheckerStance } from '../shared/receipt'

export const Review = z.object({
  stance: z.enum(['agree', 'disagree', 'unsure']),
  reason: z.string().max(400),
})

/**
 * Call card: docs/ai-governance/model-calls/checker.md. Inputs are the notice's public text and the
 * saved product code, lot and medicine name: nothing about the person. The Checker can only flag;
 * the match stands whatever it says, and a disagreement holds the message for human review.
 */
export function checkerPrompt(n: RecallNotice, med: Pick<MedicineCodes, 'codeSystem' | 'productCode' | 'lot' | 'name'>, h: MatchHypothesis): string {
  return [
    'You review a match between a medicine recall notice and a saved medicine. A rule engine made the match.',
    'Say "agree" if the notice clearly covers this medicine, "disagree" if it clearly does not, otherwise "unsure".',
    'Give a one-sentence reason that quotes the notice. Do not give medical advice.',
    '',
    `Notice product description: ${modelSafeDescription(n.description)}`,
    `Notice reason: ${n.reason}`,
    `Notice lots: ${n.lots.join(', ') || 'none listed'}`,
    `Notice product codes: ${n.products.map((p) => `${p.system} ${p.code}`).join(', ') || 'none'}`,
    '',
    // The typed name is sent only when it is the sole evidence (no product code); the Guardrail
    // removes any personal name in it before the model reads it.
    `Saved medicine: ${med.codeSystem ?? 'no code system'} ${med.productCode ?? 'no code'}, lot ${med.lot ?? 'not recorded'}` +
      (h.verdict === 'name_candidate' ? `, typed name "${med.name ?? ''}"` : ''),
    `Rule that matched: ${h.rule} (verdict ${h.verdict})`,
  ].join('\n')
}

export async function review(
  n: RecallNotice,
  med: MedicineCodes,
  h: MatchHypothesis,
): Promise<{ stance: CheckerStance; reason: string; model: string }> {
  try {
    const out = await chatModel(MODELS.checker).withStructuredOutput(Review, { name: 'review' }).invoke(checkerPrompt(n, med, h), {
      runName: 'checker',
      tags: ['recallcheck', 'checker'],
      metadata: { noticeHash: n.sourceHash, rule: h.rule },
    })
    return { ...out, model: MODELS.checker.modelId }
  } catch (e) {
    // The checker failing never blocks or changes an alert: it is recorded as not run.
    console.error(JSON.stringify({ agent: 'checker', error: (e as Error).name }))
    return { stance: 'not_run', reason: 'The second check could not run.', model: MODELS.checker.modelId }
  }
}
