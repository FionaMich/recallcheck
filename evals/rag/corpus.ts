/** The committed regulator records, parsed by the same code the watchers run. Imported, so the Evaluator's bundle holds them. */
import emaCaelyx from '../../amplify/functions/shared/__fixtures__/ema-dhpc-caelyx.json'
import healthCanada from '../../amplify/functions/shared/__fixtures__/healthcanada-2026-12.json'
import fda0038 from '../../amplify/functions/shared/__fixtures__/openfda-D-0038-2027.json'
import fda0042 from '../../amplify/functions/shared/__fixtures__/openfda-D-0042-2027.json'
import fda0077 from '../../amplify/functions/shared/__fixtures__/openfda-D-0077-2027.json'
import fda0079 from '../../amplify/functions/shared/__fixtures__/openfda-D-0079-2027.json'
import fda0193 from '../../amplify/functions/shared/__fixtures__/openfda-D-0193-2027.json'
import fda0194 from '../../amplify/functions/shared/__fixtures__/openfda-D-0194-2027.json'
import fda0195 from '../../amplify/functions/shared/__fixtures__/openfda-D-0195-2027.json'
import { parseEmaDhpc } from '../../amplify/functions/shared/feeds/ema'
import { parseHcProducts, parseHealthCanada } from '../../amplify/functions/shared/feeds/healthcanada'
import { parseOpenFda, type OpenFdaEnforcement } from '../../amplify/functions/shared/feeds/openfda'
import { toPassage } from '../../amplify/functions/shared/rag/passage'
import type { IndexedPassage } from '../../amplify/functions/shared/rag/search'

export function corpus(): IndexedPassage[] {
  const fda = [fda0038, fda0042, fda0077, fda0079, fda0193, fda0194, fda0195].map((r) => parseOpenFda(r as unknown as OpenFdaEnforcement))
  const canada = healthCanada.items.map((i) => parseHealthCanada(i.record as never, parseHcProducts(i.affectedProductsTable as never)))
  const eu = [parseEmaDhpc(emaCaelyx.record as never)]
  return [...fda, ...canada, ...eu].filter(Boolean).map((n) => ({ ...toPassage(n!), vector: null }))
}
