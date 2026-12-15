<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import PackDiagram from './PackDiagram.vue'

type Mark = '' | 'ok' | 'bad'

/** The same inputs as PackDiagram, which stays as the picture when WebGL is not available. */
const props = defineProps<{
  system?: string
  title: string
  strength: string
  code: string
  lot: string
  focus: 'code' | 'lot' | null
  codeMark: Mark
  lotMark: Mark
  scan: number
}>()

const host = ref<HTMLDivElement>()
const lines = ref<SVGSVGElement>()
const failed = ref(false)
let cleanup = () => {}

// Bottle and label in world units. The label wraps L radians of the body. Its print is laid out in label
// units, 240 wide and 200 high, narrower than the flat diagram's so the type stays large on a curved label;
// the fields keep the same order: the product code at the top, the lot beside EXP at the bottom.
const R = 0.98
const L = 3.4
const LABEL_H = 1.3
const LABEL_Y = -0.2
const CW = 2048
const PX = CW / (L * R)
const CH = Math.round(LABEL_H * PX)
const S = CH / 200
const at = (x: number, y: number) => ({ x: CW / 2 + (x - 120) * S, y: y * S })
/** Where a point of the flat print sits on the curved label, in the bottle's own space. */
const onBottle = (x: number, y: number) => {
  const a = ((x - 120) * S) / PX / R
  return new THREE.Vector3(R * Math.sin(a), LABEL_Y - ((y - 100) * S) / PX, R * Math.cos(a))
}
const FIELDS = { code: { x: 10, y: 20, w: 176, h: 30 }, lot: { x: 10, y: 150, w: 222, h: 32 } }
const ANCHORS = { code: onBottle(186, 35), lot: onBottle(232, 166) }

const BARS = [[0, 3], [4, 1], [6, 2], [9, 1], [11, 3], [15, 1], [17, 1], [19, 2], [22, 3], [26, 1], [28, 2], [31, 1], [33, 1], [35, 3], [39, 2]] as const
const short = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s)
// Easing, as in a graph editor, and a damped ring for squash, wobble, nods and shakes.
const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1)
const seg = (t: number, a: number, b: number) => clamp01((t - a) / (b - a))
const inCubic = (x: number) => x * x * x
const outCubic = (x: number) => 1 - Math.pow(1 - x, 3)
const inOutSine = (x: number) => -(Math.cos(Math.PI * x) - 1) / 2
const ring = (t: number, amp: number, freq: number, decay: number) => (t <= 0 ? 0 : amp * Math.exp(-decay * t) * Math.cos(freq * t))
const T_LAND = 0.75

/** A critically damped spring: reaches its target without overshoot, whatever the frame rate. */
class Spring {
  v = 0
  constructor(public x: number) {}
  to(target: number, dt: number, k: number, snap = false) {
    if (snap) return void ((this.x = target), (this.v = 0))
    this.v += (k * (target - this.x) - 2 * Math.sqrt(k) * this.v) * dt
    this.x += this.v * dt
  }
}

function tokens() {
  const css = getComputedStyle(document.documentElement)
  const v = (n: string, f: string) => css.getPropertyValue(n).trim() || f
  return { seal: v('--seal', '#2b3bff'), ok: v('--ok', '#00a876'), bad: v('--bad', '#d92d26'), mono: v('--mono', 'monospace'), display: v('--display', 'sans-serif'), sans: v('--sans', 'sans-serif'), ink: v('--ink', '#0b0d12') }
}

