<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import * as THREE from 'three'
import { disposeScene } from '../lib/bottle'
import { reducedMotion } from '../lib/motion'

/** A sea of glowing points behind a page's title. It swells as you scroll and parts around the pointer. */
const props = defineProps<{ low: string; high: string }>()
const host = ref<HTMLDivElement>()
let cleanup = () => {}

const NOISE = `
vec4 permute(vec4 x){return mod(((x*34.0)+1.0)*x, 289.0);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159 - 0.85373472095314 * r;}
float snoise(vec3 v){
  const vec2 C = vec2(1.0/6.0, 1.0/3.0); const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy)); vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz); vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy); vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + 1.0 * C.xxx; vec3 x2 = x0 - i2 + 2.0 * C.xxx; vec3 x3 = x0 - 1.0 + 3.0 * C.xxx;
  i = mod(i, 289.0);
  vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 1.0/7.0; vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z *ns.z);
  vec4 x_ = floor(j * ns.z); vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ *ns.x + ns.yyyy; vec4 y = y_ *ns.x + ns.yyyy; vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy); vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0)*2.0 + 1.0; vec4 s1 = floor(b1)*2.0 + 1.0; vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy; vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;
  vec3 p0 = vec3(a0.xy,h.x); vec3 p1 = vec3(a0.zw,h.y); vec3 p2 = vec3(a1.xy,h.z); vec3 p3 = vec3(a1.zw,h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2, p2), dot(p3,p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.5 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0); m = m * m;
  return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
}`

onMounted(() => {
  const el = host.value!
  let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({ alpha: true })
  } catch {
    return // the stage keeps its colour
  }
  const still = reducedMotion()
  const phone = innerWidth < 760
  const dpr = Math.min(devicePixelRatio, phone ? 1.5 : 1.6)
  renderer.setPixelRatio(dpr)
  el.append(renderer.domElement)

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 400)
  const uniforms = {
    uTime: { value: 0 },
    uStream: { value: 0 },
    uSize: { value: 5.5 * dpr },
    uSwell: { value: 3 },
    uLow: { value: new THREE.Color(props.low) },
    uHigh: { value: new THREE.Color(props.high) },
    uCursor: { value: new THREE.Vector3() },
    uActivity: { value: 0 },
    uAppear: { value: still ? 1 : 0 },
  }
  // The sphere is only a supply of points: the vertex shader lays them out as a rolling sheet.
  const points = new THREE.Points(
    new THREE.SphereGeometry(4.2, phone ? 90 : 160, phone ? 220 : 380),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms,
      vertexShader: `
        uniform float uTime, uStream, uSize, uSwell, uActivity; uniform vec3 uLow, uHigh, uCursor; varying vec3 vColor;
        ${NOISE}
        void main() {
          vec3 wp = vec3(position.x * 13.0 + position.y * 6.0, 0.0, position.z * 25.0);
          float zc = wp.z + uStream;
          wp.y = (snoise(vec3(wp.x * 0.08, zc * 0.08, uTime * 0.15)) * 2.0 + snoise(vec3(wp.x * 0.16, zc * 0.16, uTime * 0.3)) * 0.8) * uSwell;
          vec3 p = wp * 0.275;
          vec3 away = p - uCursor;
          p += normalize(away + 0.0001) * smoothstep(7.0, 0.0, length(away)) * 0.9 * uActivity;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          vColor = mix(uLow, uHigh, smoothstep(-3.0, 3.0, position.y + position.x * 0.5));
          gl_PointSize = max(uSize * (10.0 / -mv.z), 1.5);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform float uAppear; varying vec3 vColor;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          gl_FragColor = vec4(vColor, smoothstep(0.5, 0.1, d) * 0.3 * uAppear);
        }`,
    }),
  )
  points.frustumCulled = false
  scene.add(points)

  const pointer = { x: 0, y: 0, moved: -9 }
  const eased = { x: 0, y: 0, scroll: 0 }
  const onMove = (e: PointerEvent) => {
    const r = el.getBoundingClientRect()
    pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1
    pointer.y = 1 - ((e.clientY - r.top) / r.height) * 2
    pointer.moved = Math.abs(pointer.y) <= 1 ? performance.now() / 1000 : -9
  }
  if (!still) window.addEventListener('pointermove', onMove, { passive: true })

  const ray = new THREE.Vector3()
  let last = 0
  function draw(t: number) {
    const dt = Math.min(0.05, t - last)
    last = t
    const r = el.getBoundingClientRect()
    eased.scroll += (Math.min(Math.max(-r.top / r.height, 0), 1) - eased.scroll) * 0.08
    eased.x += (pointer.x - eased.x) * 0.06
    eased.y += (pointer.y - eased.y) * 0.06
    uniforms.uTime.value = t
    uniforms.uStream.value += dt * 5
    uniforms.uSwell.value = 3 * (1 + eased.scroll)
    if (!still) uniforms.uAppear.value = Math.min(1, uniforms.uAppear.value + dt / 1.4)
    camera.position.set(eased.x * 1.2, 5.6 - eased.scroll * 3.4 + eased.y * 0.36, 14 - eased.scroll * 6)
    camera.lookAt(eased.x * 0.6, 1.6, -2)
    camera.updateMatrixWorld()
    ray.set(eased.x, eased.y, 0.5).unproject(camera).sub(camera.position).normalize()
    const reach = -camera.position.z / ray.z
    if (reach > 0 && reach < 60) uniforms.uCursor.value.lerp(ray.multiplyScalar(reach).add(camera.position), 0.12)
    uniforms.uActivity.value += ((t - pointer.moved < 3 ? 1 : 0) - uniforms.uActivity.value) * 0.06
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
    draw(still ? 8 : performance.now() / 1000)
  })
  ro.observe(el)

  cleanup = () => {
    cancelAnimationFrame(raf)
    io.disconnect()
    ro.disconnect()
    window.removeEventListener('pointermove', onMove)
    disposeScene(scene)
    renderer.dispose()
    renderer.domElement.remove()
  }
})
onBeforeUnmount(() => cleanup())
</script>

<template>
  <div ref="host" class="wave" aria-hidden="true" />
</template>

<style scoped>
.wave {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  /* Faint on the left and on phones, where small text sits over it. */
  mask-image: linear-gradient(transparent 38%, #000 82%), linear-gradient(90deg, rgb(0 0 0 / 0.18) 45%, #000 75%);
  mask-composite: intersect;
}
@media (max-width: 900px) {
  .wave {
    opacity: 0.3;
    mask-image: linear-gradient(transparent 38%, #000 82%);
  }
}
.wave :deep(canvas) {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
