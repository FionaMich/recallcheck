<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import type { RecallNotice } from '../../amplify/functions/shared/notice'
import ScanPanel from '../components/ScanPanel.vue'
import { DELIVERY, PRODUCTS, demoImvs, elementString, type DemoPack } from '../lib/demo-pharmacy'
import { checkDigit, codeFromGtin, parseScan, type Scan } from '../lib/gs1'
import { wireMotion } from '../lib/motion'
import { checkPack } from '../lib/pack'
import { epcisDocument, runStation, traceRecall, type PharmacyMarket, type StationResult, type StockAction, type StockPack } from '../lib/pharmacy'
import sampleNotice from '../lib/sample-notice.json'

const notice = sampleNotice as RecallNotice
const codes = import.meta.glob<string>('../assets/samples/pharmacy/*.png', { eager: true, import: 'default' })
const codeImage = (p: DemoPack) => codes[`../assets/samples/pharmacy/${p.serial}.png`]

/** A synthetic GLN (GS1 prefix 952, reserved for demonstrations) for this pharmacy. */
const GLN = `https://id.gs1.org/414/952000000001${checkDigit('952000000001')}`
const imvs = demoImvs(() => new Date())
const market = ref<PharmacyMarket>('US')
const stock = reactive<Record<PharmacyMarket, Map<string, StockPack>>>({ US: new Map(), EU: new Map() })
const packs = computed(() => [...stock[market.value].values()])

const ACTIONS: { id: StockAction; label: string; markets: PharmacyMarket[] }[] = [
  { id: 'receive', label: 'Receive', markets: ['US', 'EU'] },
  { id: 'dispense', label: 'Dispense', markets: ['US', 'EU'] },
  { id: 'quarantine', label: 'Quarantine', markets: ['US', 'EU'] },
  { id: 'destroy', label: 'Destroy', markets: ['US', 'EU'] },
  { id: 'return', label: 'Undo supply', markets: ['EU'] },
]
const action = ref<StockAction>('receive')
const hero = computed(() => DELIVERY[market.value][0]!)
const JOURNEY = [
  { step: 'receiving', what: 'Received', note: 'Scanned in from the wholesaler' },
  { step: 'dispensing', what: 'Dispensed', note: 'Handed to a patient' },
  { step: 'holding', what: 'Quarantined', note: 'Held back when its lot is recalled', bad: true },
  { step: 'destroying', what: 'Destroyed', note: 'Taken out of the supply chain for good', bad: true },
]
const actions = computed(() => ACTIONS.filter((a) => a.markets.includes(market.value)))

function setMarket(m: PharmacyMarket) {
  market.value = m
  if (!actions.value.some((a) => a.id === action.value)) action.value = 'receive'
  last.value = undefined
}

/** US: named in the FDA notice this page carries. EU: a batch the national system flags as recalled. */
function isRecalled(p: { gtin: string; lot?: string }): boolean {
  if (market.value === 'EU') return imvs.recalledBatches().has(`${p.gtin}|${p.lot}`)
  const code = codeFromGtin(notice, p.gtin)
  return !!code && checkPack(notice, code, p.lot ?? '') === 'affected'
}

const last = ref<{ scan: Scan; action: StockAction; result: StationResult }>()
const busy = ref(false)

async function run(scan: Scan, act = action.value) {
  busy.value = true
  const book = stock[market.value]
  const pack = [...book.values()].find((p) => p.gtin === scan.gtin && p.serial === scan.serial)
  const result = await runStation({
    action: act,
    scan,
    pack,
    name: PRODUCTS[scan.gtin] ?? `GTIN ${scan.gtin}`,
    market: market.value,
    recalled: isRecalled(scan),
    imvs,
    at: { gln: GLN, now: new Date() },
  })
  if (result.ok) book.set(result.pack.id, result.pack)
  last.value = { scan, action: act, result }
  busy.value = false
  return result
}

const useCode = (p: DemoPack) => run(parseScan(elementString(p))!)

const traces = computed(() => traceRecall(packs.value, isRecalled))
async function quarantineAll(t: (typeof traces.value)[number]) {
  for (const p of t.packs.filter((x) => x.state === 'in_stock')) await run({ gtin: p.gtin, serial: p.serial, lot: p.lot, expiry: p.expiry }, 'quarantine')
}

