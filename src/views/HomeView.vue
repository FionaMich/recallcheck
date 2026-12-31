<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import MedicineStage from '../components/MedicineStage.vue'
import PicIcon, { type PictogramName } from '../components/PicIcon.vue'
import ProductDemo from '../components/ProductDemo.vue'
import WaveField from '../components/WaveField.vue'
import patientsSrc from '../assets/photos/patients.jpg'
import caregiversSrc from '../assets/photos/caregivers.jpg'
import pharmaciesSrc from '../assets/photos/pharmacies.jpg'
import bottleSrc from '../assets/photos/bottle.jpg'
import evalResult from '../../evals/results/matcher-alone.json'
import { gsap, reducedMotion, scroll, wireMotion } from '../lib/motion'

const sample = import.meta.env.VITE_SAMPLE_RECEIPT as string | undefined
const verifyLink = sample ? `/verify/${sample}` : '/verify'

/** One real recall from each regulator RecallCheck reads. Choosing one changes the bottle, its medicine and the colour. */
const RECALLS = [
  {
    world: '',
    piece: 'capsule',
    place: 'United States',
    title: 'Propranolol HCl ER, 60 mg',
    why: 'Stainless steel particles found in the product.',
    facts: [['Product code', '51991-817-01'], ['Lot', 'PK25110035'], ['FDA', 'D-0194-2027, Class II']],
    label: { piece: 'capsule', name: 'Propranolol', strength: '60 mg capsules', code: 'NDC 51991-817-01', lot: 'LOT PK25110035' },
    to: '/recall/sample',
    link: 'Check your pack',
  },
  {
    world: 'navy',
    piece: 'tablet',
    place: 'Canada',
    title: 'Teva-5 ASA, 400 mg',
    why: 'The tablets failed a dissolution test.',
    facts: [['Product code', 'DIN 02171929'], ['Lot', '100063034'], ['Health Canada', 'RA-83036, Type II']],
    label: { piece: 'tablet', name: 'Teva-5 ASA', strength: '400 mg tablets', code: 'DIN 02171929', lot: 'LOT 100063034' },
    href: 'https://recalls-rappels.canada.ca/en/alert-recall/teva-5-asa-400mg-tablets-out-specification-dissolution',
    link: 'Read the official notice',
  },
  {
    world: 'amber',
    piece: 'drop',
    place: 'European Union',
    title: 'Caelyx pegylated liposomal',
    why: 'A quality defect, in a letter to healthcare professionals.',
    facts: [['Batches', 'Listed in the letter'], ['Sent', '30 Oct 2026'], ['EMA', 'DHPC, quality defect']],
    label: { piece: 'drop', name: 'Caelyx', strength: 'pegylated liposomal', code: 'EMA safety letter', lot: '30 OCT 2026' },
    href: 'https://www.ema.europa.eu/en/medicines/dhpc/caelyx-pegylated-liposomal',
    link: 'Read the EMA page',
  },
] as const
const chosen = ref(0)
const recall = computed(() => RECALLS[chosen.value]!)

/** The ticker: real FDA enforcement records, the same ones the tests and the golden set use. */
type Fixture = { recall_number: string; classification: string; product_description: string; code_info: string; report_date: string }
const fixtures = Object.values(
  import.meta.glob<Fixture>('../../amplify/functions/shared/__fixtures__/openfda-*.json', { eager: true, import: 'default' }),
)
const ticker = fixtures
  .sort((a, b) => b.report_date.localeCompare(a.report_date))
  .map((f) => ({
    id: f.recall_number,
    product: f.product_description.split(',')[0]!.replace(/ Tablets?| Hydrochloride|, USP/gi, '').trim(),
    lot: f.code_info.match(/[A-Z]{0,3}\d{6,}[A-Z]?/)?.[0] ?? '',
    cls: f.classification.replace('Class ', 'CL '),
  }))

const family = [
  { ndc: '51991-817-01', strength: '60 mg', named: true },
  { ndc: '51991-818-01', strength: '80 mg', named: false },
  { ndc: '51991-819-01', strength: '120 mg', named: false },
  { ndc: '51991-820-01', strength: '160 mg', named: false },
]

