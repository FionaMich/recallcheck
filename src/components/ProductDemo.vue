<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { gsap, reducedMotion, ScrollTrigger } from '../lib/motion'

/**
 * The product, playing: a dark app window on a colourful stage, driven by a scripted cursor and a
 * camera that pushes in on each action. Tabs carry progress bars, a click jumps, hover pauses,
 * and it only runs on screen.
 * shortcut: chapters are animated HTML until the Remotion renders exist; set `video` on a chapter
 * (an mp4 or webm under public/demo/) and the frame plays that file instead, same timing and tabs.
 */
interface Chapter {
  id: 'save' | 'alert' | 'verify'
  label: string
  caption: string
  url: string
  seconds: number
  video?: string
}
const chapters: Chapter[] = [
  { id: 'save', label: 'Save a pack', caption: 'Type the NDC from the box. RecallCheck reads its shape and keeps the code and lot, nothing else.', url: 'recallcheck.app/app', seconds: 10 },
  { id: 'alert', label: 'Alert arrives', caption: 'Every hour the Watcher reads the FDA feed. When a notice names your lot, the alert arrives live with a message checked against the notice.', url: 'recallcheck.app/app/alerts', seconds: 10 },
  { id: 'verify', label: 'Verify the receipt', caption: 'Anyone can check the alert in their browser: hash, key, signature. No trust in our server needed.', url: 'recallcheck.app/verify/9f3c…e21a', seconds: 9 },
]

const active = ref(0)
const progress = ref(0)
const paused = ref(false)
const frame = ref<HTMLElement>()
const root = ref<HTMLElement>()
const chapter = computed(() => chapters[active.value]!)
let tl: gsap.core.Timeline | undefined
// Hourly notice counts for the activity strip; fixed so every replay looks the same.
const bars = [38, 52, 44, 61, 30, 47, 72, 55, 40, 66, 58, 35, 49, 80, 62, 45, 53, 70, 41, 57, 64, 48, 59, 92].map((h, i) => ({ h, i }))
let onScreen = false
let trigger: ScrollTrigger | undefined

type Pt = { x: number; y: number }

// Centre of `el` in the camera's own (unscaled) coordinates; offsets ignore the frame's 3D tilt.
function centre(el: HTMLElement, cam: HTMLElement): Pt {
  let x = el.offsetWidth / 2
  let y = el.offsetHeight / 2
  let n: HTMLElement | null = el
  while (n && n !== cam) {
    x += n.offsetLeft
    y += n.offsetTop
    n = n.offsetParent as HTMLElement | null
  }
  return { x, y }
}