const counts = computed(() => ({
  in_stock: packs.value.filter((p) => p.state === 'in_stock').length,
  dispensed: packs.value.filter((p) => p.state === 'dispensed').length,
  quarantined: packs.value.filter((p) => p.state === 'quarantined').length,
}))

const STATE: Record<StockPack['state'], string> = { in_stock: 'In stock', dispensed: 'Dispensed', quarantined: 'Quarantined', destroyed: 'Destroyed' }
const DONE: Record<StockAction, string> = { receive: 'received', dispense: 'dispensed', quarantine: 'quarantined', destroy: 'destroyed', return: 'put back' }
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/** The counter's answer in plain words. */
const verdict = computed(() => {
  if (!last.value) return null
  const { result: r, action: a } = last.value
  const eu = market.value === 'EU'
  if (r.ok) {
    if (r.warning === 'recalled') return { tone: 'bad', title: 'Received, but this lot is recalled.', body: 'Quarantine it now. It must not be dispensed.' }
    if (r.warning === 'expired') return { tone: 'bad', title: 'Received, but this pack has expired.', body: 'Keep it out of saleable stock and destroy it.' }
    const body: Record<StockAction, string> = {
      receive: eu ? 'The national system says the pack is active. Recorded as an EPCIS receiving event.' : 'Recorded as an EPCIS receiving event against this pack’s serial.',
      dispense: eu ? 'Decommissioned as supplied in the national system. You can undo this here for ten days.' : 'Recorded as an EPCIS dispensing event.',
      quarantine: 'Kept apart from saleable stock and recorded with the disposition “recalled”.',
      destroy: eu ? 'Decommissioned as destroyed in the national system. This cannot be undone.' : 'Recorded as an EPCIS destroying event.',
      return: 'The supply was undone in the national system. The pack is saleable again.',
    }
    return { tone: 'ok', title: `Pack ${DONE[a]}.`, body: body[a] }
  }
  switch (r.why) {
    case 'not_serialised':
      return { tone: 'ask', title: 'This code has no serial number.', body: 'Scan the square 2D code. Tracing each pack needs its serial, which the line barcode does not carry.' }
    case 'wrong_state':
      if (!r.state) return { tone: 'ask', title: 'This pack is not in your stock.', body: 'Receive it first.' }
      if (r.state === 'in_stock' && a === 'receive') return { tone: 'ask', title: 'Already in stock.', body: 'A second scan of the same pack records nothing.' }
      return { tone: 'ask', title: `This pack is ${STATE[r.state].toLowerCase()}.`, body: `It cannot be ${DONE[a]} from there.` }
    case 'recalled_lot':
      return { tone: 'bad', title: 'Do not dispense. This lot is recalled.', body: 'Quarantine it, and give the patient a pack from another lot.' }
    case 'expired':
      return { tone: 'bad', title: 'Do not dispense. This pack has expired.', body: 'Destroy it.' }
    case 'fmd': {
      const v = r.verification
      if (v?.result === 'alert') {
        const what = {
          unknown_pack: 'does not know this serial number',
          unknown_product: 'does not know this product code',
          lot_mismatch: 'has a different batch number for this pack',
          expiry_mismatch: 'has a different expiry date for this pack',
        }[v.alert]
        return { tone: 'bad', title: 'Alert: possible falsified medicine.', body: `The national system ${what}. Do not supply it. Keep it apart and report it to the HPRA.` }
      }
      if (v?.result === 'inactive') {
        return v.sameLocation
          ? { tone: 'ask', title: `Already ${v.reason} here.`, body: `This pharmacy decommissioned it on ${day(v.at)}.` }
          : { tone: 'bad', title: `Alert: already ${v.reason} by another pharmacy.`, body: `It left the supply chain on ${day(v.at)}. Do not supply it. Keep it apart and report it to the HPRA.` }
      }
      const refusal = {
        alert: 'The national system raised an alert for this pack. Do not supply it.',
        already_inactive: 'The national system says this pack is already decommissioned.',
        recalled: 'The national system refuses: the batch is recalled. It may be destroyed, not supplied.',
        expired: 'The national system refuses: the pack has expired.',
        not_inactive: 'The pack is still active. There is nothing to undo.',
        other_location: 'Only the pharmacy that supplied it can undo the supply.',
        too_late: 'More than ten days have passed. The supply can no longer be undone.',
        destroyed: 'A destroyed pack cannot be put back.',
      }[r.refusal ?? 'alert']
      return { tone: 'bad', title: 'Refused by the national system.', body: refusal }
    }
  }
  return null
})