const agents: { name: string; icon: PictogramName; text: string; by: string }[] = [
  { name: 'Watcher', icon: 'search', text: 'Reads the FDA every hour, and Health Canada and the EMA twice a day.', by: 'Code' },
  { name: 'Matcher', icon: 'barcode', text: 'Compares product codes and lots with your saved packs.', by: 'Code' },
  { name: 'Checker', icon: 'answer', text: 'Gives a second opinion. It can flag a match, never change it.', by: 'Claude Opus 4.6' },
  { name: 'Signer', icon: 'key', text: 'Signs a public receipt with a key that never leaves AWS KMS.', by: 'Code' },
  { name: 'Writer', icon: 'file', text: 'Drafts the alert. Code checks each date, lot and number in it.', by: 'Nova Lite, then code' },
  { name: 'Recall', icon: 'bell', text: 'Each night, checks the last 30 days against newly saved packs.', by: 'Code' },
]

const NEVER: { icon: PictogramName; title: string; text: string }[] = [
  { icon: 'pharmacist', title: 'Who you are', text: 'Households are opaque IDs. No name or address enters the pipeline.' },
  { icon: 'quarantine', title: 'Personal details', text: 'A Bedrock Guardrail blocks or masks names, emails and phone numbers.' },
  { icon: 'pack', title: 'Treatment advice', text: 'Alerts never say stop or change a medicine. They say speak to your pharmacist.' },
]

const audiences = [
  { src: patientsSrc, label: 'Patients', alt: 'A hand reaching for a pill organiser beside medicine bottles', text: 'Save the packs in your cupboard once. Hear about a recall the hour it is published, not at your next refill.' },
  { src: caregiversSrc, label: 'Caregivers', alt: 'An older couple laughing together outside their home', text: 'Watch a parent\'s medicines with their consent. You see their alerts; they can withdraw consent at any time.' },
  { src: pharmaciesSrc, label: 'Small pharmacies', alt: 'A neighbourhood pharmacy shopfront with a green cross sign', text: 'Check the lots on your shelves against every new notice, with a receipt to show what was checked and when.' },
]

const page = ref<HTMLElement>()
const track = ref<HTMLElement>()
let unwire = () => {}