function build(id: Chapter['id']): gsap.core.Timeline {
  const cam = frame.value!.querySelector<HTMLElement>('.cam')!
  const q = gsap.utils.selector(cam)
  const one = (s: string) => q(s)[0] as HTMLElement
  gsap.set([cam, ...q('*')], { clearProps: 'all' })

  const w = cam.offsetWidth
  const h = cam.offsetHeight
  const cursor = one('.cursor')
  const ring = one('.click')
  const t = gsap.timeline({ paused: true, defaults: { ease: 'power3.inOut' } })

  const moveTo = (sel: string, d = 0.8, pos?: string) => {
    const p = centre(one(sel), cam)
    t.to(cursor, { x: p.x, y: p.y, duration: d }, pos)
  }
  const click = () =>
    t.to(cursor, { scale: 0.82, duration: 0.09, yoyo: true, repeat: 1, ease: 'power1.inOut' })
      .fromTo(ring, { scale: 0.2, autoAlpha: 0.9 }, { scale: 1.8, autoAlpha: 0, duration: 0.5, ease: 'expo.out' }, '<')
  // Camera: centre `sel` at scale `s`, never showing past the window's edges.
  const zoom = (sel: string | null, s: number, d = 1.1, pos?: string) => {
    if (!sel || s === 1) return t.to(cam, { scale: 1, x: 0, y: 0, duration: d, ease: 'expo.inOut' }, pos)
    const c = centre(one(sel), cam)
    const x = gsap.utils.clamp(w - w * s, 0, w / 2 - c.x * s)
    const y = gsap.utils.clamp(h - h * s, 0, h / 2 - c.y * s)
    return t.to(cam, { scale: s, x, y, duration: d, ease: 'expo.inOut' }, pos)
  }
  const type = (sel: string, text: string, per: number) => {
    const el = one(sel)
    for (let i = 1; i <= text.length; i++) t.set(el, { textContent: text.slice(0, i) }, `+=${per}`)
  }
  const focus = (sel: string) => t.to(one(sel), { borderColor: 'var(--s-cobalt)', boxShadow: '0 0 0 4px rgba(107,120,255,.25)', duration: 0.2 }, '<')
  const blur = (sel: string) => t.to(one(sel), { borderColor: 'var(--s-line)', boxShadow: '0 0 0 0 rgba(107,120,255,0)', duration: 0.2 })

  if (q('.bars i').length) t.from(q('.bars i'), { scaleY: 0, transformOrigin: '50% 100%', stagger: 0.015, duration: 0.5, ease: 'expo.out' }, 0)
  t.set(cam, { transformOrigin: '0 0' }, 0).set(cursor, { x: w * 0.86, y: h * 0.92, autoAlpha: 1 }).set(ring, { autoAlpha: 0 })

  if (id === 'save') {
    t.set(['.type-ndc', '.type-lot'].map(one), { textContent: '' })
      .set(one('.sheet'), { autoAlpha: 0, x: 60 })
      .set(one('.hint'), { autoAlpha: 0, y: 4 })
      .set(one('.row.new'), { height: 0, autoAlpha: 0 })
      .from(q('.row:not(.new)'), { y: 14, autoAlpha: 0, stagger: 0.08, duration: 0.6, ease: 'expo.out' })
    moveTo('.add', 0.9, '-=0.2')
    click()
    t.to(one('.sheet'), { autoAlpha: 1, x: 0, duration: 0.6, ease: 'expo.out' })
    zoom('.sheet', 1.32, 1.1, '<0.1')
    moveTo('.f-ndc', 0.7, '<0.2')
    click()
    focus('.f-ndc')
    type('.type-ndc', '51991-817-01', 0.06)
    t.to(one('.hint'), { autoAlpha: 1, y: 0, duration: 0.35, ease: 'expo.out' })
    blur('.f-ndc')
    moveTo('.f-lot', 0.5, '<')
    click()
    focus('.f-lot')
    type('.type-lot', 'PK25110035', 0.055)
    blur('.f-lot')
    moveTo('.submit', 0.55, '<')
    click()
    t.to(one('.submit'), { backgroundColor: 'var(--s-mint)', color: '#07130e', duration: 0.2 }, '<')
    zoom(null, 1, 1.0, '+=0.25')
      .to(one('.sheet'), { autoAlpha: 0, x: 60, duration: 0.45, ease: 'power2.in' }, '<')
      .to(one('.row.new'), { height: 'auto', autoAlpha: 1, duration: 0.6, ease: 'expo.out' }, '-=0.4')
      .fromTo(one('.row.new'), { boxShadow: '0 0 0 1px rgba(107,120,255,.9), 0 0 32px rgba(107,120,255,.55)' }, { boxShadow: '0 0 0 1px rgba(107,120,255,0), 0 0 0 rgba(107,120,255,0)', duration: 1.6, ease: 'power2.out' })
      .from(one('.row.new .pill'), { scale: 0, duration: 0.5, ease: 'back.out(3)' }, '<')
      .set(one('.count'), { textContent: '3 packs watched' }, '<')
    moveTo('.list', 1.0, '<')
    t.to({}, { duration: 1.2 })
  } else if (id === 'alert') {
    const counter = { n: 0 }
    const n = one('.n')
    t.set(one('.ib-item.new'), { height: 0, autoAlpha: 0 })
      .set(one('.badge-n'), { scale: 0 })
      .set(one('.scan'), { top: '0%', autoAlpha: 0 })
      .set(one('.dt'), { autoAlpha: 0, y: 16 })
      .set(q('.proof tbody tr'), { autoAlpha: 0, x: -8 })
      .set(q('.eq'), { scale: 0 })
      .set(q('.a-msg > span'), { autoAlpha: 0, y: 6 })
      .set(q('.trail li'), { autoAlpha: 0, x: -6 })
      .set(one('.acts'), { autoAlpha: 0, y: 8 })
      .set(one('.mark'), { backgroundSize: '0% 100%' })
      .set(n, { textContent: '0' })
      .from(q('.ib-item:not(.new)'), { y: 10, autoAlpha: 0, stagger: 0.06, duration: 0.5, ease: 'expo.out' })
      .to(one('.scan'), { autoAlpha: 1, duration: 0.2 })
      .to(one('.scan'), { top: '100%', duration: 1.5, ease: 'power1.inOut' }, '<')
      .to(counter, { n: 20, duration: 1.5, ease: 'none', onUpdate: () => (n.textContent = String(Math.round(counter.n))) }, '<')
      .to(one('.scan'), { autoAlpha: 0, duration: 0.2 })
      .set(one('.status'), { textContent: '1 pack named' }, '<')
      .to(one('.ib-item.new'), { height: 'auto', autoAlpha: 1, duration: 0.6, ease: 'expo.out' }, '<')
      .fromTo(one('.ib-item.new .unread'), { boxShadow: '0 0 0 0 rgba(255,90,82,.8)' }, { boxShadow: '0 0 0 10px rgba(255,90,82,0)', duration: 0.9, repeat: 1, ease: 'power2.out' }, '<0.2')
      .to(one('.badge-n'), { scale: 1, duration: 0.45, ease: 'back.out(3)' }, '<')
    moveTo('.ib-item.new', 0.8, '+=0.1')
    click()
    t.to(one('.ib-item.new'), { backgroundColor: 'var(--s-raise)', boxShadow: 'inset 2px 0 0 var(--s-red)', duration: 0.2 })
      .to(one('.empty'), { autoAlpha: 0, duration: 0.2 }, '<')
      .to(one('.dt'), { autoAlpha: 1, y: 0, duration: 0.55, ease: 'expo.out' }, '<')
    zoom('.dt', 1.16, 1.0, '<0.1')
    t.to(cursor, { autoAlpha: 0, duration: 0.3 }, '<')
      .to(q('.proof tbody tr'), { autoAlpha: 1, x: 0, stagger: 0.16, duration: 0.35, ease: 'power2.out' }, '-=0.4')
      .to(q('.eq'), { scale: 1, stagger: 0.16, duration: 0.35, ease: 'back.out(3)' }, '<0.15')
      .fromTo(q('.proof mark'), { backgroundColor: 'rgba(255,90,82,0)' }, { backgroundColor: 'rgba(255,90,82,.28)', duration: 0.4 })
      .to(q('.a-msg > span'), { autoAlpha: 1, y: 0, stagger: 0.18, duration: 0.4, ease: 'power2.out' })
      .to(one('.mark'), { backgroundSize: '100% 100%', duration: 0.5, ease: 'power2.inOut' })
      .to(q('.trail li'), { autoAlpha: 1, x: 0, stagger: 0.1, duration: 0.3, ease: 'power2.out' })
      .to(one('.acts'), { autoAlpha: 1, y: 0, duration: 0.4, ease: 'expo.out' })
    zoom(null, 1, 0.9, '+=0.6')
    t.to(cursor, { autoAlpha: 1, duration: 0.2 }, '<0.3')
    moveTo('.acts .primary', 0.7, '<')
    t.to(one('.acts .primary'), { boxShadow: '0 0 0 4px rgba(47,214,158,.25)', duration: 0.25 })
      .to({}, { duration: 1.0 })
  } else {
    const steps = q('.v-step')
    t.set(one('.type-hash'), { textContent: '' })
      .set(steps, { autoAlpha: 0.35 })
      .set(one('.rail i'), { scaleY: 0 })
      .set(one('.v-receipt'), { autoAlpha: 0, x: 40 })
      .set(q('.v-receipt dd'), { autoAlpha: 0 })
      .set(one('.verdict'), { autoAlpha: 0, y: 10 })
      .set(q('.seal-draw'), { strokeDashoffset: 60 })
    moveTo('.f-hash', 0.8)
    click()
    focus('.f-hash')
    type('.type-hash', '9f3c41ab07d2…e21a', 0.035)
    blur('.f-hash')
    moveTo('.go', 0.45, '<')
    click()
    t.to(one('.v-receipt'), { autoAlpha: 1, x: 0, duration: 0.6, ease: 'expo.out' })
      .to(cursor, { autoAlpha: 0, duration: 0.3 }, '<')
    steps.forEach((s, i) => {
      t.to(s, { autoAlpha: 1, duration: 0.2 }, i ? '+=0.1' : '<')
        .to(one('.rail i'), { scaleY: (i + 1) / steps.length, duration: 0.4, ease: 'power2.inOut' }, '<')
        .to((s as HTMLElement).querySelector('.v-dot'), { backgroundColor: 'var(--s-mint)', borderColor: 'var(--s-mint)', duration: 0.2 }, '+=0.15')
        .to(q('.v-receipt dd')[i] ?? {}, { autoAlpha: 1, duration: 0.25 }, '<')
    })
    zoom('.verdict', 1.18, 1.2, '+=0.1')
    t.to(one('.verdict'), { autoAlpha: 1, y: 0, duration: 0.6, ease: 'expo.out' }, '<0.2')
      .to(q('.seal-draw'), { strokeDashoffset: 0, duration: 0.7, stagger: 0.25, ease: 'power2.inOut' }, '<0.1')
      .to({}, { duration: 1.4 })
    zoom(null, 1, 0.8)
  }
  return t
}