function downloadEpcis() {
  const blob = new Blob([JSON.stringify(epcisDocument(packs.value, new Date()), null, 2)], { type: 'application/ld+json' })
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `recallcheck-epcis-${market.value.toLowerCase()}.jsonld` })
  a.click()
  URL.revokeObjectURL(a.href)
}

const root = ref<HTMLElement>()
let unwire: (() => void) | undefined
onMounted(() => root.value && (unwire = wireMotion(root.value)))
onBeforeUnmount(() => unwire?.())
</script>

<template>
  <article ref="root" class="pharmacy">
    <header class="wrap head">
      <div class="hero">
      <div>
      <p class="tag live" data-scramble>Pharmacy mode</p>
      <h1 data-split="load">Scan it in. Check it. Trace the recall.</h1>
      <p class="lede">
        Every pack has its own serial number in the square code. Scan it on the way in and on the way out, and RecallCheck keeps a
        record of each pack that a recall can be traced through.
      </p>

      <div class="markets" role="radiogroup" aria-label="Market">
        <button type="button" role="radio" :aria-checked="market === 'US'" @click="setMarket('US')">
          <span class="mono">United States</span> DSCSA package tracing
        </button>
        <button type="button" role="radio" :aria-checked="market === 'EU'" @click="setMarket('EU')">
          <span class="mono">Ireland</span> EU FMD verification
        </button>
      </div>
      </div>

      <figure class="label" :aria-label="`What the square code on a pack holds: product code ${hero.gtin}, expiry ${hero.expiry}, lot ${hero.lot} and serial ${hero.serial}, which belongs to this one pack.`">
        <figcaption class="mono">What the square code holds</figcaption>
        <div class="carton" aria-hidden="true">
          <p class="c-name">{{ PRODUCTS[hero.gtin] }}</p>
          <div class="c-body">
            <div class="c-code">
              <img :src="codeImage(hero)" alt="" width="112" height="112" />
              <span class="c-beam" />
            </div>
            <ul class="c-fields">
              <li><span class="mono ai">(01)</span><span class="mono v">{{ hero.gtin }}</span><span class="what">Product code</span></li>
              <li><span class="mono ai">(17)</span><span class="mono v">{{ hero.expiry.slice(2).replaceAll('-', '') }}</span><span class="what">Expiry</span></li>
              <li><span class="mono ai">(10)</span><span class="mono v">{{ hero.lot }}</span><span class="what">Lot</span></li>
              <li class="hot"><span class="mono ai">(21)</span><span class="mono v">{{ hero.serial }}</span><span class="what">Serial: this pack only</span></li>
            </ul>
          </div>
        </div>
      </figure>
      </div>

      <dl class="facts">
        <div><dt>In stock</dt><dd class="mono">{{ counts.in_stock }}</dd></div>
        <div><dt>Dispensed</dt><dd class="mono">{{ counts.dispensed }}</dd></div>
        <div><dt>Quarantined</dt><dd class="mono">{{ counts.quarantined }}</dd></div>
        <div><dt>Recalled lots held</dt><dd class="mono">{{ traces.length }}</dd></div>
      </dl>
    </header>

    <section class="wrap block counter">
      <div class="panel">
        <p class="tag">01 · The counter</p>
        <h2>Choose what you are doing, then scan.</h2>
        <div class="actions" role="radiogroup" aria-label="Action">
          <button v-for="a in actions" :key="a.id" type="button" role="radio" :aria-checked="action === a.id" @click="action = a.id">
            {{ a.label }}
          </button>
        </div>
        <ScanPanel @scanned="(s) => run(s)" />
        <div role="status" aria-live="polite">
          <div v-if="verdict && last" class="verdict" :class="verdict.tone">
            <p class="v-title">{{ verdict.title }}</p>
            <p>{{ verdict.body }}</p>
            <p class="mono v-scan">
              GTIN {{ last.scan.gtin }}<template v-if="last.scan.lot"> · lot {{ last.scan.lot }}</template
              ><template v-if="last.scan.serial"> · serial {{ last.scan.serial }}</template>
            </p>
          </div>
          <div v-else class="verdict idle">
            <p class="v-title">The answer appears here.</p>
            <p>Scan a pack from today’s delivery: RecallCheck says whether to shelve it, hand it over or hold it back.</p>
            <ol class="mono idle-steps">
              <li><span>01</span> Choose what you are doing</li>
              <li><span>02</span> Scan the square code</li>
              <li><span>03</span> Read the answer</li>
            </ol>
          </div>
        </div>
      </div>

      <div class="delivery">
        <p class="tag">Today’s delivery</p>
        <p class="note">
          Synthetic packs. Scan a code from this screen with a phone, upload it, or press “Scan this”.
          <template v-if="market === 'US'">The product code is the real one from FDA recall D-0194-2027.</template>
          <template v-else>Codes use GS1 prefix 952, which is reserved for demonstrations, and are checked against a mock national system.</template>
        </p>
        <ul class="packs">
          <li v-for="p in DELIVERY[market]" :key="p.serial">
            <img :src="codeImage(p)" :alt="`GS1 DataMatrix for pack ${p.serial}`" width="72" height="72" />
            <div>
              <p class="p-name">{{ PRODUCTS[p.gtin] }}</p>
              <p class="mono p-code">Lot {{ p.lot }} · {{ p.serial }}</p>
              <p class="p-note">{{ p.note }}</p>
            </div>
            <div class="p-actions">
              <button type="button" class="btn ghost" :disabled="busy" @click="useCode(p)">Scan this</button>
              <a :href="codeImage(p)" :download="`${p.serial}.png`" class="mono">Download</a>
            </div>
          </li>
        </ul>
      </div>
    </section>

    <section class="wrap block">
      <div class="tracer">
        <div>
          <p class="tag">02 · Recall tracer</p>
          <h2>Where did the recalled lot go?</h2>
          <p v-if="!traces.length" class="note">
            No recalled lot in stock.
            <template v-if="market === 'US'">Receive a pack from lot PK25110035 to trace it.</template>
            <template v-else>Receive a pack from batch SYN-A102 to trace it.</template>
          </p>
        </div>
        <figure class="journey">
          <figcaption class="mono">Each scan is an EPCIS 2.0 event</figcaption>
          <ol>
            <li v-for="j in JOURNEY" :key="j.step" :class="{ bad: j.bad }">
              <span class="mono step">{{ j.step }}</span>
              <span class="j-what">{{ j.what }}</span>
              <span class="j-note">{{ j.note }}</span>
            </li>
          </ol>
        </figure>
      </div>
      <div v-for="t in traces" :key="t.gtin + t.lot" class="trace">
        <div class="t-head">
          <div>
            <p class="t-name">{{ t.name }}</p>
            <p class="mono">
              Lot {{ t.lot }} ·
              <RouterLink v-if="market === 'US'" to="/recall/sample">FDA recall {{ notice.sourceId }}, {{ notice.classification }}</RouterLink>
              <template v-else>batch recalled in the national system</template>
            </p>
          </div>
          <button v-if="t.counts.in_stock" type="button" class="btn" :disabled="busy" @click="quarantineAll(t)">
            Quarantine the {{ t.counts.in_stock }} in stock
          </button>
        </div>
        <ol class="flow">
          <li :class="{ hot: t.counts.in_stock }"><span class="mono n">{{ t.counts.in_stock }}</span> on the shelf</li>
          <li><span class="mono n">{{ t.counts.quarantined }}</span> quarantined</li>
          <li :class="{ hot: t.counts.dispensed }"><span class="mono n">{{ t.counts.dispensed }}</span> dispensed</li>
          <li><span class="mono n">{{ t.counts.destroyed }}</span> destroyed</li>
        </ol>
        <p v-if="t.counts.dispensed" class="note">
          {{ t.counts.dispensed }} {{ t.counts.dispensed === 1 ? 'pack has' : 'packs have' }} left the pharmacy. Your dispensing record says
          who received them; contact them. Households that saved this pack in RecallCheck are alerted on their own, and the pharmacy never
          sees who they are.
        </p>
      </div>
    </section>

    <section class="wrap block">
      <div class="ledger-head">
        <div>
          <p class="tag">03 · Stock ledger</p>
          <h2>Every pack, every event.</h2>
        </div>
        <button type="button" class="btn ghost" :disabled="!packs.length" @click="downloadEpcis">Download EPCIS 2.0</button>
      </div>
      <div v-if="!packs.length" class="table ghost">
        <table aria-hidden="true">
          <thead>
            <tr><th>Pack</th><th>Lot</th><th>Serial</th><th>Expiry</th><th>State</th><th>Events</th></tr>
          </thead>
          <tbody>
            <tr v-for="r in 3" :key="r"><td v-for="c in 6" :key="c"><span class="bar" :style="{ width: `${40 + ((r * 7 + c * 13) % 50)}%` }" /></td></tr>
          </tbody>
        </table>
        <p class="note ghost-note">Nothing received yet. Scan a pack in at the counter and each of its events appears here.</p>
      </div>
      <div v-else class="table">
        <table>
          <thead>
            <tr><th>Pack</th><th>Lot</th><th>Serial</th><th>Expiry</th><th>State</th><th>Events</th></tr>
          </thead>
          <tbody>
            <tr v-for="p in packs" :key="p.id" :class="{ recalled: isRecalled(p) }">
              <td>{{ p.name }}</td>
              <td class="mono">{{ p.lot }}</td>
              <td class="mono">{{ p.serial }}</td>
              <td class="mono">{{ p.expiry }}</td>
              <td><span class="state mono" :class="p.state">{{ STATE[p.state] }}</span></td>
              <td>
                <details>
                  <summary class="mono">{{ p.events.map((e) => e.bizStep).join(' → ') }}</summary>
                  <pre class="mono">{{ JSON.stringify(p.events, null, 2) }}</pre>
                </details>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </article>
