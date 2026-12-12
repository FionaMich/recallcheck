<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import BlisterHero from '../components/BlisterHero.vue'
import ProductDemo from '../components/ProductDemo.vue'
import patientsSrc from '../assets/photos/patients.jpg'
import caregiversSrc from '../assets/photos/caregivers.jpg'
import pharmaciesSrc from '../assets/photos/pharmacies.jpg'
import bottleSrc from '../assets/photos/bottle.jpg'
import evalResult from '../../evals/results/matcher-alone.json'
import { gsap, reducedMotion, scroll, ScrollTrigger, wireMotion } from '../lib/motion'

const sample = import.meta.env.VITE_SAMPLE_RECEIPT as string | undefined
const verifyLink = sample ? `/verify/${sample}` : '/verify'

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

const agents = [
  ['Watcher', 'Pulls the FDA enforcement feed every hour. Hashes each notice with SHA-256, archives it, drops duplicates.', 'Code · Nova Micro', 'RecallNotice.v1'],
  ['Matcher', 'Compares product codes and lot numbers in code. A model helps only when all you saved is a name.', 'Code · Nova Pro', 'MatchHypothesis.v1'],
  ['Checker', 'A second model, another family, reads the match: agree, disagree or unsure. It flags; it never changes.', 'Claude Haiku 4.5', 'CheckedMatch.v1'],
  ['Signer', 'Builds the public receipt, hashes it and signs it with a P-256 key that never leaves AWS KMS.', 'No model', 'AlertSigned.v1'],
  ['Writer', 'Drafts a plain message. Code then checks every date, lot and number against the notice.', 'Nova Lite · code', 'Alert'],
  ['Recall', 'Each night, re-runs the last 30 days of notices against medicines added since.', 'No model', 'RecallNotice.v1'],
] as const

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

    // The event bus: a cobalt line drawn by scrolling down the pipeline; each agent lights as it arrives.
    gsap.fromTo(
      '.bus',
      { scaleY: 0 },
      { scaleY: 1, ease: 'none', scrollTrigger: { trigger: '.pipeline', start: 'top 70%', end: 'bottom 60%', scrub: 0.6 } },
    )
    gsap.utils.toArray<HTMLElement>('.pipeline tr[data-row]').forEach((row) => {
      ScrollTrigger.create({ trigger: row, start: 'top 62%', toggleClass: 'on' })
    })

    // Hero exit: as you scroll away, the 3D cell recedes and the headline drifts up a touch slower.
    gsap.to('.hero-art', { yPercent: 12, scale: 0.94, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } })
    gsap.to('.hero-copy', { yPercent: -8, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } })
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
    <section class="hero wrap">
      <div class="hero-copy" data-split-group="load">
        <p class="tag live" data-scramble>Watching openFDA · every hour</p>
        <h1 data-split="load">Recalls, matched to the lot in your hand.</h1>
        <p class="lede">
          RecallCheck reads every drug recall the FDA publishes and checks it against the product code and lot you saved. Not a guess at the name.
          Each alert carries a receipt signed in AWS KMS that anyone can verify.
        </p>
        <div class="ctas">
          <RouterLink to="/app" class="btn" data-magnetic>Watch your medicines</RouterLink>
          <RouterLink :to="verifyLink" class="btn ghost" data-magnetic>Verify a receipt</RouterLink>
        </div>
      </div>
      <figure class="hero-art" data-wipe="load">
        <BlisterHero />
        <figcaption class="corner tl mono" data-split-group="load"><span data-scramble>Fig. 1 · Lot PK25110035</span></figcaption>
        <figcaption class="corner br mono" data-split-group="load"><span data-scramble>D-0194-2027 · Class II</span></figcaption>
        <span class="cross c1" aria-hidden="true" /><span class="cross c2" aria-hidden="true" />
      </figure>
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
        <p class="tag" data-scramble>See it work · three chapters</p>
        <h2 data-split>From the box in your hand to a signed alert.</h2>
      </header>
      <ProductDemo />
    </section>

    <!-- 3. The case -->
    <section class="case wrap">
      <header class="head">
        <p class="tag" data-scramble>Case file · reported 2 Dec 2026</p>
        <h2 data-split>One lot. Four strengths. One alert.</h2>
      </header>
      <div class="case-grid">
        <figure class="photo" data-wipe>
          <img :src="bottleSrc" alt="An amber prescription bottle on its side, green capsules spilling onto a dark table" width="1200" height="1500" data-parallax="8" />
        </figure>
        <div class="sheet">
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
          <p class="note">
            The FDA record lists the whole propranolol family under this firm. A name search alarms everyone on any strength. RecallCheck reads
            which code the notice names:
          </p>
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
        <p class="tag" data-scramble>Who it is for</p>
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
        <p class="tag" data-scramble>How it works · Amazon EventBridge</p>
        <h2 data-split>Six agents. One bus. A receipt at the end.</h2>
      </header>
      <div class="pipeline">
        <span class="bus" aria-hidden="true" />
        <table>
          <caption class="sr-only">The six agents, in the order an event passes through them</caption>
          <thead>
            <tr><th>№</th><th>Agent</th><th>What it does</th><th>Model</th><th>Emits</th></tr>
          </thead>
          <tbody>
            <tr v-for="([name, text, model, emits], i) in agents" :key="name" data-row>
              <td class="mono n">{{ String(i + 1).padStart(2, '0') }}</td>
              <td class="name">{{ name }}</td>
              <td class="what">{{ text }}</td>
              <td class="mono model">{{ model }}</td>
              <td class="mono emits">{{ emits }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- 5. Measured -->
    <section class="measured wrap">
      <header class="head">
        <p class="tag" data-scramble>Golden set {{ evalResult.golden }} · written before any model ran</p>
        <h2 data-split>Measured, not promised.</h2>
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
    <section class="trust wrap">
      <div class="never">
        <p class="tag" data-scramble>Never sent to a model</p>
        <ol data-stagger>
          <li><span class="mono">A</span><p><b>Who you are.</b> Households and medicines are opaque IDs. The pipeline never sees a name or an address.</p></li>
          <li><span class="mono">B</span><p><b>Personal details in text.</b> A Bedrock Guardrail blocks or masks names, emails, phone numbers and addresses first.</p></li>
          <li><span class="mono">C</span><p><b>Treatment advice.</b> Messages never say stop, start or change a medicine. They say speak to your pharmacist.</p></li>
        </ol>
      </div>
      <div class="cta">
        <h2 data-split>Don't trust us. Check the signature.</h2>
        <p>Paste any receipt hash. Your browser rebuilds it, hashes it and verifies the ES256 signature against our published key.</p>
        <RouterLink :to="verifyLink" class="btn" data-magnetic>Open the verifier</RouterLink>
      </div>
    </section>
  </div>
</template>

<style scoped>
.tag {
  color: var(--ink-soft);
}
.head {
  display: grid;
  gap: 1.1rem;
  margin-bottom: clamp(28px, 4vw, 48px);
}
h2 {
  font-size: clamp(2.2rem, 5.4vw, 4.8rem);
  max-width: 16ch;
}

/* 1. Hero: complete inside the first viewport */
.hero {
  display: grid;
  grid-template-columns: minmax(0, 0.85fr) minmax(0, 1.15fr);
  min-height: calc(100svh - 96px);
  border-bottom: 1px solid var(--rule);
}
.hero-copy {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 1.6rem;
  padding: clamp(28px, 4vw, 56px) clamp(16px, 3vw, 48px) clamp(28px, 4vw, 56px) 0;
  border-right: 1px solid var(--rule);
}
h1 {
  font-size: clamp(2.3rem, 4.3vw, 4.4rem);
  max-width: 15ch;
}
.lede {
  max-width: 48ch;
  color: var(--ink-soft);
  font-size: clamp(1rem, 1.2vw, 1.1rem);
}
.ctas {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
}
.hero-art {
  position: relative;
  margin: 0;
  min-height: 520px;
  background:
    linear-gradient(var(--rule-soft) 1px, transparent 1px) 0 0 / 40px 40px,
    linear-gradient(90deg, var(--rule-soft) 1px, transparent 1px) 0 0 / 40px 40px;
}
.corner {
  position: absolute;
  font-size: 0.7rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--ink-soft);
  padding: 0.9rem 1rem;
}
.tl {
  top: 0;
  left: 0;
}
.br {
  bottom: 0;
  right: 0;
}
.cross {
  position: absolute;
  width: 14px;
  height: 14px;
  border: 0 solid var(--ink);
}
.c1 {
  top: 10px;
  right: 10px;
  border-top-width: 1px;
  border-right-width: 1px;
}
.c2 {
  bottom: 10px;
  left: 10px;
  border-bottom-width: 1px;
  border-left-width: 1px;
}
@media (max-width: 900px) {
  .hero {
    grid-template-columns: 1fr;
    min-height: 0;
  }
  .hero-copy {
    border-right: 0;
    padding-right: 0;
  }
  .hero-art {
    min-height: 340px;
    order: -1;
    border-bottom: 1px solid var(--rule);
  }
}

