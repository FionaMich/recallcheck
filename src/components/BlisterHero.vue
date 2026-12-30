<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

/**
 * The hero, as one shot that tells the product: a blister strip arrives, its capsules load, a scanner
 * reads every cell, the recalled cell lights, and a cobalt wax seal is pressed onto it. Then it idles.
 *
 * Timeline (seconds from first frame), keyed like a comp:
 *   0.0-1.2  strip enters: rise with overshoot (easeOutBack), camera dolly in (easeOutCubic)
 *   0.6-1.7  capsules drop into cells, staggered diagonally, each with a settle bounce
 *   1.8-2.8  scanner beam sweeps left to right; cells glow as it passes; the match stays lit
 *   2.9-3.9  seal: anticipation, ease-in fall, squash and stretch on impact, ripple, camera shake
 *   3.9-     idle: Lissajous float, spring-damped pointer parallax, orbiting key light, re-scan every 8 s
 * Colours come from the page's CSS tokens and follow the theme switch. Reduced motion renders the end pose.
 */
const host = ref<HTMLDivElement>()
const failed = ref(false)
let cleanup = () => {}

const COLS = 5
const ROWS = 2
const SEALED = 3 // index into cells: column 3, bottom row
const W = 4.9
const H = 2.25

// Easing, as in a graph editor.
const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1)
const seg = (t: number, a: number, b: number) => clamp01((t - a) / (b - a))
const outCubic = (x: number) => 1 - Math.pow(1 - x, 3)
const inCubic = (x: number) => x * x * x
const inOutSine = (x: number) => -(Math.cos(Math.PI * x) - 1) / 2
const outBack = (x: number, s = 1.6) => 1 + (s + 1) * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2)
/** Damped oscillation for squash and wobble: starts at amp, rings at freq, decays at decay. */
const ring = (t: number, amp: number, freq: number, decay: number) => (t <= 0 ? 0 : amp * Math.exp(-decay * t) * Math.cos(freq * t))

function roundedRect(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape()
  s.moveTo(-w / 2 + r, -h / 2)
  s.lineTo(w / 2 - r, -h / 2)
  s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r)
  s.lineTo(w / 2, h / 2 - r)
  s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2)
  s.lineTo(-w / 2 + r, h / 2)
  s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r)
  s.lineTo(-w / 2, -h / 2 + r)
  s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2)
  return s
}

interface Palette {
  seal: string
  ok: string
  dark: boolean
}
function readPalette(): Palette {
  const css = getComputedStyle(document.documentElement)
  const v = (n: string, f: string) => css.getPropertyValue(n).trim() || f
  return { seal: v('--seal', '#2b3bff'), ok: v('--ok', '#00a876'), dark: css.colorScheme.includes('dark') }
}

/** The foil print: product, code and lot repeated in small mono capitals, as on a real strip. */
function drawFoil(canvas: HTMLCanvasElement, p: Palette) {
  const g = canvas.getContext('2d')!
  g.fillStyle = p.dark ? '#d9dce2' : '#f7f8f8'
  g.fillRect(0, 0, canvas.width, canvas.height)
  g.fillStyle = 'rgba(10,12,16,0.5)'
  g.font = '500 15px "IBM Plex Mono", ui-monospace, Menlo, monospace'
  const line = 'PROPRANOLOL HCl ER 60 MG  ·  NDC 51991-817-01  ·  LOT PK25110035  ·  EXP 05/2029  ·  '
  for (let y = 30, i = 0; y < canvas.height; y += 118, i++) g.fillText(line.repeat(3), -((i * 140) % 400), y)
}

function gradientTexture(stops: [number, string][], w = 256, h = 256, radial = true): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  const grd = radial ? g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2) : g.createLinearGradient(0, 0, w, 0)
  for (const [o, col] of stops) grd.addColorStop(o, col)
  g.fillStyle = grd
  g.fillRect(0, 0, w, h)
  return new THREE.CanvasTexture(c)
}