</template>

<style scoped>
.pharmacy {
  padding-bottom: var(--section);
}
.head {
  padding-top: clamp(40px, 7vw, 96px);
}
h1 {
  font-size: clamp(1.9rem, 7.4vw, 5rem);
  hyphens: auto;
  overflow-wrap: break-word;
  line-height: 0.98;
  margin: 0.7rem 0 0.6rem;
  max-width: 16ch;
}
h2 {
  font-size: clamp(1.5rem, 3vw, 2.3rem);
  line-height: 1.05;
  margin: 0.6rem 0 1rem;
  max-width: 22ch;
}
.lede {
  color: var(--ink-soft);
  font-size: 1.1rem;
  max-width: var(--measure);
}
.note {
  color: var(--ink-soft);
  font-size: 0.92rem;
  max-width: 62ch;
}
.block {
  padding-top: var(--section);
}

.markets,
.actions {
  display: flex;
  flex-wrap: wrap;
  border: 1px solid var(--rule);
  width: fit-content;
  max-width: 100%;
}
.markets {
  margin-top: 1.8rem;
}
.markets button,
.actions button {
  font: inherit;
  color: var(--ink);
  background: transparent;
  border: 0;
  border-right: 1px solid var(--rule);
  padding: 0.75rem 1.1rem;
  cursor: pointer;
  text-align: left;
}
.markets button:last-child,
.actions button:last-child {
  border-right: 0;
}
.markets button span {
  display: block;
  font-size: 0.72rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
}
.markets [aria-checked='true'],
.actions [aria-checked='true'] {
  background: var(--seal);
  color: var(--on-seal);
}
.actions {
  margin-bottom: 1.2rem;
}
.actions button {
  font: 500 0.8rem/1 var(--mono);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.facts {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  border-top: 1px solid var(--rule);
  margin-top: clamp(28px, 4vw, 48px);
}
.facts div {
  padding: 1rem 1.2rem 1.2rem;
  border-right: 1px solid var(--rule-soft);
}
.facts div:first-child {
  padding-left: 0;
}
.facts div:last-child {
  border-right: 0;
}
dt {
  font: 500 0.72rem/1.4 var(--mono);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--ink-soft);
}
dd {
  margin: 0.4rem 0 0;
  font-size: clamp(1.6rem, 3vw, 2.4rem);
}