function play(i: number) {
  active.value = i
  progress.value = 0
  tl?.kill()
  nextTick(() => {
    if (chapter.value.video) return
    tl = build(chapter.value.id)
    // Stretch the script to the chapter's length so every tab bar fills at the same pace.
    tl.timeScale(tl.duration() / chapter.value.seconds)
    if (reducedMotion()) {
      // Show the last frame without firing onComplete, which would chain every chapter forever and freeze the page.
      tl.progress(1, true).pause()
      progress.value = 1
      return
    }
    tl.eventCallback('onUpdate', () => (progress.value = tl!.progress()))
    tl.eventCallback('onComplete', () => play((active.value + 1) % chapters.length))
    if (onScreen && !paused.value) tl.play()
  })
}

watch(paused, (p) => (p ? tl?.pause() : onScreen && tl?.play()))

onMounted(() => {
  play(0)
  trigger = ScrollTrigger.create({
    trigger: root.value!,
    start: 'top 80%',
    end: 'bottom 20%',
    onToggle: (self) => {
      onScreen = self.isActive
      if (onScreen && !paused.value) tl?.play()
      else tl?.pause()
    },
  })
  // The window tilts back to flat as it scrolls into place: a small cinematic push-in.
  if (!reducedMotion())
    gsap.fromTo(
      frame.value!,
      { rotateX: 16, y: 70, scale: 0.92, transformPerspective: 1600 },
      { rotateX: 0, y: 0, scale: 1, ease: 'none', scrollTrigger: { trigger: root.value!, start: 'top bottom', end: 'top 20%', scrub: 0.8 } },
    )
})
onBeforeUnmount(() => {
  tl?.kill()
  trigger?.kill()
})
</script>

