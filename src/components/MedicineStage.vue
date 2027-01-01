<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { bottleOutline, cap, disposeScene, R } from '../lib/bottle'
import { gsap, reducedMotion } from '../lib/motion'

/**
 * The home page's scene. A medicine bottle floats and tilts to the pointer; its medicine drifts around it and
 * moves out of the pointer's way. A new label: the bottle spins twice, the pieces rush to the centre and come
 * back as the other medicine. Decorative: the same facts are in the text beside it.
 */
export interface StageLabel {
  piece: 'capsule' | 'tablet' | 'drop'
  name: string
  strength: string
  code: string
  lot: string
}
const props = defineProps<{ label: StageLabel }>()
const host = ref<HTMLDivElement>()
let cleanup = () => {}

const LABEL_ARC = 3.7
const CW = 2048
const CH = 760

/** Where each piece rests: x and y as a share of the view's half width and height, z in world units, size. The outer ones stay above or below the text columns. */
const SPOTS = [
  [-0.3, 0.6, 1.1, 1.2], [0.31, 0.62, 0.6, 0.9], [0.3, -0.2, 1.4, 1.2], [-0.27, -0.28, 0.4, 0.95],
  [0.22, -0.72, 0.9, 0.95], [-0.16, 0.86, 0.2, 0.8], [0.2, 0.9, -1.6, 0.8], [-0.62, 0.87, -1.4, 0.85],
  [0.6, 0.94, -2, 0.85], [-0.22, -0.86, -1.2, 0.8], [0.5, -0.82, -1.8, 0.75], [-0.88, 0.9, -2.4, 0.7],
  [-0.72, -0.86, -2.2, 0.75], [0.88, -0.94, -2.6, 0.7],
] as const

function drawLabel(g: CanvasRenderingContext2D, l: StageLabel) {
  const css = getComputedStyle(document.documentElement)
  const font = (n: string) => css.getPropertyValue(n).trim() || 'sans-serif'
  g.fillStyle = '#fbfbf8'
  g.fillRect(0, 0, CW, CH)
  g.fillStyle = '#2b3bff'
  g.fillRect(0, 0, CW, 40)
  const text = (s: string, y: number, f: string, colour = '#0b0d12') => {
    g.font = f
    g.fillStyle = colour
    g.fillText(s, 470, y, 1110)
  }
  text(l.name, 210, `700 150px ${font('--display')}`)
  text(l.strength, 310, `500 78px ${font('--sans')}`)
  text(l.code, 440, `600 78px ${font('--mono')}`)
  text(l.lot, 560, `600 88px ${font('--mono')}`, '#b8430b')
  text('Synthetic illustration', 672, `500 56px ${font('--sans')}`, '#4a505c')
}

/** One piece of medicine, with the colour of its second half painted onto the vertices. */
function pieceGeometry(kind: StageLabel['piece']): THREE.BufferGeometry {
  if (kind === 'drop') return new THREE.SphereGeometry(0.23, 32, 24)
  if (kind === 'tablet') {
    const p = [[0, -0.085], [0.24, -0.085], [0.28, -0.05], [0.28, 0.05], [0.24, 0.085], [0, 0.085]] as const
    return new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), 40)
  }
  const geo = new THREE.CapsuleGeometry(0.15, 0.36, 10, 24, 2)
  const pos = geo.attributes.position!
  const white = new THREE.Color('#fdfbf6')
  const orange = new THREE.Color('#ff8a3d')
  const colours = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) (pos.getY(i) > 0.001 ? orange : white).toArray(colours, i * 3)
  geo.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  return geo
}

