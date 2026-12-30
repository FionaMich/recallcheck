import { defineFunction } from '@aws-amplify/backend'

/** One Watcher per market feed: the same code, told which feed to read by MARKET. */
const watcher = (market: 'us' | 'ca' | 'eu', schedule: 'every 1h' | 'every 12h', lookbackDays: number) =>
  defineFunction({
    // Signer and Writer write through AppSync; one stack for every agent avoids a data <-> function cycle.
    resourceGroupName: 'data',
    name: `watcher-${market}`,
    entry: './handler.ts',
    timeoutSeconds: 300,
    memoryMB: 512,
    runtime: 22,
    schedule,
    environment: { MARKET: market.toUpperCase(), LOOKBACK_DAYS: String(lookbackDays) },
  })

/** openFDA drug enforcement reports, every hour. */
export const watcherUs = watcher('us', 'every 1h', 30)
/** Health Canada's recalls dataset is rebuilt daily. */
export const watcherCa = watcher('ca', 'every 12h', 30)
/** EMA refreshes its DHPC data twice a day; EU quality-defect letters are rarer, so look back further. */
export const watcherEu = watcher('eu', 'every 12h', 120)