<template>
  <div ref="root" class="demo" @mouseenter="paused = true" @mouseleave="paused = false">
    <div class="tabs" role="tablist" aria-label="Product walkthrough">
      <button
        v-for="(c, i) in chapters"
        :key="c.id"
        role="tab"
        :aria-selected="i === active"
        :id="`tab-${c.id}`"
        :aria-controls="`panel-${c.id}`"
        @click="play(i)"
      >
        <span class="mono idx">{{ String(i + 1).padStart(2, '0') }}</span>
        <span>{{ c.label }}</span>
        <span class="bar" aria-hidden="true"><i :style="{ transform: `scaleX(${i === active ? progress : i < active ? 1 : 0})` }" /></span>
      </button>
    </div>

    <div class="backdrop">
      <div ref="frame" class="frame" :id="`panel-${chapter.id}`" role="tabpanel" :aria-labelledby="`tab-${chapter.id}`">
        <div class="chrome">
          <span class="dots" aria-hidden="true"><i /><i /><i /></span>
          <span class="url mono">
            <svg viewBox="0 0 12 12" aria-hidden="true"><rect x="2.5" y="5.5" width="7" height="5" rx="1" /><path d="M4 5.5V4a2 2 0 0 1 4 0v1.5" /></svg>
            {{ chapter.url }}
          </span>
          <span class="mono live"><i />{{ paused ? 'Paused' : 'Live demo' }}</span>
        </div>

        <div class="stage">
          <video v-if="chapter.video" :key="chapter.video" :src="chapter.video" autoplay muted playsinline class="video" @ended="play((active + 1) % chapters.length)" />

          <div v-else class="cam" :key="chapter.id" aria-hidden="true">
            <aside class="side">
              <p class="brand"><b>RC</b> RecallCheck</p>
              <p class="mono grp">Household</p>
              <p class="hh">Home · US</p>
              <nav>
                <span :class="{ on: chapter.id === 'save' }"><i class="ic c1" />Medicines</span>
                <span :class="{ on: chapter.id === 'alert' }"><i class="ic c2" />Alerts <b v-if="chapter.id === 'alert'" class="badge-n">1</b></span>
                <span :class="{ on: chapter.id === 'verify' }"><i class="ic c3" />Verify</span>
              </nav>
              <p class="mono syn"><i />Synthetic demo</p>
            </aside>

            <!-- 1. Save a pack -->
            <main v-if="chapter.id === 'save'" class="main">
              <header class="m-head">
                <div>
                  <h4>Medicines</h4>
                  <p class="mono sub count">2 packs watched</p>
                </div>
                <span class="add">+ Add a pack</span>
              </header>
              <div class="list">
                <div class="row new">
                  <div class="row-in">
                    <span class="sw s-cobalt" />
                    <div><b>Propranolol HCl ER 60 mg</b><p class="mono sub">51991-817-01 · lot PK25110035</p></div>
                    <span class="pill mono">Watching</span>
                  </div>
                </div>
                <div class="row"><div class="row-in"><span class="sw s-violet" /><div><b>Metformin 500 mg</b><p class="mono sub">12345-678-90 · lot SYN0412</p></div><span class="pill mono">Watching</span></div></div>
                <div class="row"><div class="row-in"><span class="sw s-cyan" /><div><b>Atorvastatin 20 mg</b><p class="mono sub">54321-098-76 · lot SYN1187</p></div><span class="pill mono">Watching</span></div></div>
              </div>
              <section class="feed">
                <p class="mono sub">Watcher activity · last 24 h</p>
                <div class="bars"><i v-for="b in bars" :key="b.i" :class="{ hot: false && b.i === 23 }" :style="{ height: b.h + '%' }" /></div>
              </section>
              <div class="sheet">
                <p class="mono sub">Watch a pack</p>
                <label><span>NDC from the box</span><b class="field f-ndc mono"><span class="type-ndc" /><i class="caret" /></b></label>
                <p class="hint mono"><i />Product 51991-0817 · pack 01 · shape 5-4-2</p>
                <label><span>Lot</span><b class="field f-lot mono"><span class="type-lot" /></b></label>
                <span class="submit mono">→ Watch this pack</span>
              </div>
            </main>

            <!-- 2. Alert arrives -->
            <main v-else-if="chapter.id === 'alert'" class="main inbox">
              <section class="ib-list">
                <header class="ib-head">
                  <h4>Alerts</h4>
                  <p class="mono sub"><i class="live-dot" />openFDA · <span class="n">0</span> notices · <span class="status">checking</span></p>
                </header>
                <div class="ib-items">
                  <span class="scan" />
                  <div class="ib-item new">
                    <div class="ib-in">
                      <span class="unread" />
                      <div class="ib-body">
                        <p class="ib-t"><b>Propranolol HCl ER 60 mg</b><time class="mono">now</time></p>
                        <p class="mono sub">D-0194-2027 · Class II · your lot is named</p>
                      </div>
                    </div>
                  </div>
                  <div class="ib-item"><div class="ib-in"><span class="lvl ok" /><div class="ib-body"><p class="ib-t"><b>Hourly check</b><time class="mono">14:00</time></p><p class="mono sub">20 notices · none name your packs</p></div></div></div>
                  <div class="ib-item"><div class="ib-in"><span class="lvl muted" /><div class="ib-body"><p class="ib-t"><b>Recall withdrawn</b><time class="mono">3 Dec</time></p><p class="mono sub">D-0151-2027 · Metformin · closed by FDA</p></div></div></div>
                  <div class="ib-item"><div class="ib-in"><span class="lvl ok" /><div class="ib-body"><p class="ib-t"><b>Pack added</b><time class="mono">1 Dec</time></p><p class="mono sub">Atorvastatin 20 mg · lot SYN1187</p></div></div></div>
                </div>
              </section>
              <section class="ib-detail">
                <p class="empty mono sub">Select an alert</p>
                <article class="dt">
                  <header class="dt-head">
                    <p class="mono kicker"><i />Recall · Class II · FDA · 11 Dec 2026</p>
                    <h5>Propranolol HCl ER capsules, 60 mg</h5>
                  </header>
                  <table class="proof mono">
                    <thead><tr><th /><th>Your pack</th><th>Notice D-0194-2027</th><th /></tr></thead>
                    <tbody>
                      <tr><td>Product</td><td>51991-817</td><td>51991-817</td><td><span class="eq">=</span></td></tr>
                      <tr><td>Package</td><td>01</td><td>01</td><td><span class="eq">=</span></td></tr>
                      <tr><td>Lot</td><td><mark>PK25110035</mark></td><td><mark>PK25110035</mark></td><td><span class="eq">=</span></td></tr>
                    </tbody>
                  </table>
                  <p class="a-msg">
                    <span>The reason given is metal particles found in the product.</span>
                    <span><b class="mark">Speak to your pharmacist</b> about this pack before your next dose.</span>
                  </p>
                  <ol class="trail mono">
                    <li><i class="d1" />Watcher<span>15:00:02</span></li>
                    <li><i class="d2" />Matcher · code and lot<span>15:00:03</span></li>
                    <li><i class="d3" />Checker · agreed<span>15:00:05</span></li>
                    <li><i class="d4" />Signed · AWS KMS<span>9f3c…e21a</span></li>
                  </ol>
                  <footer class="acts">
                    <span class="primary mono">I've spoken to my pharmacist</span>
                    <span class="ghost mono">Share with caregiver</span>
                    <span class="ghost mono">Verify →</span>
                  </footer>
                </article>
              </section>
            </main>

            <!-- 3. Verify -->
            <main v-else class="main verify">
              <header class="m-head">
                <div>
                  <h4>Check a receipt</h4>
                  <p class="mono sub">Runs in this browser with WebCrypto</p>
                </div>
              </header>
              <div class="hash-row">
                <b class="field f-hash mono"><span class="type-hash" /></b>
                <span class="go mono">Verify</span>
              </div>
              <div class="v-grid">
                <ol class="v-steps">
                  <li class="rail"><i /></li>
                  <li class="v-step"><span class="v-dot" /><div><b>Fetch the receipt</b><p class="mono sub">GET /receipts/9f3c…e21a</p></div></li>
                  <li class="v-step"><span class="v-dot" /><div><b>Rebuild and hash it</b><p class="mono sub">SHA-256 matches the address</p></div></li>
                  <li class="v-step"><span class="v-dot" /><div><b>Find the signing key</b><p class="mono sub">kid fb8e3403 · P-256</p></div></li>
                  <li class="v-step"><span class="v-dot" /><div><b>Check the signature</b><p class="mono sub">ES256 · valid</p></div></li>
                </ol>
                <div class="v-receipt">
                  <p class="mono sub">Alert receipt</p>
                  <dl class="mono">
                    <dt>Notice</dt><dd>D-0194-2027</dd>
                    <dt>Product</dt><dd>NDC 51991-817-01</dd>
                    <dt>Lot listed</dt><dd>Yes</dd>
                    <dt>Second model</dt><dd>Agreed</dd>
                  </dl>
                  <div class="verdict">
                    <svg viewBox="0 0 40 40" class="seal"><circle class="seal-draw" cx="20" cy="20" r="16" pathLength="60" /><path class="seal-draw" d="M13 20.5l5 5 9-11" pathLength="60" /></svg>
                    <div><b>Genuine</b><p class="mono sub">Exactly as RecallCheck signed it.</p></div>
                  </div>
                </div>
              </div>
            </main>

            <span class="cursor"><svg viewBox="0 0 24 24"><path d="M3 2l17 9.5-7.3 1.6L9.4 20z" /></svg></span>
            <span class="click" />
          </div>
        </div>
      </div>
    </div>
    <p class="caption" aria-live="polite">{{ chapter.caption }}</p>
  </div>
