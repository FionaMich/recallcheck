import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge'
import type { MatchHypothesis } from './match'
import type { Market } from './notice'
import type { CheckerStance } from './receipt'

/**
 * The typed events agents pass on the RecallCheck bus. Each carries IDs and hashes only: no
 * names, no notice text (agents read the notice from the archive by hash), no account details.
 * Version 1 of every contract; a breaking change adds a new detail-type, never edits one.
 */
export interface EventMap {
  'RecallNotice.v1': { noticeHash: string; market: Market; isNew: boolean }
  'MatchHypothesis.v1': MatchHypothesis & { market: Market }
  'CheckedMatch.v1': MatchHypothesis & { market: Market; stance: CheckerStance; reason: string; checkerModel: string }
  'AlertSigned.v1': { alertId: string; receiptHash: string; noticeHash: string; market: Market }
  /** The Writer published the alert's message: the Notifier may email the household. */
  'AlertPublished.v1': { alertId: string }
}

export type DetailType = keyof EventMap
export const EVENT_SOURCE = 'recallcheck.pipeline'

const client = new EventBridgeClient({})

export async function emit<T extends DetailType>(type: T, details: EventMap[T][]): Promise<void> {
  const bus = process.env.EVENT_BUS_NAME
  if (!bus) throw new Error('EVENT_BUS_NAME is not set')
  // PutEvents takes at most 10 entries per call.
  for (let i = 0; i < details.length; i += 10) {
    const batch = details.slice(i, i + 10)
    const out = await client.send(
      new PutEventsCommand({
        Entries: batch.map((d) => ({ EventBusName: bus, Source: EVENT_SOURCE, DetailType: type, Detail: JSON.stringify(d) })),
      }),
    )
    if (out.FailedEntryCount) throw new Error(`EventBridge refused ${out.FailedEntryCount} ${type} events`)
  }
}
