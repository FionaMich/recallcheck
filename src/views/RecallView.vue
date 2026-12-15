<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import type { RecallNotice } from '../../amplify/functions/shared/notice'
import PackBottle3D from '../components/PackBottle3D.vue'
import AlertPhone from '../components/AlertPhone.vue'
import PicIcon, { type PictogramName } from '../components/PicIcon.vue'
import ScanPanel from '../components/ScanPanel.vue'
import SealMark from '../components/SealMark.vue'
import { gsap, reducedMotion, ScrollTrigger, wireMotion } from '../lib/motion'
import { publicApiUrl } from '../lib/outputs'
import { codeFromGtin, type Scan } from '../lib/gs1'
import { checkPack, type PackResult } from '../lib/pack'
import sampleNotice from '../lib/sample-notice.json'
import testCode from '../assets/samples/D-0194-2027-datamatrix.png'

const route = useRoute()
const notice = ref<RecallNotice>()
const problem = ref('')
const isSample = computed(() => route.params.hash === 'sample')
const receipt = computed(() => (typeof route.query.receipt === 'string' && /^[0-9a-f]{64}$/.test(route.query.receipt) ? route.query.receipt : ''))

async function load(hash: string) {
  notice.value = undefined
  problem.value = ''
  if (hash === 'sample') return (notice.value = sampleNotice as RecallNotice)
  if (!/^[0-9a-f]{64}$/.test(hash)) return (problem.value = 'A recall link ends in the notice’s 64-character fingerprint.')
  if (!publicApiUrl) return (problem.value = 'This build has no public API address configured.')
  try {
    const res = await fetch(`${publicApiUrl}/notices/${hash}`)
    if (res.status === 404) return (problem.value = 'No recall notice has this fingerprint.')
    if (!res.ok) throw new Error(String(res.status))
    notice.value = (await res.json()) as RecallNotice
  } catch {
    problem.value = 'The recall archive did not answer. Try again in a minute.'
  }
}
watch(() => route.params.hash as string, load, { immediate: true })

/* The notice, in plain words. */
const strength = computed(() => (notice.value?.description.split(',').slice(1, 3).join(',').trim() ?? ''))
const code = computed(() => notice.value?.products[0]?.code ?? '')
const firstLot = computed(() => notice.value?.lots[0] ?? '')
const CLASSES: Record<string, string> = {
  'Class I': 'The most serious kind: using the product could cause serious harm.',
  'Class II': 'Using the product could cause a temporary or treatable health problem; serious harm is unlikely.',
  'Class III': 'Using the product is unlikely to cause a health problem; it breaks a rule on how medicines are made or labelled.',
  'Type I': 'The most serious kind: using the product could cause serious harm or death.',
  'Type II': 'Using the product could cause a temporary or treatable health problem; serious harm is unlikely.',
  'Type III': 'Using the product is unlikely to cause a health problem.',
  'DHPC: quality defect': 'A letter to doctors and pharmacists about a fault in how some batches were made.',
}
const SOURCE: Record<RecallNotice['source'], string> = { openFDA: 'FDA', HealthCanada: 'Health Canada', TGA: 'TGA', HPRA: 'HPRA', EMA: 'EMA' }
/** NDC in the US, DIN in Canada; EU letters name the medicine, not a pack code. */
const system = computed(() => notice.value?.products[0]?.system ?? (notice.value?.market === 'EU' ? null : 'NDC'))
const STATUS: Record<RecallNotice['status'], [string, string]> = {
  ongoing: ['Ongoing', 'The firm is still recovering stock.'],
  completed: ['Completed', 'The firm has recovered the stock it could.'],
  terminated: ['Closed', 'The regulator has ended the recall.'],
  withdrawn: ['Withdrawn', 'The regulator has taken this notice back.'],
}
const REPORT: Record<string, { name: string; url: string }> = {
  US: { name: 'FDA MedWatch', url: 'https://www.fda.gov/safety/medwatch-fda-safety-information-and-adverse-event-reporting-program' },
  IE: { name: 'the HPRA', url: 'https://www.hpra.ie/homepage/about-us/report-an-issue' },
  CA: { name: 'Health Canada', url: 'https://www.canada.ca/en/health-canada/services/drugs-health-products/medeffect-canada/adverse-reaction-reporting.html' },
  EU: { name: 'your national medicines authority', url: 'https://www.ema.europa.eu/en/partners-networks/eu-partners/eu-member-states/national-competent-authorities-human' },
}
const report = computed(() => REPORT[notice.value?.market ?? 'US'] ?? REPORT.US!)
const date = (iso: string) => (iso ? new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : 'Date not given')
const fingerprint = computed(() => notice.value?.sourceHash.match(/.{8}/g) ?? [])

