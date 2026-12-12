<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref } from 'vue'
import { parseScan, type Scan } from '../lib/gs1'

const emit = defineEmits<{ scanned: [scan: Scan] }>()

const mode = ref<'idle' | 'camera' | 'reading'>('idle')
const problem = ref('')
const video = ref<HTMLVideoElement>()
const hasCamera = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
let stream: MediaStream | undefined
let timer: number | undefined

type Detector = { detect(source: ImageBitmapSource): Promise<{ rawValue: string }[]> }
let detector: Promise<Detector> | undefined

/** ZXing in WebAssembly, served from this site (never a CDN), loaded on the first scan only. */
function getDetector(): Promise<Detector> {
  detector ??= (async () => {
    const [{ BarcodeDetector, setZXingModuleOverrides }, { default: wasm }] = await Promise.all([
      import('barcode-detector/ponyfill'),
      import('zxing-wasm/reader/zxing_reader.wasm?url'),
    ])
    setZXingModuleOverrides({ locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasm : prefix + path) })
    return new BarcodeDetector({ formats: ['data_matrix', 'upc_a', 'ean_13'] })
  })()
  return detector
}

/** The first code on the image that is a GS1 medicine code. */
async function read(source: ImageBitmapSource): Promise<Scan | null> {
  for (const hit of await (await getDetector()).detect(source)) {
    const scan = parseScan(hit.rawValue)
    if (scan) return scan
  }
  return null
}

function stop() {
  window.clearInterval(timer)
  stream?.getTracks().forEach((t) => t.stop())
  stream = undefined
  if (mode.value === 'camera') mode.value = 'idle'
}

async function startCamera() {
  problem.value = ''
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
  } catch (e) {
    problem.value =
      (e as { name?: string }).name === 'NotAllowedError'
        ? 'The camera was not allowed. You can upload a photo of the pack instead.'
        : 'No camera could be opened. You can upload a photo of the pack instead.'
    return
  }
  mode.value = 'camera'
  await Promise.all([getDetector(), nextTick()])
  if (!video.value || !stream) return stop()
  video.value.srcObject = stream
  await video.value.play().catch(() => {})
  let busy = false
  timer = window.setInterval(async () => {
    if (busy || !video.value || video.value.readyState < 2) return
    busy = true
    const scan = await read(video.value).catch(() => null)
    busy = false
    if (scan && mode.value === 'camera') {
      stop()
      emit('scanned', scan)
    }
  }, 250)
}

async function fromPhoto(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  stop()
  problem.value = ''
  mode.value = 'reading'
  try {
    const scan = await read(await createImageBitmap(file))
    if (scan) emit('scanned', scan)
    else problem.value = 'No medicine barcode found in that photo. Try closer, flat and in good light.'
  } catch {
    problem.value = 'That file could not be read as an image.'
  } finally {
    mode.value = 'idle'
  }
}

onBeforeUnmount(stop)
</script>

<template>
  <div class="scan">
    <div class="row">
      <button v-if="hasCamera && mode !== 'camera'" type="button" class="btn ghost plain" @click="startCamera">Scan with camera</button>
      <label class="btn ghost plain upload">
        {{ mode === 'reading' ? 'Reading…' : 'Upload a photo' }}
        <input type="file" accept="image/*" class="sr-only" aria-label="Upload a photo of the pack barcode" @change="fromPhoto" />
      </label>
    </div>

    <div v-if="mode === 'camera'" class="finder">
      <video ref="video" muted playsinline aria-label="Camera view" />
      <span class="frame" aria-hidden="true" />
      <span class="laser" aria-hidden="true" />
      <p class="hint mono">Hold the square barcode inside the frame</p>
      <button type="button" class="close mono" @click="stop">Stop</button>
    </div>

    <p class="note">Reads the square DataMatrix or the line barcode. The picture never leaves this device.</p>
    <p v-if="problem" class="problem" role="alert">{{ problem }}</p>
  </div>
</template>

<style scoped>
.scan {
  margin-top: 1.2rem;
  padding-top: 1.2rem;
  border-top: 1px solid var(--rule-soft);
}
.row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
}
.upload {
  position: relative;
}
.finder {
  position: relative;
  margin-top: 1rem;
  aspect-ratio: 4 / 3;
  background: #000;
  overflow: hidden;
}
video {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.frame {
  position: absolute;
  inset: 18% 26%;
  --c: var(--on-seal);
  background:
    linear-gradient(var(--c), var(--c)) top left / 24px 3px,
    linear-gradient(var(--c), var(--c)) top left / 3px 24px,
    linear-gradient(var(--c), var(--c)) top right / 24px 3px,
    linear-gradient(var(--c), var(--c)) top right / 3px 24px,
    linear-gradient(var(--c), var(--c)) bottom left / 24px 3px,
    linear-gradient(var(--c), var(--c)) bottom left / 3px 24px,
    linear-gradient(var(--c), var(--c)) bottom right / 24px 3px,
    linear-gradient(var(--c), var(--c)) bottom right / 3px 24px;
  background-repeat: no-repeat;
  box-shadow: 0 0 0 100vmax rgb(0 0 0 / 0.35);
}
.laser {
  position: absolute;
  left: 26%;
  right: 26%;
  top: 18%;
  height: 2px;
  background: var(--seal);
  box-shadow: 0 0 12px var(--seal);
  animation: sweep 1.8s var(--ease) infinite alternate;
}
@keyframes sweep {
  to {
    top: 82%;
  }
}
.hint {
  position: absolute;
  bottom: 0.6rem;
  left: 0;
  right: 0;
  text-align: center;
  color: #fff;
  font-size: 0.72rem;
  margin: 0;
}
.close {
  position: absolute;
  top: 0.6rem;
  right: 0.6rem;
  background: rgb(0 0 0 / 0.6);
  color: #fff;
  border: 1px solid rgb(255 255 255 / 0.5);
  padding: 0.4em 0.7em;
  font-size: 0.72rem;
  cursor: pointer;
}
.note {
  color: var(--ink-soft);
  font-size: 0.85rem;
  margin: 0.7rem 0 0;
}
.problem {
  color: var(--bad);
  margin: 0.5rem 0 0;
}
@media (prefers-reduced-motion: reduce) {
  .laser {
    animation: none;
    top: 50%;
  }
}
</style>