/** A wax seal: squat disc with an uneven poured rim, an embossed ring and a raised tick. */
function waxSeal(wax: THREE.Material): THREE.Group {
  const inner = new THREE.Group()
  const disc = new THREE.CylinderGeometry(0.42, 0.45, 0.12, 72, 1)
  const pos = disc.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const z = pos.getZ(i)
    const a = Math.atan2(z, x)
    const k = 1 + 0.06 * Math.sin(a * 5) + 0.035 * Math.sin(a * 11 + 1.3)
    pos.setX(i, x * k)
    pos.setZ(i, z * k)
  }
  disc.computeVertexNormals()
  inner.add(new THREE.Mesh(disc, wax))
  const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.022, 12, 72), wax)
  ringMesh.rotation.x = Math.PI / 2
  ringMesh.position.y = 0.065
  inner.add(ringMesh)
  const tick = new THREE.Mesh(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([new THREE.Vector3(-0.13, 0, 0.01), new THREE.Vector3(-0.04, 0, 0.1), new THREE.Vector3(0.15, 0, -0.11)]),
      24,
      0.03,
      10,
    ),
    wax,
  )
  tick.position.y = 0.07
  inner.add(tick)
  inner.rotation.x = Math.PI / 2 // face the camera
  // The outer group squashes along the camera axis; offsetting the inner one puts the pivot on the contact face.
  const outer = new THREE.Group()
  inner.position.z = 0.06
  outer.add(inner)
  return outer
}