/* Is my pack affected? Runs in this page only. */
const typedCode = ref('')
const typedLot = ref('')
const focus = ref<'code' | 'lot' | null>(null)
const result = ref<PackResult | null>(null)
const scan = ref(0)

function check() {
  if (!notice.value) return
  result.value = checkPack(notice.value, typedCode.value, typedLot.value)
  scan.value++
}
async function tryRecalled() {
  typedCode.value = code.value
  typedLot.value = firstLot.value
  await nextTick() // let the reset-on-typing watcher run first
  check()
}
watch([typedCode, typedLot], () => (result.value = null))

/* A scanned pack fills the fields, then checks; a pack the notice does not name says so. */
const scanned = ref<Scan>()
async function onScan(s: Scan) {
  if (!notice.value) return
  scanned.value = s
  const code = codeFromGtin(notice.value, s.gtin)
  typedCode.value = code ?? ''
  typedLot.value = s.lot ?? ''
  await nextTick()
  if (code) check()
  else result.value = 'other_product'
}

const marks = computed(() => {
  switch (result.value) {
    case 'affected':
      return { code: 'bad', lot: 'bad' } as const
    case 'lot_not_listed':
      return { code: 'bad', lot: 'ok' } as const
    case 'other_product':
    case 'related_product':
      return { code: 'ok', lot: '' } as const
    default:
      return { code: '', lot: '' } as const
  }
})

const verdicts: Record<PackResult, { tone: 'bad' | 'ok' | 'ask'; title: string; body: string }> = {
  affected: {
    tone: 'bad',
    title: 'Your pack is named in this recall.',
    body: 'Do not change how you take it on your own. Speak to your pharmacist today and take the pack with you.',
  },
  check_lot: {
    tone: 'ask',
    title: 'This product is named. Now check the lot.',
    body: 'Only some lots are recalled. The lot number is printed next to EXP on the label or the bottom of the box.',
  },
  lot_not_listed: {
    tone: 'ok',
    title: 'Your lot is not listed.',
    body: 'This product is named, but only the lots below are recalled. If you are not sure you read the lot right, speak to your pharmacist.',
  },
  related_product: {
    tone: 'ask',
    title: 'Not named, but a related product is.',
    body: 'Another strength or pack size from the same maker is in this recall. Speak to your pharmacist to be sure.',
  },
  other_product: {
    tone: 'ok',
    title: 'This recall does not name that product.',
    body: 'Check the code again against the top of the label. Other recalls may still apply: saving your packs in RecallCheck checks them all, every hour.',
  },
  bad_code: {
    tone: 'ask',
    title: 'That does not look like an NDC.',
    body: 'An NDC is 10 digits in three groups, such as 51991-817-01. It is printed near the top of the label.',
  },
}
const verdict = computed(() => (result.value ? verdicts[result.value] : null))