/* 2. Ticker */
.ticker {
  border-bottom: 1px solid var(--rule);
  overflow: hidden;
  padding-block: 0.85rem;
  white-space: nowrap;
}
.track {
  display: inline-flex;
  gap: 3rem;
  font-size: 0.78rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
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

/* 2b. Demo */
.demo-sec {
  padding-top: var(--section);
}

/* 3b. Who */
.who {
  padding-top: var(--section);
}
.tiles {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  border-top: 1px solid var(--rule);
}
.tile {
  padding: 1rem 1rem 0 0;
  border-right: 1px solid var(--rule-soft);
}
.tile + .tile {
  padding-left: 1rem;
}
.tile:last-child {
  border-right: 0;
}
.tile figure {
  position: relative;
  margin: 0;
  overflow: hidden;
  aspect-ratio: 3 / 4;
}
.tile img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  transition: filter 0.6s var(--ease);
  filter: grayscale(0.25) contrast(1.02);
}
.tile:hover img {
  filter: none;
}
.tile-label {
  position: absolute;
  left: 0.9rem;
  bottom: 0.8rem;
  font: 800 clamp(1.4rem, 2.6vw, 2.4rem) / 0.9 var(--display);
  font-stretch: 125%;
  text-transform: uppercase;
  color: #fff;
  text-shadow: 0 2px 18px rgb(0 0 0 / 0.35);
}
.tile p {
  margin-top: 0.9rem;
  color: var(--ink-soft);
  max-width: 40ch;
}
@media (max-width: 860px) {
  .tiles {
    grid-template-columns: 1fr;
  }
  .tile,
  .tile + .tile {
    padding: 1rem 0 1.4rem;
    border-right: 0;
    border-bottom: 1px solid var(--rule-soft);
  }
}