</template>

<style scoped>
.demo {
  /* The push-in tilt widens the window's near edge past the viewport. */
  overflow-x: clip;
  /* The recording is always the dark app, whatever the page theme. */
  --s-bg: #0b0d14;
  --s-panel: #121522;
  --s-raise: #181c2c;
  --s-line: #262b40;
  --s-ink: #eef0f7;
  --s-soft: #8a91aa;
  --s-cobalt: #6b78ff;
  --s-violet: #b48cff;
  --s-cyan: #4fd1ff;
  --s-mint: #2fd69e;
  --s-red: #ff5a52;
}
.tabs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  border-top: 1px solid var(--rule);
}
.tabs button {
  position: relative;
  display: flex;
  gap: 0.8rem;
  align-items: baseline;
  padding: 1rem 1rem 1.2rem 0;
  background: none;
  border: 0;
  border-right: 1px solid var(--rule-soft);
  font: 600 0.98rem/1.2 var(--sans);
  color: var(--ink-soft);
  text-align: left;
  cursor: pointer;
}
.tabs button + button {
  padding-left: 1rem;
}
.tabs button:last-child {
  border-right: 0;
}
.tabs button[aria-selected='true'],
.tabs button:hover {
  color: var(--ink);
}
.idx {
  font-size: 0.72rem;
  color: var(--seal);
}
.bar {
  position: absolute;
  left: 0;
  right: 0;
  top: -1px;
  height: 2px;
  overflow: hidden;
}
.bar i {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, var(--s-cobalt), var(--s-violet), var(--s-mint));
  transform-origin: left;
  transform: scaleX(0);
}

