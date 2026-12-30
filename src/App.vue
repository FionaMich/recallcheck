<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue'
import { RouterLink, RouterView, useRoute } from 'vue-router'
import { theme, toggleTheme } from './lib/theme'
import { gsap, reducedMotion, ScrollTrigger, scrollToElement, scrollToTop, startSmoothScroll } from './lib/motion'
import { SplitText } from 'gsap/SplitText'

const route = useRoute()
const mark = ref<HTMLElement>()

onMounted(() => {
  startSmoothScroll()
  if (reducedMotion()) return
  // The footer wordmark rises letter by letter as the page ends, scrubbed to the scroll.
  const split = SplitText.create(mark.value!, { type: 'chars', mask: 'chars' })
  gsap.from(split.chars, {
    yPercent: 100,
    ease: 'none',
    stagger: 0.04,
    scrollTrigger: { trigger: mark.value!, start: 'top bottom', end: 'bottom bottom', scrub: 0.8 },
  })
})

// Route changes: jump to the top or glide to a hash, then let triggers measure the new page.
watch(
  () => route.fullPath,
  async () => {
    await nextTick()
    const el = route.hash ? document.querySelector(route.hash) : null
    if (el) scrollToElement(el)
    else scrollToTop()
    ScrollTrigger.refresh()
  },
)
</script>

<template>
  <p class="banner wrap" role="note">
    <span class="tag">Synthetic demo</span>
    <span>Every household, medicine and alert here is invented. The recall notices are real FDA records.</span>
  </p>

  <header class="top">
    <div class="wrap bar">
      <RouterLink to="/" class="brand" aria-label="RecallCheck, home">RecallCheck</RouterLink>
      <nav aria-label="Main">
        <RouterLink :to="{ path: '/', hash: '#how' }" class="nav">How it works</RouterLink>
        <RouterLink to="/recall/sample" class="nav">A recall</RouterLink>
        <RouterLink to="/ask" class="nav">Ask</RouterLink>
        <RouterLink to="/pharmacy" class="nav">Pharmacy</RouterLink>
        <RouterLink to="/verify" class="nav">Verify</RouterLink>
        <a href="https://github.com/FionaMich/recallcheck" class="nav">Source</a>
        <button class="theme" type="button" :aria-pressed="theme === 'dark'" @click="toggleTheme">
          <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.25" /><path d="M8 1.75a6.25 6.25 0 0 1 0 12.5z" /></svg>
          <span>{{ theme === 'dark' ? 'Light' : 'Dark' }}</span>
          <span class="sr-only">mode</span>
        </button>
        <RouterLink to="/app" class="btn">Your medicines</RouterLink>
      </nav>
    </div>
  </header>

  <main id="main">
    <RouterView />
  </main>

  <footer class="foot">
    <div class="wrap cells">
      <p class="disclaimer">
        RecallCheck tells you that a recall notice names your pack. It never tells you to stop or change a medicine. Speak to your pharmacist.
      </p>
      <ul class="links mono">
        <li><RouterLink to="/recall/sample">A recall, explained</RouterLink></li>
        <li><RouterLink to="/ask">Ask the recalls</RouterLink></li>
        <li><RouterLink to="/pharmacy">Pharmacy mode</RouterLink></li>
        <li><RouterLink to="/verify">Verify a receipt</RouterLink></li>
        <li><a href="https://github.com/FionaMich/recallcheck">Source, MIT licence</a></li>
        <li>AWS Amplify Gen 2 · eu-north-1</li>
      </ul>
    </div>
    <p ref="mark" class="mark" aria-hidden="true">RecallCheck</p>
  </footer>
</template>

<style scoped>
.banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem 1.2rem;
  padding-block: 0.55rem;
  font-size: 0.8rem;
  color: var(--ink-soft);
}
.banner .tag {
  color: var(--seal);
}

.top {
  position: sticky;
  top: 0;
  z-index: 20;
  background: color-mix(in srgb, var(--paper) 88%, transparent);
  backdrop-filter: blur(10px);
  border-block: 1px solid var(--rule);
}
.bar {
  display: flex;
  align-items: stretch;
  justify-content: space-between;
  min-height: 56px;
}
.brand {
  display: inline-flex;
  align-items: center;
  padding: 0 0.9rem;
  margin-block: 9px;
  background: var(--ink);
  color: var(--paper);
  font: 800 1.02rem/1 var(--display);
  font-stretch: 125%;
  text-transform: uppercase;
  letter-spacing: -0.02em;
  text-decoration: none;
}
nav {
  display: flex;
  align-items: center;
  gap: clamp(0.6rem, 2vw, 1.6rem);
}
.nav,
.theme {
  font: 500 0.74rem/1 var(--mono);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  text-decoration: none;
  color: var(--ink-soft);
}
.nav:hover,
.nav.router-link-exact-active {
  color: var(--ink);
}
.theme {
  display: inline-flex;
  align-items: center;
  gap: 0.5em;
  background: none;
  border: 1px solid var(--rule-soft);
  padding: 0.55em 0.75em;
  cursor: pointer;
  color: var(--ink);
}
.theme:hover {
  border-color: var(--ink);
}
.theme svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.4;
  transition: transform 0.5s var(--ease);
}
.theme svg path {
  fill: currentColor;
  stroke: none;
}
.theme[aria-pressed='true'] svg {
  transform: rotate(180deg);
}
nav .btn {
  padding-block: 0.8em;
}
@media (max-width: 720px) {
  .nav {
    display: none;
  }
  .theme span:not(.sr-only) {
    display: none;
  }
}

.foot {
  margin-top: var(--section);
  border-top: 1px solid var(--rule);
  overflow: hidden;
}
.cells {
  display: grid;
  grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
  gap: 2rem;
  padding-block: 2rem 3rem;
}
@media (max-width: 760px) {
  .cells {
    grid-template-columns: 1fr;
  }
}
.disclaimer {
  font: 600 clamp(1.2rem, 2vw, 1.6rem)/1.25 var(--sans);
  letter-spacing: -0.01em;
  max-width: 36ch;
}
.links {
  list-style: none;
  margin: 0;
  padding: 0;
  font-size: 0.78rem;
  color: var(--ink-soft);
  display: grid;
  gap: 0.55rem;
  align-content: start;
}
.mark {
  font: 860 clamp(4rem, 17.4vw, 16rem)/0.74 var(--display);
  font-stretch: 125%;
  text-transform: uppercase;
  letter-spacing: -0.045em;
  white-space: nowrap;
  text-align: center;
  margin-bottom: -0.1em;
  color: var(--ink);
  user-select: none;
}
</style>