onMounted(() => {
  const el = host.value!
  let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
  } catch {
    failed.value = true
    return
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  el.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  const key = new THREE.DirectionalLight('#ffffff', 1.3)
  scene.add(key)
  const rim = new THREE.DirectionalLight('#9fb0ff', 0.6)
  rim.position.set(4, -2, -3)
  scene.add(rim)

  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 60)
  let camBase = 9.1

  // ---------------------------------------------------------------- Materials (themed)
  const foilCanvas = document.createElement('canvas')
  foilCanvas.width = 1024
  foilCanvas.height = 480
  const foilTex = new THREE.CanvasTexture(foilCanvas)
  foilTex.colorSpace = THREE.SRGBColorSpace
  foilTex.anisotropy = 8
  const printMat = new THREE.MeshStandardMaterial({ map: foilTex, roughness: 0.5, metalness: 0.15 })
  const metalMat = new THREE.MeshStandardMaterial({ color: '#cfd3da', metalness: 0.9, roughness: 0.28 })
  const domeMat = new THREE.MeshPhysicalMaterial({ color: '#ffffff', transmission: 1, roughness: 0.05, thickness: 0.25, ior: 1.45, clearcoat: 1, transparent: true })
  const wax = new THREE.MeshPhysicalMaterial({ roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.2, sheen: 0.5, transparent: true })
  const beamMat = new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
  const rippleMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })
  const shadowMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })
  // One pair of capsule materials per cell, so each can glow on its own as the scanner passes.
  const capA: THREE.MeshStandardMaterial[] = []
  const capB: THREE.MeshStandardMaterial[] = []

  // ---------------------------------------------------------------- Geometry
  const rig = new THREE.Group()
  const strip = new THREE.Group()
  rig.add(strip)
  // Nudged right so the near (left) end clears the copy column's rule.
  rig.position.x = 0.2
  scene.add(rig)

  const body = new THREE.Mesh(
    new THREE.ExtrudeGeometry(roundedRect(W, H, 0.22), { depth: 0.06, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 3 }),
    metalMat,
  )
  body.position.z = -0.08
  strip.add(body)
  const printGeo = new THREE.ShapeGeometry(roundedRect(W - 0.06, H - 0.06, 0.2))
  const uv = printGeo.attributes.uv as THREE.BufferAttribute
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / W + 0.5, uv.getY(i) / H + 0.5)
  const print = new THREE.Mesh(printGeo, printMat)
  print.position.z = 0.005
  strip.add(print)

  const dome = new THREE.SphereGeometry(0.3, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2)
  const capsule = new THREE.CapsuleGeometry(0.13, 0.26, 8, 24)
  const cells: { x: number; pill: THREE.Group; delay: number; spin: number; a: THREE.MeshStandardMaterial; b: THREE.MeshStandardMaterial }[] = []
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const x = -W / 2 + (W / COLS) * (c + 0.5)
      const y = -H / 2 + (H / ROWS) * (r + 0.5)
      const d = new THREE.Mesh(dome, domeMat)
      d.rotation.x = Math.PI / 2
      d.scale.set(1.55, 1, 0.9)
      d.position.set(x, y, 0)
      strip.add(d)
      const a = new THREE.MeshStandardMaterial({ roughness: 0.42 })
      const b = new THREE.MeshStandardMaterial({ roughness: 0.38 })
      capA.push(a)
      capB.push(b)
      const pill = new THREE.Group()
      for (const [side, mat] of [
        [-1, a],
        [1, b],
      ] as const) {
        const half = new THREE.Mesh(capsule, mat)
        half.rotation.z = Math.PI / 2
        half.scale.set(1, 0.5, 1)
        half.position.x = side * 0.1
        pill.add(half)
      }
      pill.position.set(x, y, 0.13)
      strip.add(pill)
      // Diagonal stagger: left to right, top row a beat behind; alternate spin so the drop reads organic.
      cells.push({ x, pill, delay: c * 0.11 + (ROWS - 1 - r) * 0.07, spin: (c + r) % 2 ? 0.9 : -0.7, a, b })
    }
  }
  const sealCell = cells[SEALED]!

  const seal = waxSeal(wax)
  strip.add(seal)

  beamMat.map = gradientTexture(
    [
      [0, 'rgba(255,255,255,0)'],
      [0.5, 'rgba(255,255,255,1)'],
      [1, 'rgba(255,255,255,0)'],
    ],
    128,
    8,
    false,
  )
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(0.55, H + 0.5), beamMat)
  beam.position.z = 0.42
  strip.add(beam)

  const ripple = new THREE.Mesh(new THREE.RingGeometry(0.44, 0.5, 72), rippleMat)
  ripple.position.set(sealCell.x, cells[SEALED]!.pill.position.y, 0.31)
  strip.add(ripple)

  // A soft halo under the matched cell, so the lit capsule reads as light rather than paint.
  const haloMat = new THREE.SpriteMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  haloMat.map = gradientTexture([
    [0, 'rgba(255,255,255,0.9)'],
    [0.35, 'rgba(255,255,255,0.25)'],
    [1, 'rgba(255,255,255,0)'],
  ])
  const halo = new THREE.Sprite(haloMat)
  halo.scale.set(1.6, 1.6, 1)
  halo.position.set(sealCell.x, sealCell.pill.position.y, 0.05)
  strip.add(halo)

  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 3.4), shadowMat)
  shadow.position.set(0.3, -0.55, -1.5)
  scene.add(shadow)

  // ---------------------------------------------------------------- Theme
  const applyPalette = () => {
    const p = readPalette()
    drawFoil(foilCanvas, p)
    foilTex.needsUpdate = true
    wax.color.set(p.seal)
    beamMat.color.set(p.seal)
    rippleMat.color.set(p.seal)
    haloMat.color.set(p.seal)
    for (const m of capA) m.color.set('#f4f5f7')
    for (const m of capB) m.color.set(p.ok)
    shadowMat.map?.dispose()
    shadowMat.map = gradientTexture([
      [0, p.dark ? 'rgba(0,0,0,0.6)' : 'rgba(20,30,60,0.22)'],
      [1, 'rgba(0,0,0,0)'],
    ])
    shadowMat.needsUpdate = true
    renderer.toneMappingExposure = p.dark ? 0.95 : 1.12
    if (reduced) requestAnimationFrame(frame)
  }
  const themeWatch = new MutationObserver(applyPalette)
  themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  const scheme = matchMedia('(prefers-color-scheme: dark)')
  scheme.addEventListener('change', applyPalette)

  // ---------------------------------------------------------------- Pointer: critically damped spring
  const target = { x: 0, y: 0 }
  const spring = { x: 0, y: 0, vx: 0, vy: 0 }
  const onMove = (e: PointerEvent) => {
    target.x = (e.clientX / innerWidth) * 2 - 1
    target.y = (e.clientY / innerHeight) * 2 - 1
  }
  if (!reduced) addEventListener('pointermove', onMove, { passive: true })

  // Hover: the capsule under the pointer lifts out of its dome. Click: replay the shot from the scan.
  const raycaster = new THREE.Raycaster()
  const ndc = new THREE.Vector2(2, 2)
  const lift = cells.map(() => 0)
  let hovered = -1
  const onLocalMove = (e: PointerEvent) => {
    const r = el.getBoundingClientRect()
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
  }
  const onLeave = () => ndc.set(2, 2)
  let clock0 = 0 // shifts the timeline origin when replaying
  const onClick = () => {
    const now = (performance.now() - start) / 1000 - clock0
    if (now > T_IDLE) clock0 += now - (T_SCAN - 0.2)
  }
  if (!reduced) {
    el.addEventListener('pointermove', onLocalMove)
    el.addEventListener('pointerleave', onLeave)
    el.addEventListener('click', onClick)
  }
  let scrollTilt = 0
  const onScroll = () => (scrollTilt = Math.min(scrollY / innerHeight, 1))
  if (!reduced) addEventListener('scroll', onScroll, { passive: true })

  let visible = true
  const io = new IntersectionObserver(([entry]) => (visible = !!entry?.isIntersecting))
  io.observe(el)

  // ---------------------------------------------------------------- The shot
  const BASE = { rx: -0.42, ry: 0.36, rz: 0.05 }
  const T_SCAN = 1.8
  const SCAN = 1.0
  const T_SEAL = 2.9
  const T_HIT = 3.22
  const T_IDLE = 3.9
  const RESCAN_EVERY = 8
  // When the first sweep crosses the sealed cell, it stays lit from then on.
  // (inverse of the inOutSine sweep below)
  const T_LIT = T_SCAN + (SCAN * Math.acos(1 - 2 * ((sealCell.x + W / 2 + 0.4) / (W + 0.8)))) / Math.PI

  /** Where the scanner is at time t, or null when it is not sweeping. */
  const scanAt = (t: number): { x: number; strength: number } | null => {
    let start = T_SCAN
    let strength = 1
    if (t > T_IDLE + 4) {
      start = T_IDLE + 4 + Math.floor((t - T_IDLE - 4) / RESCAN_EVERY) * RESCAN_EVERY
      strength = 0.5
    }
    const p = (t - start) / SCAN
    if (p < 0 || p > 1) return null
    return { x: -W / 2 - 0.4 + (W + 0.8) * inOutSine(p), strength: strength * Math.sqrt(Math.sin(Math.PI * p)) }
  }

  function pose(t: number, dt: number) {
    // 1. Strip enters with overshoot; camera dollies in.
    const enter = outBack(seg(t, 0, 1.2), 1.4)
    rig.position.y = (1 - enter) * -2.4
    const dolly = outCubic(seg(t, 0, 1.6))
    camera.position.set(0, 0, camBase + (1 - dolly) * 3.2)

    // Hover pick, then ease each capsule's lift towards its target.
    raycaster.setFromCamera(ndc, camera)
    const hit = raycaster.intersectObjects(cells.map((c) => c.pill), true)[0]
    hovered = hit ? cells.findIndex((c) => c.pill === hit.object.parent) : -1
    el.style.cursor = hovered >= 0 ? 'pointer' : ''

    // 2. Capsules drop in, staggered, each with a short settle.
    for (const [i, c] of cells.entries()) {
      lift[i]! += ((i === hovered ? 1 : 0) - lift[i]!) * Math.min(dt * 10, 1)
      const tt = t - 0.6 - c.delay
      const p = outCubic(seg(tt, 0, 0.32))
      c.pill.visible = tt > 0
      c.pill.position.z = Math.max(0.13 + (1 - p) * 1.6 + ring(tt - 0.32, 0.05, 28, 9), 0.11) + lift[i]! * 0.22
      c.pill.rotation.z = (1 - p) * c.spin + lift[i]! * 0.25 * Math.sin(t * 3)
    }

    // 3. Scanner: a soft cobalt band; capsules glow as it crosses them. The matched cell keeps a glow.
    const s = scanAt(t)
    beam.visible = !!s
    if (s) {
      beam.position.x = s.x
      beamMat.opacity = 0.6 * s.strength
    }
    cells.forEach((c, i) => {
      const near = s ? Math.exp(-(((s.x - c.x) / 0.32) ** 2)) * s.strength : 0
      const held = i === SEALED && t > Math.min(T_LIT, T_SEAL) ? 0.5 : 0
      const glow = Math.max(near * 0.9, held, lift[i]! * 0.35)
      c.a.emissive.copy(wax.color).multiplyScalar(glow)
      c.b.emissive.copy(wax.color).multiplyScalar(glow * 0.6)
    })

    // 4. The seal: appears high, lifts a touch (anticipation), falls fast, squashes and rings out.
    const appear = seg(t, T_SEAL - 0.35, T_SEAL)
    const fall = inCubic(seg(t, T_SEAL, T_HIT))
    const hop = Math.sin(Math.PI * appear) * 0.25
    const hitT = t - T_HIT
    seal.visible = appear > 0
    wax.opacity = outCubic(appear)
    seal.position.set(sealCell.x, sealCell.pill.position.y, 0.31 + (1 - fall) * (2.6 + hop))
    // Stretch along the fall, squash on contact; volume roughly kept (x and y grow as z shrinks).
    const stretch = fall > 0 && fall < 1 ? 0.18 * fall : 0
    const zScale = 1 + stretch - (hitT > 0 ? ring(hitT, 0.3, 22, 7) : 0)
    const xyScale = 1 / Math.sqrt(Math.max(zScale, 0.4))
    seal.scale.set(xyScale, xyScale, zScale)
    seal.rotation.z = (1 - fall) * 0.6 + ring(hitT, 0.04, 16, 6)

    haloMat.opacity = (t > Math.min(T_LIT, T_SEAL) ? 0.55 : 0) * (0.85 + 0.15 * Math.sin(t * 2.2))

    // Ripple from the impact.
    const rp = seg(hitT, 0, 0.75)
    ripple.visible = hitT > 0 && rp < 1
    ripple.scale.setScalar(1 + outCubic(rp) * 1.8)
    rippleMat.opacity = 0.7 * (1 - rp)

    // Camera shake for a few frames after the hit.
    const shake = hitT > 0 ? 0.035 * Math.exp(-10 * hitT) : 0
    camera.position.x += Math.sin(hitT * 71) * shake
    camera.position.y += Math.cos(hitT * 53) * shake

    // 5. Idle: Lissajous float, spring parallax, an orbiting key light for travelling glints.
    const idle = seg(t, 1.0, 2.2)
    const k = 38
    const damp = 2 * Math.sqrt(k)
    spring.vx += (k * (target.x - spring.x) - damp * spring.vx) * dt
    spring.vy += (k * (target.y - spring.y) - damp * spring.vy) * dt
    spring.x += spring.vx * dt
    spring.y += spring.vy * dt
    rig.rotation.x = BASE.rx - (1 - enter) * 0.9 + idle * (Math.sin(t * 0.55) * 0.035 + spring.y * 0.14) - scrollTilt * 0.35
    rig.rotation.y = BASE.ry + (1 - enter) * 0.5 + idle * (Math.sin(t * 0.37 + 1.1) * 0.05 + spring.x * 0.2)
    rig.rotation.z = BASE.rz + (1 - enter) * 0.2
    rig.position.y += idle * Math.sin(t * 0.9) * 0.06
    key.position.set(Math.cos(t * 0.35) * 5, 3.5 + Math.sin(t * 0.5), 5.5)
    shadowMat.opacity = 0.4 + 0.6 * Math.min(enter, 1)
  }

  let last = performance.now()
  const start = last
  let raf = 0
  function frame(now: number) {
    const dt = Math.min((now - last) / 1000, 1 / 20)
    last = now
    if (reduced) {
      pose(T_IDLE + 2.5, 0) // the finished composition, held still
      renderer.render(scene, camera)
      return
    }
    raf = requestAnimationFrame(frame)
    if (!visible) return
    pose((now - start) / 1000 - clock0, dt)
    renderer.render(scene, camera)
  }

  const resize = () => {
    const { width, height } = el.getBoundingClientRect()
    if (!width || !height) return
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camBase = width / height < 1.1 ? 11.2 : 9.1
    camera.updateProjectionMatrix()
    if (reduced) requestAnimationFrame(frame)
  }
  const ro = new ResizeObserver(resize)
  ro.observe(el)

  applyPalette()
  // The foil print uses the mono web font; redraw once it has loaded.
  document.fonts?.ready.then(applyPalette)
  resize()
  raf = requestAnimationFrame(frame)

  cleanup = () => {
    cancelAnimationFrame(raf)
    removeEventListener('pointermove', onMove)
    removeEventListener('scroll', onScroll)
    el.removeEventListener('pointermove', onLocalMove)
    el.removeEventListener('pointerleave', onLeave)
    el.removeEventListener('click', onClick)
    scheme.removeEventListener('change', applyPalette)
    themeWatch.disconnect()
    ro.disconnect()
    io.disconnect()
    scene.traverse((o) => {
      const m = o as THREE.Mesh
      m.geometry?.dispose()
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : []
      for (const mat of mats) {
        ;(mat as THREE.MeshStandardMaterial).map?.dispose()
        mat.dispose()
      }
    })
    pmrem.dispose()
    renderer.dispose()
    renderer.domElement.remove()
  }
})

onBeforeUnmount(() => cleanup())
</script>

<template>
  <div
    ref="host"
    class="hero3d"
    role="img"
    aria-label="A blister strip of ten capsules is scanned cell by cell; the matching cell lights up and a cobalt wax seal is pressed onto it."
  >
    <svg v-if="failed" viewBox="0 0 500 240" class="fallback" aria-hidden="true">
      <rect x="10" y="10" width="480" height="220" rx="22" fill="#d8dce2" />
      <g v-for="c in 5" :key="c">
        <ellipse v-for="r in 2" :key="r" :cx="58 + (c - 1) * 96" :cy="66 + (r - 1) * 108" rx="40" ry="28" fill="#f7f8f8" stroke="#c4c9d1" />
      </g>
      <circle cx="346" cy="174" r="38" fill="var(--seal)" />
    </svg>
  </div>
</template>

<style scoped>
.hero3d {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 320px;
}
.hero3d :deep(canvas) {
  position: absolute;
  inset: 0;
  width: 100% !important;
  height: 100% !important;
  display: block;
}
.fallback {
  width: 100%;
  height: 100%;
}
</style>