/* What to do: a checklist kept in memory only. */
const steps = computed(() => [
  { icon: 'search', title: 'Find every pack', body: 'Cupboard, bag, spares, and packs you collect for someone else.' },
  { icon: 'barcode', title: 'Check the code and lot', body: 'Match every digit: one strength can be recalled and another not.' },
  { icon: 'pack', title: 'Keep the pack', body: 'Do not bin it. The pharmacy may ask for it.' },
  { icon: 'pharmacist', title: 'Speak to your pharmacist', body: 'Say which pack you have. Do not change how you take your medicine on your own.', key: true },
  { icon: 'flag', title: 'Report a problem', body: `If it affected you, tell your doctor and report it to ${report.value.name}.`, link: report.value },
  { icon: 'bell', title: 'Hear about the next one first', body: 'Save your packs. The Watcher reads every notice within the hour.', to: '/app' },
] satisfies { icon: PictogramName; title: string; body: string; key?: boolean; link?: unknown; to?: string }[])
const done = ref<Set<number>>(new Set())
const toggle = (i: number) => {
  const next = new Set(done.value)
  if (next.has(i)) next.delete(i)
  else next.add(i)
  done.value = next
}
const progress = computed(() => done.value.size / steps.value.length)

const timeline = computed(() => {
  const n = notice.value
  if (!n) return []
  return [
    { when: date(n.recallDate), what: n.firm ? `${n.firm} starts the recall` : 'The recall starts', detail: 'Wholesalers and pharmacies stop supplying the lots.' },
    { when: date(n.reportDate), what: `${SOURCE[n.source]} publishes the notice`, detail: `${n.classification}, reference ${n.sourceId}.` },
    { when: n.market === 'US' ? 'Within the hour' : 'Within 12 hours', what: 'RecallCheck reads it and checks saved packs', detail: 'Code, not a model, matches codes and lots.' },
    { when: 'Now', what: STATUS[n.status][0], detail: STATUS[n.status][1], now: true },
  ]
})

/* Motion: wired once the notice is on the page. */
const root = ref<HTMLElement>()
let unwire: (() => void) | undefined
let rail: ScrollTrigger | undefined
watch(notice, async (n) => {
  unwire?.()
  rail?.kill()
  if (!n) return
  await nextTick()
  if (!root.value) return
  unwire = wireMotion(root.value)
  const fill = root.value.querySelector('.tl-fill')
  if (fill && !reducedMotion()) {
    rail = ScrollTrigger.create({
      trigger: root.value.querySelector('.tl'),
      start: 'top 75%',
      end: 'bottom 60%',
      scrub: 0.6,
      animation: gsap.fromTo(fill, { scaleY: 0 }, { scaleY: 1, ease: 'none' }),
    })
  }
})
onBeforeUnmount(() => {
  unwire?.()
  rail?.kill()
})
</script>