/** The printed label, drawn as the flat diagram draws it. A real label is white paper in either theme. */
function drawLabel(g: CanvasRenderingContext2D, dash: number) {
  const t = tokens()
  const ink = '#0b0d12'
  const soft = '#4a505c'
  g.clearRect(0, 0, CW, CH)
  g.fillStyle = '#fbfbf8'
  g.fillRect(0, 0, CW, CH)
  g.fillStyle = t.seal
  g.fillRect(0, 0, CW, 9 * S)

  const field = (f: { x: number; y: number; w: number; h: number }, hot: boolean, mark: Mark) => {
    const colour = mark === 'ok' ? t.ok : mark === 'bad' ? t.bad : hot ? t.seal : ''
    if (!colour) return
    const a = at(f.x, f.y)
    g.save()
    g.globalAlpha = 0.14
    g.fillStyle = colour
    g.fillRect(a.x, a.y, f.w * S, f.h * S)
    g.restore()
    g.strokeStyle = colour
    g.lineWidth = 2.4 * S
    g.setLineDash(mark ? [] : [6 * S, 4 * S])
    g.lineDashOffset = -dash * S
    g.strokeRect(a.x, a.y, f.w * S, f.h * S)
    g.setLineDash([])
  }
  field(FIELDS.code, props.focus === 'code', props.codeMark)
  field(FIELDS.lot, props.focus === 'lot', props.lotMark)

  const text = (s: string, x: number, y: number, font: string, colour = ink, spacing = 0) => {
    const a = at(x, y)
    g.font = font
    g.fillStyle = colour
    g.letterSpacing = `${spacing * S}px`
    g.fillText(s, a.x, a.y)
  }
  text(`${props.system ?? 'NDC'} ${props.code}`, 19, 41, `600 ${16 * S}px ${t.mono}`, ink, 0.3)
  g.fillStyle = ink
  for (const [x, w] of BARS) {
    const p = at(194 + x, 20)
    g.fillRect(p.x, p.y, w * S, 30 * S)
  }
  text(short(props.title, 19), 12, 80, `700 ${21 * S}px ${t.display}`)
  text(short(props.strength, 30), 12, 102, `500 ${15 * S}px ${t.sans}`)
  text('Rx only · Synthetic illustration', 12, 122, `500 ${13 * S}px ${t.sans}`, soft)
  text(`LOT ${props.lot || '········'}`, 19, 172, `500 ${16 * S}px ${t.mono}`, ink, 1.2)
  text('EXP', 190, 172, `500 ${16 * S}px ${t.mono}`, soft, 1.2)
}

/** A child-resistant cap: a ridged cylinder with a flat top. */
function cap(mat: THREE.Material): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(0.76, 0.78, 0.56, 180, 1)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const z = pos.getZ(i)
    const r = Math.hypot(x, z)
    if (r < 0.75) continue
    const k = 1 + 0.014 * Math.sign(Math.sin(Math.atan2(z, x) * 60))
    pos.setX(i, x * k)
    pos.setZ(i, z * k)
  }
  geo.computeVertexNormals()
  return new THREE.Mesh(geo, mat)
}

