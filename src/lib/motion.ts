import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { SplitText } from 'gsap/SplitText'
import { ScrambleTextPlugin } from 'gsap/ScrambleTextPlugin'
import Lenis from 'lenis'

gsap.registerPlugin(ScrollTrigger, SplitText, ScrambleTextPlugin)

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

let lenis: Lenis | undefined
/** Scroll velocity from Lenis, for effects that respond to how fast the page moves. */
export const scroll = { velocity: 0 }

/** Inertial smooth scroll driving ScrollTrigger from one ticker. Off under reduced motion. */
export function startSmoothScroll() {
  if (lenis || reducedMotion()) return
  lenis = new Lenis({ lerp: 0.1, wheelMultiplier: 0.95 })
  lenis.on('scroll', (l: Lenis) => {
    scroll.velocity = l.velocity
    ScrollTrigger.update()
  })
  gsap.ticker.add((time) => lenis?.raf(time * 1000))
  gsap.ticker.lagSmoothing(0)
}

export function scrollToTop() {
  if (lenis) lenis.scrollTo(0, { immediate: true })
  else window.scrollTo(0, 0)
}

export function scrollToElement(el: Element) {
  if (lenis) lenis.scrollTo(el as HTMLElement, { offset: -72, duration: 1.4 })
  else el.scrollIntoView({ behavior: 'smooth' })
}

const SCRAMBLE = '0123456789ABCDEF-'

/**
 * Wires every motion hook inside root, declared in markup:
 *   data-split          heading rises line by line out of masks (on load if data-split="load", else on scroll)
 *   data-scramble       mono text decodes from noise when it enters
 *   data-wipe           block opens with a clip-path wipe
 *   data-parallax="n"   inner image drifts n% against the scroll, inside its mask
 *   data-count          number counts up from zero
 *   data-stagger        direct children rise in sequence
 *   data-magnetic       element leans towards the pointer
 * Returns a cleanup that reverts every tween, split and trigger.
 */
export function wireMotion(root: HTMLElement): () => void {
  if (reducedMotion()) return () => {}
  const cleanups: (() => void)[] = []

  const ctx = gsap.context(() => {
    root.querySelectorAll<HTMLElement>('[data-split]').forEach((el) => {
      const onLoad = el.dataset.split === 'load'
      const split = SplitText.create(el, { type: 'lines', mask: 'lines', linesClass: 'line' })
      gsap.from(split.lines, {
        yPercent: 110,
        rotate: 2.5,
        transformOrigin: '0% 100%',
        duration: 1.15,
        ease: 'expo.out',
        stagger: 0.09,
        delay: onLoad ? 0.25 : 0,
        scrollTrigger: onLoad ? undefined : { trigger: el, start: 'top 85%' },
      })
    })

    root.querySelectorAll<HTMLElement>('[data-scramble]').forEach((el, i) => {
      const text = el.textContent ?? ''
      gsap.from(el, {
        scrambleText: { text: text.replace(/\S/g, '·'), chars: SCRAMBLE, speed: 0.6 },
        duration: 0.9 + Math.min(text.length, 40) * 0.012,
        delay: el.closest('[data-split-group="load"]') ? 0.5 + i * 0.05 : 0,
        ease: 'none',
        scrollTrigger: el.closest('[data-split-group="load"]') ? undefined : { trigger: el, start: 'top 92%' },
      })
    })

    root.querySelectorAll<HTMLElement>('[data-wipe]').forEach((el) => {
      gsap.fromTo(
        el,
        { clipPath: 'inset(0 0 100% 0)' },
        {
          clipPath: 'inset(0 0 0% 0)',
          duration: 1.4,
          ease: 'expo.inOut',
          delay: el.dataset.wipe === 'load' ? 0.15 : 0,
          scrollTrigger: el.dataset.wipe === 'load' ? undefined : { trigger: el, start: 'top 85%' },
        },
      )
    })

    root.querySelectorAll<HTMLElement>('[data-parallax]').forEach((el) => {
      const amount = Number(el.dataset.parallax) || 12
      gsap.fromTo(
        el,
        { yPercent: -amount, scale: 1.18 },
        { yPercent: amount, scale: 1.04, ease: 'none', scrollTrigger: { trigger: el.parentElement, start: 'top bottom', end: 'bottom top', scrub: true } },
      )
    })

    root.querySelectorAll<HTMLElement>('[data-count]').forEach((el) => {
      const end = Number(el.dataset.count)
      const suffix = el.dataset.suffix ?? ''
      const state = { v: 0 }
      gsap.to(state, {
        v: end,
        duration: 1.6,
        ease: 'power3.out',
        scrollTrigger: { trigger: el, start: 'top 90%' },
        onUpdate: () => (el.textContent = `${Math.round(state.v)}${suffix}`),
      })
    })

    root.querySelectorAll<HTMLElement>('[data-stagger]').forEach((el) => {
      gsap.from(el.children, {
        y: 28,
        autoAlpha: 0,
        duration: 0.9,
        ease: 'expo.out',
        stagger: 0.07,
        scrollTrigger: { trigger: el, start: 'top 85%' },
      })
    })
  }, root)
  cleanups.push(() => ctx.revert())

  // Magnetic elements: quickTo keeps the follow springy without a tween per pointer event.
  root.querySelectorAll<HTMLElement>('[data-magnetic]').forEach((el) => {
    const x = gsap.quickTo(el, 'x', { duration: 0.6, ease: 'elastic.out(1, 0.4)' })
    const y = gsap.quickTo(el, 'y', { duration: 0.6, ease: 'elastic.out(1, 0.4)' })
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      x((e.clientX - (r.left + r.width / 2)) * 0.28)
      y((e.clientY - (r.top + r.height / 2)) * 0.36)
    }
    const leave = () => (x(0), y(0))
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerleave', leave)
    cleanups.push(() => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerleave', leave)
    })
  })

  // Fonts change line breaks; recompute trigger positions once they are in.
  document.fonts?.ready.then(() => ScrollTrigger.refresh())
  return () => cleanups.forEach((c) => c())
}

export { gsap, ScrollTrigger }