/* 3. Case */
.case,
.how,
.measured,
.trust {
  padding-top: var(--section);
}
.case-grid {
  display: grid;
  grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
  border-top: 1px solid var(--rule);
}
@media (max-width: 860px) {
  .case-grid {
    grid-template-columns: 1fr;
  }
}
.photo {
  margin: 0;
  overflow: hidden;
  aspect-ratio: 4 / 5;
  border-right: 1px solid var(--rule);
}
.photo img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.sheet {
  padding: clamp(20px, 3vw, 40px) 0 0 clamp(16px, 3vw, 40px);
}
table {
  width: 100%;
  border-collapse: collapse;
}
.spec th {
  text-align: left;
  font: 500 0.72rem/1 var(--mono);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--ink-soft);
  width: 7.5rem;
  vertical-align: top;
  padding-top: 0.95rem;
}
.spec td {
  padding: 0.7rem 0;
  font-weight: 500;
}
.spec tr {
  border-bottom: 1px solid var(--rule-soft);
}
.spec td[data-scramble] {
  font-family: var(--mono);
}
.note {
  color: var(--ink-soft);
  margin: 1.8rem 0 1rem;
  max-width: var(--measure);
}
.family th,
.how th {
  text-align: left;
  font: 500 0.68rem/1 var(--mono);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--ink-soft);
  padding: 0 0 0.7rem;
  border-bottom: 1px solid var(--rule);
}
.family td {
  padding: 0.8rem 0.6rem 0.8rem 0;
  border-bottom: 1px solid var(--rule-soft);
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
  text-decoration: line-through;
  text-decoration-color: var(--rule-soft);
}
.family tr.named.resolved td {
  background: var(--seal);
  color: var(--on-seal);
}
.family tr.named.resolved td:first-child {
  padding-left: 0.6rem;
}