/* The colourful stage the window floats on. */
.backdrop {
  position: relative;
  margin-top: 1.2rem;
  padding: clamp(18px, 4.5vw, 64px);
  background: #07080d;
  overflow: hidden;
  isolation: isolate;
  perspective: 1600px;
}
.backdrop::before {
  content: '';
  position: absolute;
  inset: -30%;
  z-index: -1;
  background:
    radial-gradient(38% 42% at 18% 22%, rgba(43, 59, 255, 0.85), transparent 70%),
    radial-gradient(32% 38% at 82% 16%, rgba(180, 140, 255, 0.7), transparent 70%),
    radial-gradient(36% 40% at 86% 84%, rgba(47, 214, 158, 0.55), transparent 70%),
    radial-gradient(34% 38% at 14% 86%, rgba(79, 209, 255, 0.6), transparent 70%),
    radial-gradient(24% 28% at 52% 56%, rgba(255, 90, 82, 0.28), transparent 70%);
  filter: blur(30px) saturate(1.2);
  animation: drift 22s ease-in-out infinite alternate;
}
.backdrop::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  background:
    linear-gradient(rgba(255, 255, 255, 0.05) 1px, transparent 1px) 0 0 / 48px 48px,
    linear-gradient(90deg, rgba(255, 255, 255, 0.05) 1px, transparent 1px) 0 0 / 48px 48px;
  mask-image: radial-gradient(70% 70% at 50% 50%, #000, transparent);
}
@keyframes drift {
  to {
    transform: translate3d(4%, -3%, 0) rotate(8deg) scale(1.08);
  }
}

.frame {
  position: relative;
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 12px;
  overflow: hidden;
  background: var(--s-bg);
  color: var(--s-ink);
  box-shadow:
    0 0 0 1px rgba(0, 0, 0, 0.6),
    0 40px 120px -30px rgba(10, 14, 60, 0.9),
    0 0 80px -20px rgba(107, 120, 255, 0.45);
  transform-origin: 50% 0;
}
.chrome {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 0.6rem 0.9rem;
  background: #0e1019;
  border-bottom: 1px solid var(--s-line);
}
.dots {
  display: flex;
  gap: 7px;
}
.dots i {
  width: 11px;
  height: 11px;
  border-radius: 50%;
  background: var(--s-red);
}
.dots i:nth-child(2) {
  background: #ffc94d;
}
.dots i:nth-child(3) {
  background: var(--s-mint);
}
.url {
  flex: 1;
  display: flex;
  gap: 0.5rem;
  align-items: center;
  justify-content: center;
  font-size: 0.72rem;
  color: var(--s-soft);
  background: var(--s-panel);
  border: 1px solid var(--s-line);
  border-radius: 6px;
  padding: 0.32rem 0.7rem;
  max-width: 420px;
  margin-inline: auto;
}
.url svg {
  width: 11px;
  height: 11px;
  fill: none;
  stroke: var(--s-mint);
  stroke-width: 1.3;
}
.live {
  display: flex;
  gap: 0.45rem;
  align-items: center;
  font-size: 0.64rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--s-soft);
}
.live i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--s-red);
  box-shadow: 0 0 10px var(--s-red);
}

.stage {
  position: relative;
  aspect-ratio: 16 / 9;
  min-height: 380px;
  overflow: hidden;
  font-size: 13px;
}
.video {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.cam {
  position: absolute;
  inset: 0;
  display: grid;
  grid-template-columns: 190px minmax(0, 1fr);
  will-change: transform;
}
.mono {
  font-family: var(--mono);
}
.sub {
  margin: 0;
  font-size: 0.72rem;
  color: var(--s-soft);
}

/* sidebar */
.side {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 1.1rem 0.9rem;
  background: var(--s-panel);
  border-right: 1px solid var(--s-line);
}
.brand {
  display: flex;
  gap: 0.55rem;
  align-items: center;
  margin: 0 0 0.9rem;
  font-weight: 700;
}
.brand b {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: 6px;
  font-size: 0.66rem;
  background: linear-gradient(135deg, var(--s-cobalt), var(--s-violet));
  color: #fff;
}
.grp {
  margin: 0;
  font-size: 0.6rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--s-soft);
}
.hh {
  margin: 0 0 0.6rem;
  font-weight: 600;
}
.side nav {
  display: grid;
  gap: 2px;
}
.side nav span {
  display: flex;
  gap: 0.6rem;
  align-items: center;
  padding: 0.5rem 0.6rem;
  border-radius: 6px;
  color: var(--s-soft);
}
.side nav span.on {
  background: var(--s-raise);
  color: var(--s-ink);
  box-shadow: inset 2px 0 0 var(--s-cobalt);
}
.ic {
  width: 8px;
  height: 8px;
  border-radius: 2px;
}
.c1 {
  background: var(--s-cobalt);
}
.c2 {
  background: var(--s-red);
}
.c3 {
  background: var(--s-mint);
}
.badge-n {
  margin-left: auto;
  min-width: 18px;
  padding: 1px 6px;
  border-radius: 9px;
  background: var(--s-red);
  color: #fff;
  font-size: 0.66rem;
  text-align: center;
}
.syn {
  margin: auto 0 0;
  display: flex;
  gap: 0.45rem;
  align-items: center;
  font-size: 0.6rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--s-soft);
}
.syn i {
  width: 6px;
  height: 6px;
  background: var(--s-cobalt);
}