onMounted(() => {
  const root = page.value!
  unwire = wireMotion(root)
  if (reducedMotion()) return

  // Marquee: constant drift, accelerated and skewed by scroll velocity.
  const t = track.value!
  let x = 0
  let skew = 0
  const tick = () => {
    const v = scroll.velocity
    x -= 0.6 + Math.min(Math.abs(v), 60) * 0.25
    const half = t.scrollWidth / 2
    if (-x >= half) x += half
    skew += (gsap.utils.clamp(-12, 12, -v * 0.35) - skew) * 0.12
    gsap.set(t, { x, skewX: skew })
  }
  gsap.ticker.add(tick)

  const ctx = gsap.context(() => {
    // The product family resolves row by row: only the named code becomes an alert.
    const rows = gsap.utils.toArray<HTMLElement>('.family tr[data-row]')
    const tl = gsap.timeline({ scrollTrigger: { trigger: '.family', start: 'top 75%' } })
    rows.forEach((row, i) => {
      const status = row.querySelector<HTMLElement>('.status')!
      const final = status.textContent ?? ''
      tl.from(row, { autoAlpha: 0, x: -24, duration: 0.5, ease: 'expo.out' }, i * 0.18)
      tl.fromTo(
        status,
        { scrambleText: { text: '········', chars: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' } },
        { scrambleText: { text: final, chars: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', speed: 0.5 }, duration: 0.8 },
        i * 0.18 + 0.25,
      )
      tl.add(() => row.classList.add('resolved'), i * 0.18 + 1.0)
    })

  }, root)

  const prev = unwire
  unwire = () => {
    gsap.ticker.remove(tick)
    ctx.revert()
    prev()
  }
})
onBeforeUnmount(() => unwire())
</script>

<template>
  <div ref="page">
    <!-- 1. Hero -->
    <section class="scene hero" :class="recall.world">
      <div class="wrap hero-grid">
        <div class="hero-copy">
          <h1 data-split="load">Recalls, matched to the lot in your hand.</h1>
          <p class="lede">Save a pack once. RecallCheck checks its code and lot against every new recall, and signs each alert.</p>
          <div class="ctas">
            <RouterLink to="/app" class="btn" data-magnetic>Watch your medicines</RouterLink>
            <RouterLink :to="verifyLink" class="btn ghost" data-magnetic>Verify a receipt</RouterLink>
          </div>
        </div>
        <MedicineStage class="hero-3d" :label="recall.label" />
        <Transition name="swap" mode="out-in">
          <div :key="chosen" class="notice" aria-live="polite">
            <p class="n-title">{{ recall.title }}</p>
            <p class="n-why">{{ recall.why }}</p>
            <dl>
              <div v-for="[k, v] in recall.facts" :key="k"><dt>{{ k }}</dt><dd class="mono">{{ v }}</dd></div>
            </dl>
            <RouterLink v-if="'to' in recall" :to="recall.to" class="n-link">{{ recall.link }} →</RouterLink>
            <a v-else :href="recall.href" target="_blank" rel="noopener" class="n-link">{{ recall.link }} ↗</a>
          </div>
        </Transition>
        <div class="picker" role="group" aria-label="Choose a real recall">
          <button v-for="(c, i) in RECALLS" :key="c.place" type="button" :aria-pressed="i === chosen" @click="chosen = i">
            <span class="pill" :class="c.piece" aria-hidden="true" />
            <span class="p-place">{{ c.place }}</span>
          </button>
        </div>
      </div>
    </section>

    <!-- 2. Ticker of real notices -->
    <div class="ticker" aria-label="Recent FDA drug recalls">
      <div ref="track" class="track mono">
        <template v-for="copy in 2" :key="copy">
          <span v-for="n in ticker" :key="`${copy}-${n.id}`" class="item" :aria-hidden="copy === 2">
            <b>{{ n.id }}</b> {{ n.product }} <i>lot {{ n.lot }}</i> <em>{{ n.cls }}</em>
          </span>
        </template>
      </div>
    </div>

    <!-- 2b. The product, playing -->
    <section class="demo-sec wrap">
      <header class="head">
        <h2 data-split>From the box in your hand to a signed alert.</h2>
      </header>
      <ProductDemo />
    </section>

    <!-- 3. The case -->
    <section class="case wrap">
      <header class="head">
        <h2 data-split>One lot. Four strengths. One alert.</h2>
      </header>
      <div class="case-grid">
        <figure class="photo" data-wipe>
          <img :src="bottleSrc" alt="An amber prescription bottle on its side, amber capsules spilling onto a dark table" width="1200" height="1500" data-parallax="8" />
        </figure>
        <div class="sheet card-box">
          <table class="spec">
            <caption class="sr-only">FDA recall D-0194-2027</caption>
            <tbody>
              <tr><th>Recall</th><td data-scramble>D-0194-2027</td></tr>
              <tr><th>Firm</th><td>Breckenridge Pharmaceutical, Inc.</td></tr>
              <tr><th>Product</th><td>Propranolol HCl ER capsules, 60 mg, 100-count</td></tr>
              <tr><th>NDC</th><td data-scramble>51991-817-01</td></tr>
              <tr><th>Lot</th><td data-scramble>PK25110035</td></tr>
              <tr><th>Reason</th><td>Foreign substance: stainless steel particles</td></tr>
              <tr><th>Class</th><td>II · initiated 16 Nov 2026 · published 2 Dec 2026</td></tr>
            </tbody>
          </table>
          <p class="note">A search by name would alarm people on all four strengths. The notice names one code:</p>
          <table class="family">
            <caption class="sr-only">How each code in the product family resolves</caption>
            <thead>
              <tr><th>NDC</th><th>Strength</th><th>In the notice</th><th>Outcome</th></tr>
            </thead>
            <tbody>
              <tr v-for="f in family" :key="f.ndc" data-row :class="{ named: f.named }">
                <td class="mono">{{ f.ndc }}</td>
                <td>{{ f.strength }}</td>
                <td>{{ f.named ? 'Named' : 'Listed as related' }}</td>
                <td class="status mono">{{ f.named ? 'ALERT' : 'NO ALERT' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <!-- 3b. Who it is for -->
    <section class="who wrap">
      <header class="head">
        <h2 data-split>For whoever keeps the medicine cupboard.</h2>
      </header>
      <ul class="tiles">
        <li v-for="a in audiences" :key="a.label" class="tile">
          <figure data-wipe>
            <img :src="a.src" :alt="a.alt" width="900" height="1200" loading="lazy" data-parallax="6" />
            <figcaption class="tile-label">{{ a.label }}</figcaption>
          </figure>
          <p>{{ a.text }}</p>
        </li>
      </ul>
    </section>

    <!-- 4. Pipeline -->
    <section id="how" class="how wrap">
      <header class="head">
        <h2 data-split>Six agents. One bus. A receipt at the end.</h2>
      </header>
      <ol class="agents" data-stagger>
        <li v-for="(a, i) in agents" :key="a.name">
          <span class="a-art"><PicIcon :name="a.icon" :size="84" /></span>
          <h3><span class="mono">{{ i + 1 }}</span> {{ a.name }}</h3>
          <p>{{ a.text }}</p>
          <p class="a-by">{{ a.by }}</p>
        </li>
      </ol>
    </section>

    <!-- 5. Measured -->
    <section class="measured wrap">
      <header class="head">
        <h2 data-split>Measured, not promised.</h2>
        <p class="sub">A small set: {{ evalResult.items }} pairs of a pack and a recall, with the answers written before any model ran.</p>
      </header>
      <dl class="stats">
        <div>
          <dt class="mono">Missed alerts</dt>
          <dd :data-count="evalResult.missed_alerts">{{ evalResult.missed_alerts }}</dd>
        </div>
        <div>
          <dt class="mono">False alarms</dt>
          <dd :data-count="Math.round(evalResult.false_alarm_rate * 100)" data-suffix="%">{{ Math.round(evalResult.false_alarm_rate * 100) }}%</dd>
        </div>
        <div>
          <dt class="mono">Right label</dt>
          <dd :data-count="Math.round(evalResult.label_accuracy * 100)" data-suffix="%">{{ Math.round(evalResult.label_accuracy * 100) }}%</dd>
        </div>
        <div>
          <dt class="mono">Pairs</dt>
          <dd :data-count="evalResult.items">{{ evalResult.items }}</dd>
        </div>
      </dl>
    </section>

    <!-- 6. Privacy and verification -->
    <section class="never wrap">
      <header class="head">
        <h2 data-split>What a model never sees.</h2>
      </header>
      <ul data-stagger>
        <li v-for="n in NEVER" :key="n.title" class="card-box">
          <PicIcon :name="n.icon" :size="52" />
          <h3>{{ n.title }}</h3>
          <p>{{ n.text }}</p>
        </li>
      </ul>
    </section>

    <section class="wrap close">
      <div class="scene navy cta">
        <WaveField low="#6f7dff" high="#ffc48f" />
        <h2 data-split>Don't trust us. Check the signature.</h2>
        <p>Your browser rebuilds the receipt and checks its signature against our public key.</p>
        <RouterLink :to="verifyLink" class="btn" data-magnetic>Open the verifier</RouterLink>
      </div>
    </section>
  </div>
</template>

<style scoped>
.head {
  display: grid;
  gap: 1rem;
  margin-bottom: clamp(24px, 3.4vw, 44px);
}
h2 {
  font-size: clamp(2.1rem, 4.8vw, 4.2rem);
  max-width: 18ch;
}
h3 {
  font-size: 1.3rem;
}
.sub {
  color: var(--ink-soft);
  max-width: var(--measure);
}
.demo-sec,
.who,
.case,
.how,
.measured,
.never,
.close {
  padding-top: var(--section);
}

/* 1. Hero: complete inside the first viewport */
.hero {
  padding-bottom: clamp(20px, 3vh, 36px);
}
.hero-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.12fr) minmax(0, 0.95fr) minmax(0, 0.75fr);
  grid-template-rows: 1fr auto;
  align-items: center;
  gap: 1.5rem;
  min-height: min(calc(100svh - 210px), 760px);
}
.hero-copy {
  position: relative;
  z-index: 1;
  display: grid;
  gap: 1.4rem;
}
h1 {
  font-size: clamp(2.5rem, 4.5vw, 4.6rem);
  max-width: 11ch;
}
.lede {
  max-width: 38ch;
  color: var(--ink-soft);
  font-size: clamp(1.02rem, 1.2vw, 1.15rem);
}
.ctas {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
}
/* The scene fills the whole stage, behind the text; the empty middle column belongs to the bottle. */
.hero-3d {
  position: absolute;
  inset: calc(-1 * clamp(28px, 5vw, 72px)) 0 0;
  z-index: 0;
}
.notice {
  grid-column: 3;
  position: relative;
  z-index: 1;
}
.n-title {
  font: 660 1.35rem/1.2 var(--sans);
  letter-spacing: -0.02em;
}
.n-why {
  margin-top: 0.4rem;
  color: var(--ink-soft);
}
.notice dl {
  margin: 1rem 0;
}
.notice dl div {
  padding: 0.6rem 0;
  border-top: 1px solid var(--rule-soft);
}
.notice dt {
  font-size: 0.86rem;
  color: var(--ink-soft);
}
.notice dd {
  margin: 0.1rem 0 0;
}
.n-link {
  font-weight: 600;
}
.swap-enter-active,
.swap-leave-active {
  transition:
    opacity 0.35s var(--ease),
    transform 0.35s var(--ease);
}
.swap-enter-from,
.swap-leave-to {
  opacity: 0;
  transform: translateY(10px);
}
.picker {
  grid-column: 1 / -1;
  justify-self: center;
  position: relative;
  z-index: 1;
  display: flex;
  gap: 0.6rem;
}
.picker button {
  display: flex;
  align-items: center;
  gap: 0.8rem;
  min-height: 60px;
  padding: 0.6rem 1.3rem 0.6rem 1rem;
  border: 1px solid var(--rule-soft);
  border-radius: 20px;
  background: rgb(255 255 255 / 0.08);
  backdrop-filter: blur(14px);
  color: var(--ink);
  font: 600 0.95rem/1.1 var(--sans);
  text-align: left;
  cursor: pointer;
  transition: background 0.3s var(--ease), color 0.3s var(--ease);
}
.picker button:not([aria-pressed='true']):hover {
  background: rgb(255 255 255 / 0.16);
}
.picker [aria-pressed='true'] {
  background: #fff;
  color: #0b0d12;
}
.pill {
  flex: none;
  width: 34px;
  height: 16px;
  border-radius: 8px;
  background: linear-gradient(90deg, #ff8a3d 50%, #f6e9da 50%);
  transform: rotate(-24deg);
}
.pill.tablet {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: linear-gradient(90deg, #ffe1c2 47%, #d9a878 47% 53%, #ffe1c2 53%);
}
.pill.drop {
  width: 22px;
  height: 22px;
  border-radius: 50% 50% 50% 4px;
  background: #ffb98a;
  transform: rotate(135deg);
}
@media (max-width: 900px) {
  .hero-grid {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 1.2rem;
    min-height: 0;
  }
  h1 {
    max-width: 12ch;
  }
  .hero-3d {
    position: static;
    height: min(92vw, 420px);
    margin-inline: calc(-1 * var(--gutter));
  }
  .picker {
    order: 1;
    justify-self: stretch;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .picker button {
    flex-direction: column;
    justify-content: center;
    padding: 0.9rem 0.4rem;
    text-align: center;
    font-size: 0.86rem;
  }
  .notice {
    order: 2;
  }
}

/* 2. Ticker */
.ticker {
  overflow: hidden;
  padding-block: 1.3rem;
  white-space: nowrap;
}
.track {
  display: inline-flex;
  gap: 3rem;
  font-size: 0.86rem;
  will-change: transform;
}
.item b {
  color: var(--seal);
  font-weight: 500;
  margin-right: 0.6em;
}
.item i,
.item em {
  font-style: normal;
  color: var(--ink-soft);
  margin-left: 0.6em;
}

/* 3. Case */
.case-grid {
  display: grid;
  grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
  gap: 1rem;
}
.photo {
  margin: 0;
  overflow: hidden;
  border-radius: var(--radius);
  min-height: 320px;
  position: relative;
}
.photo img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
table {
  width: 100%;
  border-collapse: collapse;
}
.spec th {
  text-align: left;
  font-weight: 450;
  color: var(--ink-soft);
  width: 6.5rem;
  vertical-align: top;
  padding: 0.65rem 0;
}
.spec td {
  padding: 0.65rem 0;
  font-weight: 550;
}
.spec tr {
  border-bottom: 1px solid var(--rule-soft);
}
.spec td[data-scramble] {
  font-family: var(--mono);
}
.note {
  color: var(--ink-soft);
  margin: 1.6rem 0 0.8rem;
  max-width: var(--measure);
}
.family th {
  text-align: left;
  font-weight: 450;
  font-size: 0.86rem;
  color: var(--ink-soft);
  padding: 0 0.6rem 0.6rem;
}
.family td {
  padding: 0.75rem 0.6rem;
  border-top: 1px solid var(--rule-soft);
  transition:
    background 0.5s var(--ease),
    color 0.5s var(--ease);
}
.family .status {
  font-weight: 500;
  color: var(--ink-soft);
}
.family tr.resolved:not(.named) td:not(.status) {
  color: var(--ink-soft);
}
.family tr.named.resolved td {
  background: var(--seal);
  color: var(--on-seal);
}
.family tr.named td:first-child {
  border-radius: 12px 0 0 12px;
}
.family tr.named td:last-child {
  border-radius: 0 12px 12px 0;
}
@media (max-width: 860px) {
  .case-grid {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 520px) {
  .family th:nth-child(3),
  .family td:nth-child(3) {
    display: none;
  }
}

/* 3b. Who */
.tiles {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1rem;
}
.tile figure {
  position: relative;
  margin: 0;
  overflow: hidden;
  aspect-ratio: 4 / 5;
  border-radius: var(--radius);
}
.tile figure::after {
  content: '';
  position: absolute;
  inset: 50% 0 0;
  background: linear-gradient(transparent, rgb(6 10 30 / 0.72));
}
.tile img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.tile-label {
  position: absolute;
  z-index: 1;
  left: 1.3rem;
  bottom: 1.2rem;
  font: 680 clamp(1.4rem, 2.4vw, 2.1rem) / 1 var(--display);
  letter-spacing: -0.03em;
  color: #fff;
}
.tile p {
  margin: 1rem 1.3rem 0;
  color: var(--ink-soft);
  max-width: 40ch;
}
@media (max-width: 760px) {
  .tiles {
    grid-template-columns: 1fr;
    gap: 1.8rem;
  }
  .tile figure {
    aspect-ratio: 5 / 4;
  }
}

/* 4. Agents */
.agents {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1rem;
}
.agents li {
  display: grid;
  grid-template-rows: auto auto 1fr auto;
  gap: 0.6rem;
  padding: 0.6rem 0.6rem 1.4rem;
  border: 1px solid var(--rule-soft);
  border-radius: var(--radius);
  background: var(--card);
}
.agents li > :not(.a-art) {
  margin-inline: 0.9rem;
}
.a-art {
  display: grid;
  place-items: center;
  height: 170px;
  margin-bottom: 0.6rem;
  border-radius: calc(var(--radius) - 8px);
  color: var(--amber);
  background: color-mix(in srgb, var(--amber) 11%, transparent);
}
.agents h3 .mono {
  color: var(--ink-soft);
  font-weight: 400;
}
.agents p {
  color: var(--ink-soft);
}
.agents .a-by {
  color: var(--seal-deep);
  font-weight: 600;
  font-size: 0.92rem;
}
@media (max-width: 900px) {
  .agents {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 560px) {
  .agents {
    grid-template-columns: 1fr;
  }
  .agents li {
    grid-template: auto 1fr auto / 96px minmax(0, 1fr);
    column-gap: 1rem;
    padding: 0.6rem 1rem 0.6rem 0.6rem;
  }
  .agents li > :not(.a-art) {
    grid-column: 2;
    margin-inline: 0;
  }
  .a-art {
    grid-row: 1 / 4;
    height: 100%;
    margin: 0;
  }
  .a-art svg {
    width: 52px;
  }
}

/* 5. Measured */
.stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 1rem;
  margin: 0;
}
.stats > div {
  padding: 1.3rem 1.4rem 1.6rem;
  border-radius: var(--radius);
  background: var(--card);
  border: 1px solid var(--rule-soft);
}
.stats dt {
  font: 500 0.95rem/1.2 var(--sans);
  color: var(--ink-soft);
}
.stats dd {
  margin: 2.4rem 0 0;
  font: 680 clamp(2.9rem, 6.6vw, 6.4rem) / 0.9 var(--display);
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.05em;
}
@media (max-width: 760px) {
  .stats {
    grid-template-columns: 1fr 1fr;
  }
}

/* 6. Never, and the close */
.never ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1rem;
}
.never li {
  display: grid;
  gap: 0.6rem;
  align-content: start;
  color: var(--ink-soft);
}
.never svg {
  color: var(--amber);
  margin-bottom: 0.8rem;
}
.never h3 {
  color: var(--ink);
}
@media (max-width: 760px) {
  .never ul {
    grid-template-columns: 1fr;
  }
}
.cta {
  display: grid;
  justify-items: center;
  gap: 1.3rem;
  margin: 0;
  padding: clamp(64px, 10vw, 140px) 1.4rem;
  border-radius: clamp(24px, 4vw, 48px);
  text-align: center;
}
.cta > :not(.wave) {
  position: relative;
  z-index: 1;
}
.cta p {
  max-width: 44ch;
  color: var(--ink-soft);
}
</style>