<template>
  <section v-if="!notice" class="wrap state">
    <p class="tag">Recall</p>
    <h1>{{ problem ? 'We could not open this recall.' : 'Opening the recall…' }}</h1>
    <p v-if="problem" class="lede" role="alert">{{ problem }}</p>
    <RouterLink v-if="problem" to="/recall/sample" class="btn ghost">See a sample recall</RouterLink>
  </section>

  <article v-else ref="root" class="recall">
    <header class="wrap head">
      <p class="tag live" data-scramble>Recall · {{ notice.classification }} · {{ notice.source }} {{ notice.sourceId }}</p>
      <h1 data-split="load">{{ notice.title }}</h1>
      <p class="lede">{{ strength }}</p>

      <dl class="facts" data-stagger>
        <div>
          <dt>Why</dt>
          <dd>{{ notice.reason }}</dd>
        </div>
        <div>
          <dt>{{ notice.classification }}</dt>
          <dd>{{ CLASSES[notice.classification] ?? 'The regulator’s class for how serious the risk is.' }}</dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd>{{ STATUS[notice.status].join(': ') }}</dd>
        </div>
        <div>
          <dt>Lots named</dt>
          <dd class="mono">{{ notice.lots.length ? notice.lots.join(', ') : 'None listed: every lot of this product' }}</dd>
        </div>
      </dl>

      <nav class="jump mono" aria-label="On this page">
        <a href="#check">01 Check your pack</a>
        <a href="#todo">02 What to do</a>
        <a href="#timeline">03 Timeline</a>
        <a href="#proof">04 Proof</a>
      </nav>
    </header>

    <section v-if="!system" id="check" class="wrap block">
      <p class="tag">01 · Is my pack affected?</p>
      <h2>This letter names the medicine, not pack codes.</h2>
      <p class="lede">
        If you have {{ notice.title }}, the batches concerned are listed in the letter itself. Read it, or ask your pharmacist to check your
        pack’s batch number.
      </p>
      <a :href="notice.url" target="_blank" rel="noopener" class="btn">Read the letter from EMA ↗</a>
    </section>
    <section v-else id="check" class="wrap block check">
      <div class="diagram">
        <PackBottle3D
          :title="notice.title"
          :strength="strength"
          :system="system"
          :code="typedCode || code"
          :lot="typedLot || firstLot"
          :focus="focus"
          :code-mark="marks.code"
          :lot-mark="marks.lot"
          :scan="scan"
        />
      </div>

      <div class="panel">
        <p class="tag">01 · Is my pack affected?</p>
        <h2 data-split>Type or scan your pack.</h2>
        <p class="note">What you type stays in this page. Nothing is sent or saved.</p>

        <form class="fields" @submit.prevent="check">
          <label>
            <span class="mono">Product code ({{ system }})</span>
            <input v-model="typedCode" class="mono" inputmode="numeric" :placeholder="code || '51991-817-01'" autocomplete="off" spellcheck="false" @focus="focus = 'code'" @blur="focus = null" />
          </label>
          <label>
            <span class="mono">Lot number</span>
            <input v-model="typedLot" class="mono" placeholder="Printed next to EXP" autocomplete="off" spellcheck="false" @focus="focus = 'lot'" @blur="focus = null" />
          </label>
          <div class="row">
            <button class="btn" :disabled="!typedCode.trim()">Check my pack</button>
            <button type="button" class="btn ghost plain" @click="tryRecalled">Try the recalled pack</button>
          </div>
        </form>

        <div role="status" aria-live="polite">
        <Transition name="verdict" mode="out-in">
          <div v-if="verdict" :key="result!" class="verdict" :class="verdict.tone">
            <SealMark v-if="verdict.tone !== 'ask'" :size="30" :state="verdict.tone === 'ok' ? 'ok' : 'fail'" />
            <div>
              <p class="v-title">{{ verdict.title }}</p>
              <p>{{ verdict.body }}</p>
              <a v-if="result === 'affected'" href="#todo" class="v-link mono">What to do next →</a>
            </div>
          </div>
        </Transition>
        </div>

        <ScanPanel @scanned="onScan" />
        <p v-if="scanned" class="scanned mono">
          Scanned GTIN {{ scanned.gtin }}<template v-if="scanned.lot"> · lot {{ scanned.lot }}</template
          ><template v-if="scanned.expiry"> · expiry {{ scanned.expiry }}</template
          ><template v-if="scanned.serial"> · serial {{ scanned.serial }}</template>
        </p>
        <figure v-if="isSample" class="testcode">
          <img :src="testCode" width="96" height="96" alt="Test GS1 DataMatrix for the recalled pack: NDC 51991-817-01, lot PK25110035, synthetic serial" />
          <figcaption>
            No pack to hand? Point a phone at this test code, or
            <a :href="testCode" download>download it</a> and upload it. It holds the recalled NDC and lot with a
            synthetic serial number.
          </figcaption>
        </figure>

      </div>
    </section>

    <section id="todo" class="wrap block todo">
      <div class="todo-head">
        <p class="tag">02 · What to do</p>
        <h2 data-split>Six steps, in order.</h2>
        <div class="meter" role="progressbar" :aria-valuenow="done.size" aria-valuemin="0" :aria-valuemax="steps.length" aria-label="Steps done">
          <span :style="{ transform: `scaleX(${progress})` }" />
        </div>
        <p class="mono count">{{ done.size }} of {{ steps.length }} done</p>
      </div>
      <ol class="steps" data-stagger>
        <li v-for="(s, i) in steps" :key="s.title" :class="{ done: done.has(i), key: s.key }">
          <button type="button" class="tick" :aria-pressed="done.has(i)" :aria-label="`Mark “${s.title}” as done`" @click="toggle(i)">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3L12.5 5" /></svg>
          </button>
          <PicIcon :name="s.icon" :size="34" class="s-icon" />
          <div>
            <p class="s-title"><span class="mono">0{{ i + 1 }}</span> {{ s.title }}</p>
            <p class="s-body">{{ s.body }}</p>
            <a v-if="s.link" :href="s.link.url" target="_blank" rel="noopener" class="mono s-link">Report to {{ s.link.name }} ↗</a>
            <RouterLink v-if="s.to" :to="s.to" class="mono s-link">Save your packs →</RouterLink>
          </div>
        </li>
      </ol>
    </section>

    <section id="timeline" class="wrap block timeline">
      <div>
      <p class="tag">03 · Timeline</p>
      <h2 data-split>From the firm to your phone.</h2>
      <div class="tl">
        <span class="tl-rail" aria-hidden="true"><span class="tl-fill" /></span>
        <ol>
        <li v-for="t in timeline" :key="t.what" :class="{ now: t.now }">
          <p class="mono when">{{ t.when }}</p>
          <p class="what">{{ t.what }}</p>
          <p class="detail">{{ t.detail }}</p>
        </li>
        </ol>
      </div>
      </div>
      <AlertPhone :title="notice.title" :strength="strength" :firm="notice.firm" :lot="firstLot" :source-id="notice.sourceId" />
    </section>

    <section id="proof" class="wrap block proof">
      <div>
        <p class="tag">04 · Proof</p>
        <h2 data-split>The notice, fingerprinted.</h2>
        <p class="lede">
          RecallCheck keeps the regulator’s record byte for byte under its SHA-256 fingerprint. Every alert about it carries a
          receipt signed with a key that never leaves AWS KMS, and anyone can check one in their browser.
        </p>
        <div class="row">
          <RouterLink v-if="receipt" :to="`/verify/${receipt}`" class="btn">Verify your alert’s receipt</RouterLink>
          <RouterLink v-else to="/verify" class="btn">Verify a receipt</RouterLink>
          <a :href="notice.url" target="_blank" rel="noopener" class="btn ghost plain">Official record ↗</a>
        </div>
      </div>
      <figure class="print-hash">
        <figcaption class="mono">Notice fingerprint · SHA-256</figcaption>
        <p class="mono hash" data-scramble>{{ fingerprint.join(' ') }}</p>
        <details>
          <summary class="mono">The notice as {{ SOURCE[notice.source] }} wrote it</summary>
          <dl>
            <dt>Product</dt>
            <dd>{{ notice.description }}</dd>
            <dt>Reason</dt>
            <dd>{{ notice.reason }}</dd>
            <dt>Firm</dt>
            <dd>{{ notice.firm }}</dd>
          </dl>
        </details>
      </figure>
    </section>
  </article>