/* main */
.main {
  position: relative;
  padding: 1.3rem 1.5rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
  min-width: 0;
}
.m-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 1rem;
}
.m-head h4 {
  margin: 0 0 0.2rem;
  font: 700 1.25rem/1.1 var(--sans);
  letter-spacing: -0.01em;
}
.add,
.submit,
.go {
  padding: 0.55rem 0.85rem;
  border-radius: 6px;
  font-size: 0.72rem;
  font-weight: 500;
  background: var(--s-cobalt);
  color: #fff;
  white-space: nowrap;
}
.list {
  position: relative;
  display: grid;
  gap: 8px;
  max-width: 560px;
}
.row {
  overflow: hidden;
  border: 1px solid var(--s-line);
  border-radius: 8px;
  background: var(--s-panel);
}
.row-in {
  position: relative;
  display: flex;
  gap: 0.8rem;
  align-items: center;
  padding: 0.7rem 0.9rem;
}
.row-in b {
  font-weight: 600;
}
.sw {
  width: 30px;
  height: 30px;
  border-radius: 7px;
  flex: none;
}
.s-cobalt {
  background: linear-gradient(135deg, var(--s-cobalt), #3542ff);
}
.s-violet {
  background: linear-gradient(135deg, var(--s-violet), #8257ff);
}
.s-cyan {
  background: linear-gradient(135deg, var(--s-cyan), #2b8cff);
}
.pill {
  margin-left: auto;
  padding: 0.22rem 0.55rem;
  border-radius: 99px;
  font-size: 0.62rem;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--s-mint);
  background: rgba(47, 214, 158, 0.12);
  border: 1px solid rgba(47, 214, 158, 0.35);
}

.sheet {
  position: absolute;
  top: 1.1rem;
  right: 1.2rem;
  width: min(300px, 46%);
  display: grid;
  gap: 0.7rem;
  padding: 1.1rem;
  border-radius: 10px;
  background: var(--s-raise);
  border: 1px solid var(--s-line);
  box-shadow: 0 30px 60px -20px rgba(0, 0, 0, 0.7);
}
.sheet label {
  display: grid;
  gap: 0.3rem;
  font-size: 0.74rem;
  font-weight: 600;
}
.field {
  display: flex;
  align-items: center;
  min-height: 2.3rem;
  padding: 0 0.75rem;
  border-radius: 6px;
  border: 1px solid var(--s-line);
  background: var(--s-bg);
  font-weight: 400;
  font-size: 0.8rem;
}
.caret {
  width: 1px;
  height: 1.1em;
  background: var(--s-ink);
  margin-left: 2px;
  animation: blink 1s steps(2) infinite;
}
@keyframes blink {
  50% {
    opacity: 0;
  }
}
.hint {
  display: flex;
  gap: 0.45rem;
  align-items: center;
  margin: 0;
  font-size: 0.66rem;
  color: var(--s-mint);
}
.hint i {
  width: 6px;
  height: 6px;
  background: var(--s-mint);
}
.submit {
  justify-self: start;
}

.feed {
  margin-top: auto;
  max-width: 560px;
  padding: 0.8rem 0.9rem;
  border-radius: 8px;
  border: 1px solid var(--s-line);
  background: var(--s-panel);
}
.bars {
  display: flex;
  align-items: flex-end;
  gap: 4px;
  height: 64px;
  margin-top: 0.6rem;
}
.bars i {
  flex: 1;
  border-radius: 2px 2px 0 0;
  background: linear-gradient(var(--s-violet), var(--s-cobalt));
  opacity: 0.85;
}
.bars i:nth-child(3n) {
  background: linear-gradient(var(--s-cyan), var(--s-cobalt));
}
.bars i.hot {
  background: linear-gradient(var(--s-red), #ff8a5c);
  box-shadow: 0 0 16px rgba(255, 90, 82, 0.7);
  opacity: 1;
}

/* alert: a split inbox, list on the left, the evidence on the right */
.inbox {
  display: grid;
  grid-template-columns: minmax(220px, 0.8fr) minmax(0, 1.4fr);
  gap: 0;
  padding: 0;
}
.ib-list {
  display: flex;
  flex-direction: column;
  border-right: 1px solid var(--s-line);
  min-width: 0;
}
.ib-head {
  padding: 1.2rem 1.1rem 0.9rem;
  border-bottom: 1px solid var(--s-line);
}
.ib-head h4 {
  margin: 0 0 0.25rem;
  font: 700 1.2rem/1.1 var(--sans);
}
.ib-items {
  position: relative;
}
.ib-item {
  overflow: hidden;
  border-bottom: 1px solid var(--s-line);
}
.ib-in {
  display: flex;
  gap: 0.7rem;
  align-items: flex-start;
  padding: 0.75rem 1.1rem;
}
.ib-body {
  flex: 1;
  min-width: 0;
}
.ib-t {
  display: flex;
  justify-content: space-between;
  gap: 0.6rem;
  margin: 0 0 0.15rem;
}
.ib-t b {
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ib-t time {
  font-size: 0.66rem;
  color: var(--s-soft);
}
.unread,
.lvl {
  width: 8px;
  height: 8px;
  margin-top: 5px;
  flex: none;
  border-radius: 50%;
}
.unread {
  background: var(--s-red);
}
.lvl.ok {
  background: var(--s-mint);
  opacity: 0.6;
}
.lvl.muted {
  background: var(--s-soft);
  opacity: 0.5;
}
.live-dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  margin-right: 0.4rem;
  border-radius: 50%;
  background: var(--s-mint);
  box-shadow: 0 0 8px var(--s-mint);
}
.scan {
  position: absolute;
  left: 0;
  right: 0;
  height: 2px;
  z-index: 2;
  background: linear-gradient(90deg, transparent, var(--s-cyan), var(--s-violet), transparent);
  box-shadow: 0 0 24px 4px rgba(79, 209, 255, 0.45);
}
.ib-detail {
  position: relative;
  padding: 1.3rem 1.5rem;
  min-width: 0;
}
.empty {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  margin: 0;
}
.dt {
  display: grid;
  gap: 0.95rem;
}
.kicker {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  margin: 0 0 0.35rem;
  font-size: 0.64rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--s-red);
}
.kicker i {
  width: 7px;
  height: 7px;
  background: var(--s-red);
}
.dt-head h5 {
  margin: 0;
  font: 700 1.15rem/1.2 var(--sans);
}
.proof {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.74rem;
}
.proof th {
  text-align: left;
  font-weight: 500;
  font-size: 0.62rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--s-soft);
  padding: 0 0.6rem 0.45rem 0;
  border-bottom: 1px solid var(--s-line);
}
.proof td {
  padding: 0.5rem 0.6rem 0.5rem 0;
  border-bottom: 1px solid var(--s-line);
}
.proof td:first-child {
  color: var(--s-soft);
}
.proof mark {
  color: var(--s-ink);
  background: transparent;
  padding: 0.05em 0.25em;
}
.eq {
  display: inline-grid;
  place-items: center;
  width: 18px;
  height: 18px;
  border-radius: 4px;
  background: rgba(47, 214, 158, 0.16);
  color: var(--s-mint);
  font-weight: 700;
}
.a-msg {
  display: grid;
  gap: 0.25rem;
  margin: 0;
  color: #c3c8d8;
  line-height: 1.45;
}
.mark {
  color: #0b0d14;
  padding: 0 0.2em;
  background: linear-gradient(90deg, var(--s-mint), var(--s-cyan)) no-repeat 0 0 / 100% 100%;
}
.trail {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.35rem 1rem;
  font-size: 0.66rem;
  color: var(--s-soft);
}
.trail li {
  display: flex;
  gap: 0.45rem;
  align-items: center;
}
.trail li span {
  margin-left: auto;
  color: #5d6480;
}
.trail i {
  width: 6px;
  height: 6px;
  flex: none;
}
.d1 {
  background: var(--s-cyan);
}
.d2 {
  background: var(--s-cobalt);
}
.d3 {
  background: var(--s-violet);
}
.d4 {
  background: var(--s-mint);
}
.acts {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}
.acts span {
  padding: 0.5rem 0.75rem;
  border-radius: 6px;
  font-size: 0.68rem;
}
.acts .primary {
  background: var(--s-mint);
  color: #07130e;
  font-weight: 500;
}
.acts .ghost {
  border: 1px solid var(--s-line);
  color: var(--s-ink);
}

/* verify */
.hash-row {
  display: flex;
  gap: 0.5rem;
  max-width: 520px;
}
.hash-row .field {
  flex: 1;
}
.v-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 1.6rem;
  align-items: start;
}
.v-steps {
  position: relative;
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 1rem;
}
.rail {
  position: absolute;
  left: 7px;
  top: 8px;
  bottom: 8px;
  width: 2px;
  background: var(--s-line);
}
.rail i {
  display: block;
  height: 100%;
  background: linear-gradient(var(--s-cobalt), var(--s-violet), var(--s-mint));
  transform-origin: top;
}
.v-step {
  position: relative;
  display: flex;
  gap: 0.8rem;
  align-items: flex-start;
}
.v-dot {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: 2px solid var(--s-line);
  background: var(--s-bg);
  margin-top: 1px;
  flex: none;
}
.v-receipt {
  padding: 1rem 1.1rem;
  border-radius: 10px;
  background: var(--s-raise);
  border: 1px solid var(--s-line);
}
.v-receipt dl {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 0.35rem 1rem;
  font-size: 0.72rem;
  margin: 0.7rem 0;
}
.v-receipt dt {
  color: var(--s-soft);
}
.v-receipt dd {
  margin: 0;
}
.verdict {
  display: flex;
  gap: 0.75rem;
  align-items: center;
  padding: 0.8rem;
  border-radius: 8px;
  background: rgba(47, 214, 158, 0.1);
  border: 1px solid rgba(47, 214, 158, 0.4);
  box-shadow: 0 0 40px -10px rgba(47, 214, 158, 0.6);
}
.verdict b {
  font-size: 1rem;
  color: var(--s-mint);
}
.seal {
  width: 38px;
  height: 38px;
  flex: none;
  fill: none;
  stroke: var(--s-mint);
  stroke-width: 2.4;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.seal-draw {
  stroke-dasharray: 60;
}

/* cursor */
.cursor {
  position: absolute;
  left: 0;
  top: 0;
  z-index: 5;
  width: 22px;
  height: 22px;
  opacity: 0;
  filter: drop-shadow(0 4px 8px rgba(0, 0, 0, 0.6));
}
.cursor svg {
  width: 100%;
  height: 100%;
  fill: #fff;
  stroke: #0b0d14;
  stroke-width: 1.4;
  stroke-linejoin: round;
}
.click {
  position: absolute;
  left: 0;
  top: 0;
  z-index: 4;
  width: 34px;
  height: 34px;
  margin: -17px 0 0 -17px;
  border-radius: 50%;
  border: 2px solid var(--s-cyan);
  opacity: 0;
  pointer-events: none;
}

.caption {
  margin-top: 1rem;
  color: var(--ink-soft);
  max-width: 64ch;
  min-height: 3em;
}

@media (max-width: 760px) {
  .tabs button {
    font-size: 0.82rem;
    flex-direction: column;
    gap: 0.3rem;
  }
  .cam {
    grid-template-columns: 1fr;
  }
  .side {
    display: none;
  }
  .stage {
    aspect-ratio: auto;
    min-height: 460px;
  }
  .v-grid {
    grid-template-columns: 1fr;
  }
  .sheet {
    width: auto;
    left: 1rem;
    right: 1rem;
  }
}
@media (prefers-reduced-motion: reduce) {
  .backdrop::before {
    animation: none;
  }
}
</style>