.counter {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
  gap: clamp(24px, 4vw, 64px);
  align-items: start;
}
.verdict {
  margin-top: 1.4rem;
  padding: 1rem 1.1rem;
  border: 1px solid;
  border-left-width: 4px;
}
.verdict.bad {
  border-color: var(--bad);
  background: color-mix(in srgb, var(--bad) 7%, var(--card));
}
.verdict.ok {
  border-color: var(--ok);
  background: color-mix(in srgb, var(--ok) 7%, var(--card));
}
.verdict.ask {
  border-color: var(--seal);
  background: color-mix(in srgb, var(--seal) 6%, var(--card));
}
.verdict.idle {
  border-style: dashed;
  border-color: var(--rule-soft);
  border-left: 4px solid var(--seal);
  color: var(--ink-soft);
}
.idle-steps {
  list-style: none;
  margin: 1rem 0 0;
  padding: 0;
  display: grid;
  gap: 0.4rem;
  font-size: 0.76rem;
}
.idle-steps span {
  color: var(--seal-deep);
  margin-right: 0.5rem;
}
.verdict p {
  margin: 0;
}
.v-title {
  font-weight: 600;
  margin-bottom: 0.3rem !important;
}
.v-scan {
  margin-top: 0.6rem !important;
  font-size: 0.74rem;
  color: var(--ink-soft);
  overflow-wrap: anywhere;
}

