<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { gsap, reducedMotion } from '../lib/motion'

type Mark = '' | 'ok' | 'bad'

const props = defineProps<{
  /** NDC in the US, DIN in Canada. */
  system?: string
  title: string
  strength: string
  code: string
  lot: string
  /** Which printed field the person is looking for: lights it up on the pack. */
  focus: 'code' | 'lot' | null
  codeMark: Mark
  lotMark: Mark
  /** Bumped on every check: a scan line passes over the label. */
  scan: number
}>()

const root = ref<SVGSVGElement>()
let ctx: gsap.Context | undefined

/** Offset and width of each bar: a drawn barcode, not a scannable one. */
const BARS = [[0, 3], [4, 1], [6, 2], [9, 1], [11, 3], [15, 1], [17, 1], [19, 2], [22, 3], [26, 1], [28, 2], [31, 1], [33, 1], [35, 3], [39, 2]] as const
const short = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s)

onMounted(() => {
  if (reducedMotion()) return
  ctx = gsap.context(() => {
    const t = gsap.timeline({ defaults: { ease: 'power3.out' } })
    t.from('.draw', { strokeDashoffset: 1, duration: 1.1, stagger: 0.08 })
      .from('.label', { scaleY: 0, transformOrigin: '50% 50%', duration: 0.6 }, '-=0.6')
      .from('.print', { opacity: 0, y: 6, duration: 0.4, stagger: 0.05 }, '-=0.2')
      .from('.callout path', { strokeDashoffset: 1, duration: 0.6, stagger: 0.15 }, '-=0.1')
      .from('.callout text', { opacity: 0, x: -8, duration: 0.4, stagger: 0.1 }, '<0.2')
  }, root.value)
})
onBeforeUnmount(() => ctx?.revert())

watch(
  () => props.scan,
  () => {
    if (reducedMotion() || !root.value) return
    gsap.fromTo(root.value.querySelector('.scanline'), { y: 0, opacity: 1 }, { y: 176, opacity: 0.2, duration: 0.9, ease: 'power2.inOut', onComplete() { gsap.set(this.targets(), { opacity: 0 }) } })
  },
)
</script>

<template>
  <svg ref="root" class="pack" viewBox="0 0 560 430" role="img" :aria-label="`Diagram of a bottle label. The product code ${code} is printed at the top of the label; the lot number ${lot} is printed beside the expiry date at the bottom.`">
    <!-- Cap -->
    <rect class="draw line" pathLength="1" x="168" y="28" width="164" height="54" />
    <path class="draw thin" pathLength="1" d="M186 28v54M204 28v54M222 28v54M240 28v54M258 28v54M276 28v54M294 28v54M312 28v54" />
    <!-- Neck and body -->
    <path class="draw line" pathLength="1" d="M182 82v14q0 8-10 10l-36 6q-16 3-16 20v268q0 18 18 18h264q18 0 18-18V132q0-17-16-20l-36-6q-10-2-10-10V82" />

    <!-- Label -->
    <g class="label">
      <rect x="120" y="150" width="300" height="196" class="paper" />
      <rect x="120" y="150" width="300" height="10" class="band" />
    </g>

    <g class="field" :class="[{ hot: focus === 'code' }, codeMark]">
      <rect x="132" y="170" width="168" height="28" class="box" />
      <text x="142" y="189" class="print mono">{{ system ?? 'NDC' }} {{ code }}</text>
    </g>
    <text x="134" y="228" class="print name">{{ short(title, 27) }}</text>
    <text x="134" y="250" class="print small">{{ short(strength, 38) }}</text>
    <text x="134" y="272" class="print small soft">Rx only · Synthetic illustration</text>
    <g class="print bars" aria-hidden="true">
      <rect v-for="([x, w], i) in BARS" :key="i" :x="366 + x" y="250" :width="w" height="40" />
    </g>

    <g class="field" :class="[{ hot: focus === 'lot' }, lotMark]">
      <rect x="132" y="300" width="232" height="30" class="box" />
      <text x="142" y="320" class="print mono ink">LOT {{ lot || '········' }}</text>
      <text x="292" y="320" class="print mono ink soft">EXP</text>
    </g>

    <rect class="scanline" x="120" y="158" width="300" height="2" />

    <g class="callout" :class="{ hot: focus === 'code' }">
      <path pathLength="1" d="M300 184H452" />
      <text x="456" y="180">PRODUCT CODE</text>
      <text x="456" y="196" class="sub">top of label</text>
    </g>
    <g class="callout" :class="{ hot: focus === 'lot' }">
      <path pathLength="1" d="M364 315H452" />
      <text x="456" y="311">LOT NUMBER</text>
      <text x="456" y="327" class="sub">next to EXP</text>
    </g>
  </svg>
</template>

<style scoped>
.pack {
  width: 100%;
  height: auto;
  overflow: visible;
}
.draw,
.callout path {
  fill: none;
  stroke: var(--ink);
  stroke-dasharray: 1;
}
.line {
  stroke-width: 2;
}
.thin {
  stroke-width: 1;
  stroke: var(--ink-soft);
}
.paper {
  fill: var(--card);
  stroke: var(--rule-soft);
}
.band {
  fill: var(--seal);
}
text {
  fill: var(--ink);
  font-family: var(--sans);
}
.mono {
  font: 600 13px var(--mono);
  letter-spacing: 0.02em;
}
.ink {
  font-weight: 500;
  letter-spacing: 0.12em;
}
.name {
  font: 700 17px var(--display);
}
.small {
  font-size: 12.5px;
}
.soft {
  fill: var(--ink-soft);
}
.bars rect {
  fill: var(--ink);
}
.box {
  fill: transparent;
  stroke: transparent;
  stroke-width: 2;
  transition:
    fill 0.25s var(--ease),
    stroke 0.25s var(--ease);
}
.field.hot .box {
  fill: color-mix(in srgb, var(--seal) 12%, transparent);
  stroke: var(--seal);
  stroke-dasharray: 6 4;
  animation: march 0.8s linear infinite;
}
.field.ok .box {
  fill: color-mix(in srgb, var(--ok) 14%, transparent);
  stroke: var(--ok);
  stroke-dasharray: none;
  animation: none;
}
.field.bad .box {
  fill: color-mix(in srgb, var(--bad) 14%, transparent);
  stroke: var(--bad);
  stroke-dasharray: none;
  animation: none;
}
@keyframes march {
  to {
    stroke-dashoffset: -20;
  }
}
.callout path {
  stroke-width: 1;
  stroke-dashoffset: 0;
  transition: stroke 0.25s var(--ease);
}
.callout text {
  font: 600 11px var(--mono);
  letter-spacing: 0.06em;
  transition: fill 0.25s var(--ease);
}
.callout .sub {
  font-weight: 400;
  fill: var(--ink-soft);
  letter-spacing: 0;
}
.callout.hot path {
  stroke: var(--seal);
  stroke-width: 2;
}
.callout.hot text:not(.sub) {
  fill: var(--seal);
}
.scanline {
  fill: var(--seal);
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .field.hot .box {
    animation: none;
  }
}
</style>
