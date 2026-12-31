<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue'
import { RouterLink, RouterView, useRoute } from 'vue-router'
import { theme, toggleTheme } from './lib/theme'
import { gsap, reducedMotion, ScrollTrigger, scrollToElement, scrollToTop, startSmoothScroll } from './lib/motion'
import { SplitText } from 'gsap/SplitText'

const route = useRoute()
const mark = ref<HTMLElement>()
const menuOpen = ref(false)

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
    menuOpen.value = false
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
    <span>Every household, medicine and alert here is invented. The recall notices are real, from the FDA, Health Canada and the EMA.</span>
  </p>

  <header class="top" @keydown.esc="menuOpen = false">
    <div class="bar" :class="{ open: menuOpen }">
      <RouterLink to="/" class="brand" aria-label="RecallCheck, home">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="2" width="8" height="20" rx="4" transform="rotate(45 12 12)" /><path d="M9.2 9.2l5.6 5.6" /></svg>
        RecallCheck
      </RouterLink>
      <nav id="menu" aria-label="Main">
        <RouterLink :to="{ path: '/', hash: '#how' }" class="nav">How it works</RouterLink>
        <RouterLink to="/recall/sample" class="nav">A recall</RouterLink>
        <RouterLink to="/ask" class="nav">Ask</RouterLink>
        <RouterLink to="/pharmacy" class="nav">Pharmacy</RouterLink>
        <RouterLink to="/verify" class="nav">Verify</RouterLink>
        <a href="https://github.com/FionaMich/recallcheck" class="nav">Source</a>
      </nav>
      <button class="round theme" type="button" :aria-pressed="theme === 'dark'" @click="toggleTheme">
        <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.25" /><path d="M8 1.75a6.25 6.25 0 0 1 0 12.5z" /></svg>
        <span class="sr-only">{{ theme === 'dark' ? 'Light' : 'Dark' }} mode</span>
      </button>
      <RouterLink to="/app" class="btn plain">Your medicines</RouterLink>
      <button class="round burger" type="button" aria-controls="menu" :aria-expanded="menuOpen" @click="menuOpen = !menuOpen">
        <svg viewBox="0 0 16 16" aria-hidden="true"><path :d="menuOpen ? 'M4 4l8 8M12 4l-8 8' : 'M2.5 5.5h11M2.5 10.5h11'" /></svg>
        <span class="sr-only">{{ menuOpen ? 'Close menu' : 'Open menu' }}</span>
      </button>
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
        <li>AWS Amplify Gen 3 · eu-north-1</li>
      </ul>
    </div>
    <p ref="mark" class="mark" aria-hidden="true">RecallCheck</p>
  </footer>
</template>

<style scoped>
main {
  min-height: 100svh; /* Keeps the footer out of sight while a page loads. */
}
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
  height: var(--menu);
  padding: 14px var(--gutter);
  pointer-events: none;
}
.bar {
  pointer-events: auto;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  max-width: 1080px;
  margin-inline: auto;
  padding: 0.45rem 0.45rem 0.45rem 1.2rem;
  border: 1px solid color-mix(in srgb, var(--card) 60%, transparent);
  border-radius: 31px;
  background: color-mix(in srgb, var(--card) 84%, transparent);
  backdrop-filter: blur(18px) saturate(1.4);
  box-shadow: 0 12px 36px -14px var(--shadow);
}
.brand {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  margin-right: auto;
  font: 720 1.1rem/1 var(--display);
  letter-spacing: -0.03em;
  text-decoration: none;
}
.brand svg {
  width: 22px;
  height: 22px;
  fill: none;
  stroke: var(--amber);
  stroke-width: 2.2;
}
nav {
  display: flex;
  align-items: center;
}
.nav {
  padding: 0.75rem 0.85rem;
  border-radius: 999px;
  font: 550 0.93rem/1 var(--sans);
  text-decoration: none;
  color: var(--ink-soft);
  transition: background 0.2s var(--ease);
}
.nav:hover,
.nav.router-link-exact-active:not([href*='#']) {
  color: var(--ink);
  background: var(--rule-soft);
}
.round {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 0;
  border-radius: 50%;
  background: none;
  color: var(--ink);
  cursor: pointer;
}
.round:hover {
  background: var(--rule-soft);
}
.round svg {
  width: 17px;
  height: 17px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  transition: transform 0.5s var(--ease);
}
.theme svg path {
  fill: currentColor;
  stroke: none;
}
.theme[aria-pressed='true'] svg {
  transform: rotate(180deg);
}
.burger {
  display: none;
}
@media (max-width: 940px) {
  .bar {
    padding-left: 1rem;
  }
  .burger {
    display: grid;
  }
  nav {
    display: none;
    order: 9;
    flex-basis: 100%;
    flex-direction: column;
    align-items: stretch;
    padding: 0.4rem 0 0.6rem;
  }
  .open nav {
    display: flex;
  }
  .bar.open {
    background: var(--card);
  }
  .nav {
    padding: 0.95rem 0.6rem;
    font-size: 1.15rem;
  }
}
@media (max-width: 440px) {
  .bar:not(.open) {
    flex-wrap: nowrap;
    gap: 0.2rem;
  }
  .bar:not(.open) .theme,
  .brand svg {
    display: none;
  }
  .bar .btn {
    padding-inline: 1.05em;
    font-size: 0.88rem;
    white-space: nowrap;
  }
  .open .btn {
    order: 10;
    flex-basis: 100%;
  }
}

@media (max-width: 350px) {
  .bar:not(.open) {
    padding-left: 0.8rem;
  }
  .brand {
    font-size: 0.95rem;
  }
  .bar:not(.open) .btn {
    padding-inline: 0.8em;
    font-size: 0.8rem;
  }
}

.foot {
  margin-top: var(--section);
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
  font: 740 clamp(2.6rem, 15.2vw, 16rem)/0.8 var(--display);
  font-stretch: 112%;
  letter-spacing: -0.06em;
  white-space: nowrap;
  text-align: center;
  margin-bottom: -0.06em;
  color: var(--ink);
  user-select: none;
}
</style>