.delivery {
  border: 1px solid var(--rule);
  background: var(--card);
  padding: 1.2rem;
}
.packs {
  list-style: none;
  padding: 0;
  margin: 1rem 0 0;
}
.packs li {
  display: grid;
  grid-template-columns: 72px minmax(0, 1fr) auto;
  gap: 0.9rem;
  align-items: center;
  padding: 0.8rem 0;
  border-top: 1px solid var(--rule-soft);
}
.packs img {
  image-rendering: pixelated;
  background: #fff;
  padding: 4px;
}
.packs p {
  margin: 0;
}
.p-name {
  font-weight: 600;
  font-size: 0.92rem;
}
.p-code {
  font-size: 0.74rem;
  margin-top: 0.15rem !important;
}
.p-note {
  color: var(--ink-soft);
  font-size: 0.82rem;
}
.p-actions {
  display: grid;
  gap: 0.4rem;
  justify-items: end;
  font-size: 0.74rem;
}
.p-actions .btn {
  padding: 0.5rem 0.8rem;
  font-size: 0.74rem;
}

.trace {
  border: 1px solid var(--rule);
  border-left: 4px solid var(--bad);
  background: var(--card);
  padding: 1.2rem;
  margin-top: 1.2rem;
}
.t-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 1rem;
  align-items: start;
}
.t-head p {
  margin: 0;
}
.t-name {
  font-weight: 600;
}
.t-head .mono {
  font-size: 0.78rem;
  color: var(--ink-soft);
}
.flow {
  list-style: none;
  padding: 0;
  margin: 1.2rem 0 0.4rem;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  border: 1px solid var(--rule-soft);
}
.flow li {
  padding: 0.8rem 1rem;
  border-right: 1px solid var(--rule-soft);
  color: var(--ink-soft);
  font-size: 0.85rem;
}
.flow li:last-child {
  border-right: 0;
}
.flow .n {
  display: block;
  font-size: 1.8rem;
  color: var(--ink);
}
.flow li.hot .n {
  color: var(--bad);
}