/* 4. Pipeline */
.pipeline {
  position: relative;
  padding-left: 22px;
}
.bus {
  position: absolute;
  left: 0;
  top: 2.2rem;
  bottom: 0;
  width: 2px;
  background: var(--seal);
  transform-origin: top;
}
.how td {
  padding: 1.3rem 1rem 1.3rem 0;
  border-bottom: 1px solid var(--rule-soft);
  vertical-align: top;
}
.how tr[data-row] {
  opacity: 0.38;
  transition: opacity 0.5s var(--ease);
}
.how tr.on {
  opacity: 1;
}
.how tr.on .n {
  color: var(--seal);
}
.n {
  width: 3rem;
}
.name {
  font: 760 clamp(1.3rem, 2.2vw, 1.9rem) / 1 var(--display);
  font-stretch: 118%;
  text-transform: uppercase;
  width: 22%;
}
.what {
  color: var(--ink-soft);
  max-width: 44ch;
}
.model,
.emits {
  font-size: 0.78rem;
  white-space: nowrap;
}
.emits {
  color: var(--seal);
}
@media (prefers-reduced-motion: reduce) {
  .how tr[data-row] {
    opacity: 1;
  }
}
@media (max-width: 860px) {
  .how thead {
    display: none;
  }
  .how tr[data-row] {
    display: grid;
    grid-template-columns: 2.6rem 1fr;
    padding: 1rem 0;
    border-bottom: 1px solid var(--rule-soft);
  }
  .how td {
    border: 0;
    padding: 0.2rem 0;
  }
  .what,
  .model,
  .emits {
    grid-column: 2;
    white-space: normal;
  }
}

/* 5. Measured */
.stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  margin: 0;
  border-top: 1px solid var(--rule);
}
.stats > div {
  padding: 1.2rem 1rem 1.6rem 0;
  border-right: 1px solid var(--rule-soft);
}
.stats > div + div {
  padding-left: 1rem;
}
.stats > div:last-child {
  border-right: 0;
}
.stats dt {
  font-size: 0.72rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--ink-soft);
}
.stats dd {
  margin: 1.4rem 0 0;
  font: 800 clamp(3.4rem, 9vw, 8.5rem) / 0.85 var(--display);
  font-stretch: 112%;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.04em;
}
@media (max-width: 760px) {
  .stats {
    grid-template-columns: 1fr 1fr;
  }
  .stats > div:nth-child(2) {
    border-right: 0;
  }
  .stats > div:nth-child(n + 3) {
    border-top: 1px solid var(--rule-soft);
  }
  .stats > div:nth-child(3) {
    padding-left: 0;
  }
}

/* 6. Trust */
.trust {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
}
.never {
  border-top: 1px solid var(--rule);
  border-right: 1px solid var(--rule);
  padding: 1.4rem clamp(16px, 3vw, 40px) 2rem 0;
}
.never ol {
  list-style: none;
  margin: 1.6rem 0 0;
  padding: 0;
}
.never li {
  display: grid;
  grid-template-columns: 2.2rem 1fr;
  padding: 1rem 0;
  border-bottom: 1px solid var(--rule-soft);
  color: var(--ink-soft);
}
.never li .mono {
  color: var(--seal);
}
.never b {
  color: var(--ink);
  font-weight: 600;
}
.cta {
  border-top: 1px solid var(--rule);
  padding: 1.4rem clamp(16px, 3vw, 40px) 2rem;
  display: grid;
  gap: 1.4rem;
  align-content: start;
  background: var(--card);
}
.cta h2 {
  font-size: clamp(2rem, 4vw, 3.6rem);
  padding-top: 1.4rem;
}
.cta p {
  color: var(--ink-soft);
  max-width: 44ch;
}
.cta .btn {
  justify-self: start;
}
@media (max-width: 860px) {
  .trust {
    grid-template-columns: 1fr;
  }
  .never {
    border-right: 0;
  }
  .cta {
    padding-inline: 0;
    background: none;
  }
}
</style>