onMounted(() => {
  const el = host.value!
  let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  } catch {
    return // no WebGL: the coloured stage and its text stand on their own
  }
  const still = reducedMotion()
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  el.append(renderer.domElement)

  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  const key = new THREE.DirectionalLight('#ffffff', 1.8)
  key.position.set(-4, 5, 7)
  const rim = new THREE.DirectionalLight('#ffd7a8', 1.6)
  rim.position.set(5, 1, -4)
  scene.add(key, rim)
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60)
  camera.position.z = 12

  const rig = new THREE.Group()
  rig.rotation.z = -0.3
  scene.add(rig)
  const bottle = new THREE.Group()
  rig.add(bottle)
  const glass = new THREE.MeshPhysicalMaterial({ roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, opacity: 0.86, side: THREE.DoubleSide })
  bottle.add(new THREE.Mesh(new THREE.LatheGeometry(bottleOutline(), 96), glass))
  const capMesh = cap(new THREE.MeshStandardMaterial({ color: '#f4f4f1', roughness: 0.4 }))
  capMesh.position.y = 1.72
  bottle.add(capMesh)

  const canvas = document.createElement('canvas')
  canvas.width = CW
  canvas.height = CH
  const print = new THREE.CanvasTexture(canvas)
  print.colorSpace = THREE.SRGBColorSpace
  print.anisotropy = renderer.capabilities.getMaxAnisotropy()
  const paper = new THREE.Mesh(
    new THREE.CylinderGeometry(R + 0.006, R + 0.006, 1.36, 128, 1, true, -LABEL_ARC / 2, LABEL_ARC),
    new THREE.MeshStandardMaterial({ map: print, roughness: 0.6 }),
  )
  paper.position.y = -0.18
  bottle.add(paper)

  const kinds = { capsule: pieceGeometry('capsule'), tablet: pieceGeometry('tablet'), drop: pieceGeometry('drop') }
  const looks = {
    capsule: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.22, clearcoat: 1 }),
    tablet: new THREE.MeshPhysicalMaterial({ color: '#ffe9d2', roughness: 0.55, clearcoat: 0.3 }),
    drop: new THREE.MeshPhysicalMaterial({ color: '#ffd9c2', roughness: 0.04, clearcoat: 1, transparent: true, opacity: 0.62 }),
  }
  const pieces = SPOTS.map(([x, y, z, size], i) => {
    const mesh = new THREE.Mesh(kinds.capsule, looks.capsule)
    mesh.rotation.set(i * 1.3, i * 0.7, i * 2.1)
    scene.add(mesh)
    return { mesh, x, y, z, size, home: new THREE.Vector3(), push: new THREE.Vector3(), gather: 0 }
  })

  const wear = () => {
    drawLabel(canvas.getContext('2d')!, props.label)
    print.needsUpdate = true
    // An injection comes in a clear vial, tablets and capsules in an amber bottle.
    glass.color.set(props.label.piece === 'drop' ? '#dfe9ee' : '#c9641c')
    glass.opacity = props.label.piece === 'drop' ? 0.45 : 0.86
    for (const p of pieces) {
      p.mesh.geometry = kinds[props.label.piece]
      p.mesh.material = looks[props.label.piece]
    }
  }
  wear()

  const state = { spin: 0 }
  let change: gsap.core.Timeline | undefined
  const stopWatch = watch(
    () => props.label,
    () => {
      if (still) {
        wear()
        return draw(0)
      }
      change?.kill()
      state.spin %= Math.PI * 2
      change = gsap
        .timeline()
        .to(state, { spin: Math.PI * 2, duration: 0.6, ease: 'power2.in' }, 0)
        .to(pieces, { gather: 1, duration: 0.5, ease: 'power2.in' }, 0)
        .add(wear, 0.6)
        .to(state, { spin: Math.PI * 4, duration: 1.5, ease: 'back.out(0.7)' }, 0.6)
        .to(pieces, { gather: 0, duration: 0.9, ease: 'back.out(1.5)' }, 0.8)
    },
  )

  const pointer = { x: 0, y: 0, in: false }
  const eased = { x: 0, y: 0 }
  const onMove = (e: PointerEvent) => {
    const r = el.getBoundingClientRect()
    pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1
    pointer.y = 1 - ((e.clientY - r.top) / r.height) * 2
    pointer.in = e.pointerType === 'mouse' && Math.abs(pointer.x) <= 1 && Math.abs(pointer.y) <= 1
  }
  if (!still) window.addEventListener('pointermove', onMove, { passive: true })

  const half = { w: 1, h: 1 }
  const at = new THREE.Vector3()
  function draw(t: number) {
    eased.x += ((pointer.in ? pointer.x : 0) - eased.x) * 0.05
    eased.y += ((pointer.in ? pointer.y : 0) - eased.y) * 0.05
    bottle.rotation.y = eased.x * 0.55 + state.spin
    rig.rotation.x = -eased.y * 0.2
    rig.position.y = Math.sin(t * 1.05) * 0.1
    pieces.forEach((p, i) => {
      // Nearer pieces move further with the pointer than far ones, which gives the depth.
      const depth = (12 - p.z) / 12
      const drift = p.z * 0.14
      const phase = (t + i * 0.7) * ((Math.PI * 2) / (5 + (i % 5)))
      p.home.set(p.x * half.w * depth + eased.x * drift, p.y * half.h * depth + eased.y * drift + Math.sin(phase) * 0.12, p.z)
      at.set(pointer.x * half.w * depth, pointer.y * half.h * depth, p.z)
      const gap = p.home.distanceTo(at)
      const force = pointer.in && gap < 2 ? (2 - gap) / 2 : 0
      at.subVectors(p.home, at).normalize().multiplyScalar(force * 0.9)
      p.push.lerp(at, 0.1)
      p.mesh.position.copy(p.home).add(p.push).multiplyScalar(1 - p.gather)
      p.mesh.scale.setScalar(p.size * (1 - 0.9 * p.gather))
      if (!still) {
        p.mesh.rotation.x += 0.003 * (1 + force * 5)
        p.mesh.rotation.z += 0.002 * (1 + force * 5)
      }
    })
    renderer.render(scene, camera)
  }

  let visible = false
  let raf = 0
  const frame = (now: number) => {
    raf = visible ? requestAnimationFrame(frame) : 0
    draw(now / 1000)
  }
  const io = new IntersectionObserver(([entry]) => {
    visible = !!entry?.isIntersecting
    if (visible && !raf && !still) raf = requestAnimationFrame(frame)
  })
  io.observe(el)
  const ro = new ResizeObserver(() => {
    const { width, height } = el.getBoundingClientRect()
    if (!width || !height) return
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    half.h = 12 * Math.tan(THREE.MathUtils.degToRad(15))
    half.w = half.h * camera.aspect
    // Beside text, the bottle stays within its own column.
    rig.scale.setScalar(Math.min(1.34, half.w * (width > 900 ? 0.2 : 0.62)))
    draw(still ? 0 : performance.now() / 1000)
  })
  ro.observe(el)
  // The label is drawn in the page's own fonts, once they have arrived.
  document.fonts?.ready.then(() => (wear(), draw(0)))

  cleanup = () => {
    cancelAnimationFrame(raf)
    change?.kill()
    stopWatch()
    io.disconnect()
    ro.disconnect()
    window.removeEventListener('pointermove', onMove)
    disposeScene(scene)
    Object.values(kinds).forEach((g) => g.dispose())
    Object.values(looks).forEach((m) => m.dispose())
    pmrem.dispose()
    renderer.dispose()
    renderer.domElement.remove()
  }
})
onBeforeUnmount(() => cleanup())
</script>

<template>
  <div ref="host" class="medicine-stage" aria-hidden="true" />
</template>

<style scoped>
.medicine-stage {
  width: 100%;
  height: 100%;
  animation: arrive 0.6s var(--ease);
}
@keyframes arrive {
  from {
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .medicine-stage {
    animation: none;
  }
}
.medicine-stage :deep(canvas) {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