</template>

<style scoped>
.state {
  padding-block: clamp(56px, 10vw, 140px);
  display: grid;
  gap: 1rem;
  justify-items: start;
}
.recall {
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
  font-size: clamp(1.7rem, 3.2vw, 2.6rem);
  line-height: 1.05;
  margin: 0.6rem 0 0.8rem;
  max-width: 20ch;
}
.lede {
  color: var(--ink-soft);
  font-size: 1.1rem;
  max-width: var(--measure);
}
.facts {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  border-top: 1px solid var(--rule);
  margin-top: clamp(28px, 4vw, 48px);
}
.facts div {
  padding: 1rem 1.2rem 1.2rem 0;
  border-right: 1px solid var(--rule-soft);
  padding-left: 1.2rem;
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
}
.jump {
  display: flex;
  flex-wrap: wrap;
  gap: 0 1.6rem;
  border-block: 1px solid var(--rule-soft);
  padding-block: 0.8rem;
  margin-top: 0.4rem;
  font-size: 0.78rem;
}
.jump a {
  color: var(--ink);
  text-decoration: none;
}
.jump a:hover {
  color: var(--seal);
}
.block {
  padding-top: var(--section);
  scroll-margin-top: 24px;
}

/* 01 Check */
.check {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
  gap: clamp(28px, 5vw, 80px);
  align-items: start;
}
.diagram {
  /* Pinned, not centred: the verdict makes the form taller, and a centred bottle would jump down. */
  position: sticky;
  top: 96px;
  background:
    linear-gradient(var(--rule-soft) 1px, transparent 1px) 0 0 / 24px 24px,
    linear-gradient(90deg, var(--rule-soft) 1px, transparent 1px) 0 0 / 24px 24px,
    var(--paper);
  border: 1px solid var(--rule-soft);
  padding: clamp(16px, 3vw, 36px);
}
.note {
  color: var(--ink-soft);
  font-size: 0.92rem;
}
.fields {
  display: grid;
  gap: 1rem;
  margin-top: 1.4rem;
}
.fields label {
  display: grid;
  gap: 0.4rem;
}
.fields label span {
  font-size: 0.72rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
}
.row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
  margin-top: 0.4rem;
}
.scanned {
  font-size: 0.78rem;
  color: var(--ink-soft);
  margin: 0.8rem 0 0;
  overflow-wrap: anywhere;
}
.testcode {
  display: flex;
  gap: 1rem;
  align-items: center;
  margin: 1rem 0 0;
  padding: 0.8rem;
  border: 1px dashed var(--rule-soft);
  font-size: 0.85rem;
  color: var(--ink-soft);
}
.testcode img {
  image-rendering: pixelated;
  background: #fff;
  padding: 6px;
  flex: none;
}
.verdict {
  display: flex;
  gap: 0.9rem;
  align-items: flex-start;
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
.verdict p {
  margin: 0;
}
.v-title {
  font-weight: 700;
  font-size: 1.1rem;
  margin-bottom: 0.3rem !important;
}
.v-link,
.s-link {
  display: inline-block;
  margin-top: 0.6rem;
  font-size: 0.8rem;
  color: var(--seal-deep);
}
.verdict-enter-active,
.verdict-leave-active {
  transition:
    opacity 0.3s var(--ease),
    transform 0.3s var(--ease);
}
.verdict-enter-from {
  opacity: 0;
  transform: translateY(8px);
}
.verdict-leave-to {
  opacity: 0;
}

/* 02 What to do */
.todo {
  display: grid;
  grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.2fr);
  gap: clamp(28px, 5vw, 80px);
  align-items: start;
}
.todo-head {
  position: sticky;
  top: 24px;
}
.meter {
  height: 6px;
  background: var(--rule-soft);
  margin-top: 1.2rem;
}
.meter span {
  display: block;
  height: 100%;
  background: var(--ok);
  transform-origin: left;
  transition: transform 0.5s var(--ease);
}
.count {
  font-size: 0.78rem;
  color: var(--ink-soft);
  margin-top: 0.5rem;
}
.steps {
  list-style: none;
  margin: 0;
  padding: 0;
  border-top: 1px solid var(--rule);
}
.steps li {
  display: grid;
  grid-template-columns: auto auto 1fr;
  align-items: start;
  gap: 1rem;
  padding: 1.2rem 0;
  border-bottom: 1px solid var(--rule-soft);
  transition: opacity 0.3s var(--ease);
}
.steps li.key {
  background: color-mix(in srgb, var(--seal) 6%, transparent);
  padding-inline: 0.9rem;
  border-left: 3px solid var(--seal);
}
.steps li.done .s-title,
.steps li.done .s-body {
  opacity: 0.5;
}
.steps li.done .s-title {
  text-decoration: line-through;
}
.tick {
  width: 28px;
  height: 28px;
  border: 1.5px solid var(--ink);
  background: transparent;
  cursor: pointer;
  display: grid;
  place-items: center;
  padding: 0;
  transition:
    background 0.2s var(--ease),
    border-color 0.2s var(--ease);
}
.tick svg {
  width: 18px;
  fill: none;
  stroke: var(--on-seal);
  stroke-width: 2;
  stroke-dasharray: 14;
  stroke-dashoffset: 14;
  transition: stroke-dashoffset 0.35s var(--ease);
}
.done .tick {
  background: var(--ok);
  border-color: var(--ok);
}
.done .tick svg {
  stroke-dashoffset: 0;
}
.s-icon {
  color: var(--amber);
}
.steps li.key .s-icon {
  color: var(--seal);
}
.s-title {
  font-weight: 700;
  font-size: 1.08rem;
  margin: 0.1rem 0 0.3rem;
}
.s-title .mono {
  color: var(--ink-soft);
  font-weight: 400;
  margin-right: 0.4em;
}
.s-body {
  color: var(--ink-soft);
  margin: 0;
  max-width: 56ch;
}

