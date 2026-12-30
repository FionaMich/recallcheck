/** The committed regulator records, parsed by the same code the watchers run. */
import { readFileSync } from 'node:fs'
import { parseEmaDhpc } from '../../amplify/functions/shared/feeds/ema'
import { parseHcProducts, parseHealthCanada } from '../../amplify/functions/shared/feeds/healthcanada'
import { parseOpenFda } from '../../amplify/functions/shared/feeds/openfda'
import { toPassage } from '../../amplify/functions/shared/rag/passage'
import type { IndexedPassage } from '../../amplify/functions/shared/rag/search'

const read = (name: string) => JSON.parse(readFileSync(new URL(`../../amplify/functions/shared/__fixtures__/${name}.json`, import.meta.url), 'utf8'))

export function corpus(): IndexedPassage[] {
  const fda = ['0038', '0042', '0077', '0079', '0193', '0194', '0195'].map((n) => parseOpenFda(read(`openfda-D-${n}-2027`)))
  const canada = read('healthcanada-2026-12').items.map((i: { record: never; affectedProductsTable: never }) =>
    parseHealthCanada(i.record, parseHcProducts(i.affectedProductsTable)),
  )
  const eu = [parseEmaDhpc(read('ema-dhpc-caelyx').record)]
  return [...fda, ...canada, ...eu].filter(Boolean).map((n) => ({ ...toPassage(n!), vector: null }))
}