.hero {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
  gap: clamp(28px, 5vw, 80px);
  align-items: center;
}
.label {
  margin: 0;
}
.label figcaption,
.journey figcaption {
  font-size: 0.7rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ink-soft);
  margin-bottom: 0.8rem;
}
.carton {
  background: var(--card);
  border: 1px solid var(--rule);
  box-shadow: 14px 14px 0 -1px var(--amber);
  border-top: 8px solid var(--amber);
  padding: 1.1rem 1.2rem 1.3rem;
}
.c-name {
  font-weight: 700;
  margin: 0 0 1rem;
  padding-bottom: 0.7rem;
  border-bottom: 1px solid var(--rule-soft);
}
.c-body {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 1.1rem;
  align-items: center;
}
.c-code {
  position: relative;
  padding: 6px;
  background: #fff;
  border: 1px solid var(--rule-soft);
  line-height: 0;
  overflow: hidden;
}
.c-code img {
  width: 112px;
  height: 112px;
  image-rendering: pixelated;
}
.c-beam {
  position: absolute;
  inset: 0 0 auto;
  height: 2px;
  background: var(--seal);
  box-shadow: 0 0 12px 2px color-mix(in srgb, var(--seal) 60%, transparent);
  animation: beam 2.6s var(--ease) infinite alternate;
}
@keyframes beam {
  from { transform: translateY(6px); }
  to { transform: translateY(116px); }
}
@media (prefers-reduced-motion: reduce) {
  .c-beam { display: none; }
}
.c-fields {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.45rem;
}
.c-fields li {
  display: grid;
  grid-template-columns: 2.6em minmax(0, auto) 1fr;
  gap: 0.6rem;
  align-items: baseline;
  font-size: 0.82rem;
}
.ai {
  color: var(--ink-soft);
}
.v {
  overflow-wrap: anywhere;
}
.what {
  font-size: 0.72rem;
  color: var(--seal-deep);
  text-align: right;
}
.c-fields li.hot .v {
  background: color-mix(in srgb, var(--seal) 14%, transparent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--seal) 14%, transparent);
}
.tracer {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: clamp(28px, 5vw, 80px);
  align-items: start;
}
.journey {
  margin: 0;
}
.journey ol {
  list-style: none;
  margin: 0;
  padding: 0;
  border-left: 2px solid var(--rule-soft);
}
.journey li {
  position: relative;
  display: grid;
  grid-template-columns: 7.5em minmax(0, 1fr);
  column-gap: 1rem;
  padding: 0.55rem 0 0.55rem 1.4rem;
}
.journey li::before {
  content: '';
  position: absolute;
  left: -6px;
  top: 0.95rem;
  width: 10px;
  height: 10px;
  background: var(--paper);
  border: 2px solid var(--seal);
}
.journey li.bad::before {
  border-color: var(--bad);
}
.step {
  grid-row: span 2;
  font-size: 0.74rem;
  color: var(--ink-soft);
  padding-top: 0.15rem;
}
.j-what {
  font-weight: 600;
}
.j-note {
  font-size: 0.86rem;
  color: var(--ink-soft);
}
.table.ghost {
  border-style: dashed;
  border-color: var(--rule-soft);
}
.ghost .bar {
  display: block;
  height: 0.6rem;
  background: var(--rule-soft);
  opacity: 0.6;
}
.ghost-note {
  margin: 0;
  padding: 0.9rem;
}

.ledger-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: end;
  gap: 1rem;
}
.table {
  overflow-x: auto;
  border: 1px solid var(--rule);
}
table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.86rem;
}
th,
td {
  text-align: left;
  padding: 0.7rem 0.9rem;
  border-bottom: 1px solid var(--rule-soft);
  vertical-align: top;
}
th {
  font: 500 0.7rem/1.4 var(--mono);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--ink-soft);
}
tr.recalled td:first-child {
  box-shadow: inset 4px 0 0 var(--bad);
}
.state {
  font-size: 0.72rem;
  text-transform: uppercase;
  padding: 0.2em 0.5em;
  border: 1px solid var(--rule);
  white-space: nowrap;
}
.state.quarantined,
.state.destroyed {
  border-color: var(--bad);
  color: var(--bad);
}
.state.dispensed {
  border-color: var(--ok);
}
summary {
  cursor: pointer;
  font-size: 0.74rem;
}
pre {
  font-size: 0.7rem;
  max-width: 46ch;
  overflow-x: auto;
  white-space: pre;
}

@media (max-width: 860px) {
  .counter,
  .hero,
  .tracer {
    grid-template-columns: 1fr;
  }
  .facts,
  .flow {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .facts div:nth-child(3) {
    padding-left: 0;
  }
}
@media (max-width: 520px) {
  .c-body {
    grid-template-columns: 1fr;
  }
  .c-code {
    justify-self: start;
  }
  .packs li {
    grid-template-columns: 56px minmax(0, 1fr);
  }
  .packs img {
    width: 56px;
    height: 56px;
  }
  .p-actions {
    grid-column: 2;
    grid-auto-flow: column;
    justify-content: start;
    align-items: center;
    gap: 1rem;
  }
}
</style>