/* 03 Timeline */
.timeline {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
  gap: clamp(28px, 5vw, 80px);
  align-items: center;
}
.tl {
  position: relative;
  margin-top: 2rem;
  padding-left: 2.2rem;
  max-width: 60rem;
}
.tl ol {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 2.2rem;
}
.tl-rail {
  position: absolute;
  left: 7px;
  top: 6px;
  bottom: 6px;
  width: 2px;
  background: var(--rule-soft);
}
.tl-fill {
  position: absolute;
  inset: 0;
  background: var(--seal);
  transform-origin: top;
}
.tl li {
  position: relative;
}
.tl li::before {
  content: '';
  position: absolute;
  left: calc(-2.2rem + 2px);
  top: 4px;
  width: 12px;
  height: 12px;
  background: var(--card);
  border: 2px solid var(--seal);
}
.tl li.now::before {
  background: var(--seal);
  box-shadow: 0 0 0 0 var(--seal);
  animation: ping 2.4s var(--ease) infinite;
}
@keyframes ping {
  70% {
    box-shadow: 0 0 0 8px transparent;
  }
}
.when {
  font-size: 0.78rem;
  color: var(--ink-soft);
  margin: 0;
}
.what {
  font-weight: 700;
  font-size: 1.2rem;
  margin: 0.2rem 0;
}
.detail {
  color: var(--ink-soft);
  margin: 0;
  max-width: 60ch;
}