onMounted(() => {
  const el = host.value!
  let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  } catch {
    failed.value = true
    return
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  el.prepend(renderer.domElement)

  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  const key = new THREE.DirectionalLight('#ffffff', 1.4)
  key.position.set(-4, 4, 6)
  scene.add(key)
  const rim = new THREE.DirectionalLight('#ffd7a8', 0.8)
  rim.position.set(5, 1, -4)
  scene.add(rim)
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 60)

  // rig: idle float, pointer tilt and reactions. squash: scales about the base. bottle: the object itself.
  const rig = new THREE.Group()
  rig.position.x = -0.7
  scene.add(rig)
  const squash = new THREE.Group()
  squash.position.y = -1.4
  rig.add(squash)
  const bottle = new THREE.Group()
  bottle.position.y = 1.4
  squash.add(bottle)

  // Amber pharmacy bottle: a lathe of the body's outline, with a rounded base, shoulder and neck.
  const outline: THREE.Vector2[] = [new THREE.Vector2(0, -1.4)]
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * (Math.PI / 2)
    outline.push(new THREE.Vector2(R - 0.12 + 0.12 * Math.sin(a), -1.28 - 0.12 * Math.cos(a)))
  }
  outline.push(new THREE.Vector2(R, 0.98))
  for (let i = 1; i <= 10; i++) {
    const a = (i / 10) * (Math.PI / 2)
    outline.push(new THREE.Vector2(0.7 + (R - 0.7) * Math.cos(a), 0.98 + 0.3 * Math.sin(a)))
  }
  outline.push(new THREE.Vector2(0.7, 1.44))
  const amber = new THREE.MeshPhysicalMaterial({ color: '#c0611a', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.06, transmission: 0.55, thickness: 0.9, attenuationColor: '#8a3a08', attenuationDistance: 1.1, ior: 1.5, side: THREE.DoubleSide })
  bottle.add(new THREE.Mesh(new THREE.LatheGeometry(outline, 96), amber))

  // Capsules inside, seen through the amber; they rattle when the bottle lands.
  const capsules: { mesh: THREE.Mesh; y: number; delay: number }[] = []
  const shellA = new THREE.MeshStandardMaterial({ color: '#f2f2ee', roughness: 0.35 })
  const capsuleGeo = new THREE.CapsuleGeometry(0.13, 0.3, 6, 16)
  for (let i = 0; i < 11; i++) {
    const a = i * 2.39996
    const r = 0.2 + 0.38 * ((i * 0.618) % 1)
    const mesh = new THREE.Mesh(capsuleGeo, shellA)
    const y = -1.15 + 0.2 * Math.floor(i / 4) + 0.05 * (i % 2)
    mesh.position.set(Math.cos(a) * r, y, Math.sin(a) * r * 0.8)
    mesh.rotation.set(Math.PI / 2 - 0.3 * (i % 3), a, 0.4 * ((i % 4) - 1.5))
    bottle.add(mesh)
    capsules.push({ mesh, y, delay: 0.015 * i })
  }

  const capMat = new THREE.MeshStandardMaterial({ roughness: 0.45 })
  const capMesh = cap(capMat)
  bottle.add(capMesh)

  const canvas = document.createElement('canvas')
  canvas.width = CW
  canvas.height = CH
  const g = canvas.getContext('2d')!
  const labelTex = new THREE.CanvasTexture(canvas)
  labelTex.colorSpace = THREE.SRGBColorSpace
  labelTex.anisotropy = renderer.capabilities.getMaxAnisotropy()
  // The label wraps on from the front: fragments beyond the reveal width are not drawn yet.
  const reveal = { value: reduced ? 1 : 0 }
  // Not tone-mapped, so the print stays as black as the ink drawn on the canvas.
  const labelMat = new THREE.MeshStandardMaterial({ map: labelTex, roughness: 0.62, toneMapped: false })
  labelMat.onBeforeCompile = (sh) => {
    sh.uniforms.uReveal = reveal
    sh.fragmentShader = 'uniform float uReveal;\n' + sh.fragmentShader.replace('#include <map_fragment>', 'if (abs(vMapUv.x - 0.5) > uReveal * 0.5) discard;\n#include <map_fragment>')
  }
  const label = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.004, R + 0.004, LABEL_H, 128, 1, true, -L / 2, L), labelMat)
  label.position.y = LABEL_Y
  bottle.add(label)

  // The scan: a bright band with a soft glow that runs down the printed part of the label.
  const front = (120 * S) / PX / R
  // Normal blending, not additive: light added to white paper would not show.
  const scanMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, toneMapped: false })
  const scanLine = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.01, R + 0.01, 0.022, 64, 1, true, -front, 2 * front), scanMat)
  const trail = document.createElement('canvas')
  trail.width = 4
  trail.height = 64
  const tg = trail.getContext('2d')!
  const fade = tg.createLinearGradient(0, 0, 0, 64)
  fade.addColorStop(0, 'rgba(255,255,255,0)')
  fade.addColorStop(1, 'rgba(255,255,255,1)')
  tg.fillStyle = fade
  tg.fillRect(0, 0, 4, 64)
  // The trail sits above the band and fades upwards, like the afterglow of a scanner's beam.
  const glowMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(trail), transparent: true, opacity: 0, depthWrite: false, toneMapped: false })
  const scanGlow = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.012, R + 0.012, 0.26, 64, 1, true, -front, 2 * front), glowMat)
  bottle.add(scanLine, scanGlow)

  const radial = (inner: string) => {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const cg = c.getContext('2d')!
    const grd = cg.createRadialGradient(64, 64, 0, 64, 64, 64)
    grd.addColorStop(0, inner)
    grd.addColorStop(1, 'rgba(0,0,0,0)')
    cg.fillStyle = grd
    cg.fillRect(0, 0, 128, 128)
    return new THREE.CanvasTexture(c)
  }
  // A soft contact shadow, tight when the bottle touches down and wide when it is high.
  const shadowMat = new THREE.MeshBasicMaterial({ map: radial('rgba(0,0,0,0.42)'), transparent: true, depthWrite: false })
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.1), shadowMat)
  shadow.rotation.x = -Math.PI / 2
  shadow.position.set(-0.7, -1.42, 0)
  scene.add(shadow)
  // A halo behind the bottle that flashes green or red with the answer.
  const haloMat = new THREE.MeshBasicMaterial({ map: radial('rgba(255,255,255,1)'), transparent: true, opacity: 0, depthWrite: false })
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 5.2), haloMat)
  halo.position.set(-0.7, 0.1, -1.6)
  scene.add(halo)

  let dash = 0
  const redraw = () => {
    drawLabel(g, dash)
    labelTex.needsUpdate = true
    const seal = tokens().seal
    scanMat.color.set(seal)
    glowMat.color.set(seal)
    // A white cap vanishes on the light page, so it takes the ink's opposite: charcoal on light, white on dark.
    const hsl = { h: 0, s: 0, l: 0 }
    capMat.color.set(new THREE.Color(tokens().ink).getHSL(hsl).l > 0.5 ? '#f4f4f1' : '#2b303a')
  }
  redraw()
  document.fonts?.ready.then(redraw)
  const stopProps = watch(() => [props.code, props.lot, props.title, props.strength, props.system, props.focus, props.codeMark, props.lotMark], redraw)

  // Keyed moments, in performance.now() milliseconds; -1 means not yet. The timeline starts when the bottle is first seen.
  let start = -1
  let scanAt = -1
  let answerAt = -1
  let answer: Mark = ''
  const stopScan = watch(() => props.scan, () => (scanAt = reduced ? -1 : performance.now()))
  const stopMarks = watch(
    () => [props.codeMark, props.lotMark] as const,
    ([c, l], [pc, pl]) => {
      const turned = (m: Mark) => (c === m && pc !== m) || (l === m && pl !== m)
      const next: Mark = turned('bad') ? 'bad' : turned('ok') ? 'ok' : ''
      if (!next) return
      answer = next
      answerAt = performance.now()
      haloMat.color.set(next === 'ok' ? tokens().ok : tokens().bad)
    },
  )
  const themeWatch = new MutationObserver(redraw)
  themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  // With no saved choice the page follows the system theme, which changes no attribute.
  const systemTheme = matchMedia('(prefers-color-scheme: dark)')
  systemTheme.addEventListener('change', redraw)

  const pointer = { x: 0, y: 0 }
  const onMove = (e: PointerEvent) => {
    const r = el.getBoundingClientRect()
    pointer.x = ((e.clientX - r.left) / r.width - 0.5) * 2
    pointer.y = ((e.clientY - r.top) / r.height - 0.5) * 2
  }
  const onLeave = () => ((pointer.x = 0), (pointer.y = 0))
  el.addEventListener('pointermove', onMove)
  el.addEventListener('pointerleave', onLeave)
  let visible = false
  const io = new IntersectionObserver(([entry]) => (visible = !!entry?.isIntersecting))
  io.observe(el)

  // The callouts are drawn in the page, from each field's edge on the turning bottle to a fixed column.
  const v = new THREE.Vector3()
  const placeCallouts = (w: number, h: number) => {
    const svg = lines.value
    if (!svg) return
    for (const name of ['code', 'lot'] as const) {
      v.copy(ANCHORS[name]).applyMatrix4(bottle.matrixWorld).project(camera)
      const x = ((v.x + 1) / 2) * w
      const y = ((1 - v.y) / 2) * h
      const col = Math.max(w * 0.7, x + 24)
      svg.querySelector(`.${name} path`)?.setAttribute('d', `M${x.toFixed(1)} ${y.toFixed(1)}H${col.toFixed(1)}`)
      const label = svg.querySelectorAll(`.${name} text`)
      label[0]?.setAttribute('x', String(col + 6))
      label[0]?.setAttribute('y', String(y - 3))
      label[1]?.setAttribute('x', String(col + 6))
      label[1]?.setAttribute('y', String(y + 13))
    }
    svg.style.opacity = String(reveal.value)
  }

  // Critically damped springs for everything that follows the reader: no lerp, so motion eases in and out.
  const springs = { yaw: new Spring(0), pitch: new Spring(0), camZ: new Spring(8.4), camY: new Spring(0.2) }
  let size = { w: 0, h: 0 }
  let last = 0
  let lastDash = 0
  let raf = 0
  function pose(now: number) {
    const t = reduced ? 10 : (now - start) / 1000
    const dt = Math.min((now - last) / 1000, 1 / 20)
    last = now

    // 1. The drop, 0 to 0.75 s: falls from above, spinning in, stretched along the fall.
    const fall = inCubic(seg(t, 0, T_LAND))
    const height = (1 - fall) * 3.4
    const landT = t - T_LAND
    const stretch = fall < 1 ? 0.1 * fall : 0
    // 2. The landing: squash and ring out, volume kept.
    const sy = 1 + stretch - (landT > 0 ? ring(landT, 0.14, 19, 6.5) : 0)
    squash.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy))
    squash.position.y = -1.4 + height
    const spin = (1 - outCubic(seg(t, 0, 1.3))) * -2.8
    shadow.scale.setScalar(0.45 + 0.55 * (1 - height / 3.4))
    shadowMat.opacity = 0.25 + 0.75 * (1 - height / 3.4)
    for (const c of capsules) c.mesh.position.y = c.y + Math.abs(ring(landT - c.delay, 0.09, 24, 6))

    // 3. The cap screws on, 0.55 to 1.25 s, with a small settle.
    const screw = outCubic(seg(t, 0.55, 1.25))
    capMesh.visible = t > 0.5
    capMesh.position.y = 1.72 + (1 - screw) * 1.1 - ring(t - 1.25, 0.03, 30, 9)
    capMesh.rotation.y = (1 - screw) * 5

    // 4. The label wraps on from the front, 1.0 to 1.75 s, then the first scan runs.
    reveal.value = reduced ? 1 : inOutSine(seg(t, 1.0, 1.75))

    // 5. Idle and attention. Turned slightly to the reader at rest; facing them and pushed in when a field is wanted.
    const idle = seg(t, 1.2, 2.4)
    const wanted = props.focus
    const yaw = wanted ? 0 : 0.3 + idle * Math.sin(t * 0.42) * 0.2
    const pitch = wanted === 'code' ? -0.1 : wanted === 'lot' ? 0.12 : 0
    springs.yaw.to(yaw + pointer.x * 0.28, dt, 30, reduced)
    springs.pitch.to(pitch + pointer.y * 0.08, dt, 30, reduced)
    springs.camZ.to(wanted ? 7.2 : 8.4, dt, 18, reduced)
    springs.camY.to(wanted === 'code' ? 0.3 : wanted === 'lot' ? -0.35 : 0.2, dt, 18, reduced)

    // 6. The answer: a nod for a pass, a sharp shake for a recalled pack, and a halo in its colour.
    const at = answerAt < 0 ? -1 : (now - answerAt) / 1000
    const nod = answer === 'ok' && at >= 0 ? ring(at, 0.13, 10, 4.5) : 0
    const shake = answer === 'bad' && at >= 0 ? ring(at, 0.17, 28, 5.5) : 0
    haloMat.opacity = at >= 0 && !reduced ? 0.42 * Math.exp(-1.4 * at) * (0.85 + 0.15 * Math.sin(at * 12)) : 0

    rig.rotation.y = spin + springs.yaw.x + shake
    rig.rotation.x = springs.pitch.x + nod
    rig.position.y = reduced ? 0 : idle * Math.sin(t * 0.8) * 0.04
    camera.position.set(0, 0.3 + springs.camY.x * 0.5, springs.camZ.x)
    camera.lookAt(0, springs.camY.x, 0)
    key.position.set(-4 + Math.cos(t * 0.35) * 2.2, 4 + Math.sin(t * 0.5) * 0.8, 6)

    // 7. The scan band, with a trailing glow.
    const s = scanAt < 0 || now < scanAt ? 1 : clamp01((now - scanAt) / 950)
    const half = LABEL_H / 2
    const sweep = inOutSine(s)
    scanLine.position.y = LABEL_Y + half - 0.06 - sweep * (2 * half - 0.12)
    scanGlow.position.y = scanLine.position.y + 0.14
    scanMat.opacity = s < 1 ? 0.95 * Math.sin(Math.PI * Math.min(1, s * 1.15)) : 0
    glowMat.opacity = scanMat.opacity * 0.3

    // The wanted field's outline marches, as the flat diagram's does.
    const marching = (wanted === 'code' && !props.codeMark) || (wanted === 'lot' && !props.lotMark)
    if (marching && !reduced && now - lastDash > 50) {
      dash = (dash + 1.25) % 20
      lastDash = now
      redraw()
    }
    rig.updateMatrixWorld()
  }
  function frame(now: number) {
    raf = requestAnimationFrame(frame)
    if (!visible || !size.w) return
    if (start < 0) {
      start = last = now
      if (!reduced) scanAt = now + 1750
    }
    pose(now)
    renderer.render(scene, camera)
    placeCallouts(size.w, size.h)
  }

  const resize = () => {
    const { width, height } = el.getBoundingClientRect()
    if (!width || !height) return
    size = { w: width, h: height }
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    lines.value?.setAttribute('viewBox', `0 0 ${width} ${height}`)
  }
  const ro = new ResizeObserver(resize)
  ro.observe(el)
  resize()
  raf = requestAnimationFrame(frame)

  cleanup = () => {
    cancelAnimationFrame(raf)
    stopProps()
    stopScan()
    stopMarks()
    themeWatch.disconnect()
    systemTheme.removeEventListener('change', redraw)
    ro.disconnect()
    io.disconnect()
    el.removeEventListener('pointermove', onMove)
    el.removeEventListener('pointerleave', onLeave)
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
  <PackDiagram v-if="failed" v-bind="props" />
  <div
    v-else
    ref="host"
    class="bottle3d"
    role="img"
    :aria-label="`A medicine bottle with its label. The product code ${code} is printed at the top of the label; the lot number ${lot} is printed beside the expiry date at the bottom.`"
  >
    <svg ref="lines" class="callouts" aria-hidden="true">
      <g class="callout code" :class="{ hot: focus === 'code' }">
        <path d="" />
        <text>PRODUCT CODE</text>
        <text class="sub">top of label</text>
      </g>
      <g class="callout lot" :class="{ hot: focus === 'lot' }">
        <path d="" />
        <text>LOT NUMBER</text>
        <text class="sub">next to EXP</text>
      </g>
    </svg>
  </div>
</template>

<style scoped>
.bottle3d {
  position: relative;
  width: 100%;
  aspect-ratio: 560 / 430;
  touch-action: pan-y;
}
.bottle3d :deep(canvas),
.callouts {
  position: absolute;
  inset: 0;
  width: 100% !important;
  height: 100% !important;
  display: block;
}
.callouts {
  pointer-events: none;
  overflow: visible;
}
.callout path {
  fill: none;
  stroke: var(--ink);
  stroke-width: 1;
  transition: stroke 0.25s var(--ease);
}
.callout text {
  fill: var(--ink);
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
</style>