/* 04 Proof */
.proof {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: clamp(28px, 5vw, 80px);
  align-items: start;
}
.proof .row {
  margin-top: 1.4rem;
}
.print-hash {
  margin: 0;
  border: 1px solid var(--rule);
  padding: 1.2rem 1.3rem;
  background: var(--card);
}
.print-hash figcaption {
  font-size: 0.72rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--ink-soft);
}
.hash {
  font-size: clamp(0.95rem, 1.6vw, 1.15rem);
  line-height: 1.7;
  word-spacing: 0.3em;
  margin: 0.8rem 0 1rem;
  color: var(--seal-deep);
  overflow-wrap: anywhere;
}
details {
  border-top: 1px solid var(--rule-soft);
  padding-top: 0.8rem;
}
summary {
  cursor: pointer;
  font-size: 0.8rem;
}
details dd {
  margin-bottom: 0.8rem;
  font-size: 0.92rem;
}

@media (max-width: 900px) {
  .facts {
    grid-template-columns: 1fr 1fr;
  }
  .facts div {
    padding-left: 0;
    border-right: 0;
    border-bottom: 1px solid var(--rule-soft);
  }
  .check,
  .todo,
  .proof,
  .timeline {
    grid-template-columns: 1fr;
  }
  .diagram {
    position: static;
  }
  .todo-head {
    position: static;
  }
}
@media (max-width: 520px) {
  .facts {
    grid-template-columns: 1fr;
  }
}
@media (prefers-reduced-motion: reduce) {
  .tl li.now::before {
    animation: none;
  }
}
</style>
