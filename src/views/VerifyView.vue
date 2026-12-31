<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { SignedReceipt } from '../../amplify/functions/shared/receipt'
import PicIcon from '../components/PicIcon.vue'
import ReceiptCard from '../components/ReceiptCard.vue'
import WaveField from '../components/WaveField.vue'
import SealMark from '../components/SealMark.vue'
import { publicApiUrl } from '../lib/outputs'
import { checkReceipt, type Jwks } from '../lib/verify'

type Status = 'wait' | 'run' | 'ok' | 'fail'
interface Step {
  label: string
  detail: string
  status: Status
}

const route = useRoute()
const router = useRouter()
const input = ref('')
const steps = ref<Step[]>([])
const signed = ref<SignedReceipt>()
const verdict = ref<'idle' | 'ok' | 'fail'>('idle')
const problem = ref('')
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const pause = () => new Promise((r) => setTimeout(r, reduced ? 0 : 420))

function submit() {
  const hash = input.value.trim().toLowerCase().replace(/^.*\/verify\//, '')
  if (!/^[0-9a-f]{64}$/.test(hash)) {
    problem.value = 'A receipt hash is 64 characters, 0 to 9 and a to f.'
    return
  }
  router.push(`/verify/${hash}`)
}

async function getJson<T>(path: string): Promise<T | undefined> {
  const res = await fetch(publicApiUrl + path)
  if (res.status === 404) return undefined
  if (!res.ok) throw new Error(`${path} answered ${res.status}`)
  return (await res.json()) as T
}

async function run(hash: string) {
  input.value = hash
  problem.value = ''
  signed.value = undefined
  verdict.value = 'idle'
  steps.value = [
    { label: 'Fetch the receipt', detail: 'From the public receipts API', status: 'wait' },
    { label: 'Rebuild and hash it', detail: 'Canonical JSON, SHA-256, in this browser', status: 'wait' },
    { label: 'Find the signing key', detail: 'The kid in the receipt, in the published JWKS', status: 'wait' },
    { label: 'Check the signature', detail: 'ECDSA P-256 with WebCrypto', status: 'wait' },
  ]
  const set = async (i: number, status: Status, detail?: string) => {
    steps.value[i]!.status = status
    if (detail) steps.value[i]!.detail = detail
    if (status === 'run') await pause()
  }
  const fail = (i: number, detail: string) => {
    void set(i, 'fail', detail)
    verdict.value = 'fail'
  }

  if (!publicApiUrl) return fail(0, 'This build has no public API address configured.')
  try {
    await set(0, 'run')
    const s = await getJson<SignedReceipt>(`/receipts/${hash}`)
    if (!s) return fail(0, 'No receipt has this hash.')
    signed.value = s
    await set(0, 'ok', `Issued for notice ${s.receipt.noticeId}`)

    await set(1, 'run')
    const jwks = await getJson<Jwks>('/.well-known/jwks.json')
    const result = await checkReceipt(s, hash, jwks ?? { keys: [] })
    if (!result.hashMatches) return fail(1, 'The receipt does not hash to the address you opened. It was changed.')
    await set(1, 'ok', 'Its SHA-256 is the hash in the address')

    await set(2, 'run')
    if (!result.keyFound) return fail(2, 'The key that signed it is not published.')
    await set(2, 'ok', `kid ${s.receipt.kid.slice(0, 8)}…, curve P-256`)

    await set(3, 'run')
    if (!result.signatureValid) return fail(3, 'The signature does not match. Do not trust this receipt.')
    await set(3, 'ok', 'Signed by the RecallCheck key in AWS KMS')
    verdict.value = 'ok'
  } catch (e) {
    const i = steps.value.findIndex((s) => s.status === 'run')
    fail(Math.max(i, 0), `Could not finish: ${(e as Error).message}`)
  }
}

watch(
  () => route.params.hash as string | undefined,
  (h) => (h ? run(h) : ((steps.value = []), (signed.value = undefined))),
  { immediate: true },
)
</script>

<template>
  <section>
    <div class="scene navy">
    <WaveField low="#6f7dff" high="#ffc48f" />
    <div class="wrap top">
    <div class="intro">
      <h1>Check that an alert is genuine.</h1>
      <p class="lede">Paste an alert’s receipt hash. Your browser checks the signature itself.</p>
      <form @submit.prevent="submit" class="form">
        <label for="hash" class="sr-only">Receipt hash</label>
        <input id="hash" v-model="input" class="mono" placeholder="64-character receipt hash" autocomplete="off" spellcheck="false" />
        <button class="btn">Verify</button>
      </form>
      <p v-if="problem" class="problem" role="alert">{{ problem }}</p>
    </div>
    <figure class="seal-fig">
      <SealMark :size="168" :state="verdict" class="big-seal" />
      <ul class="proves">
        <li><PicIcon name="key" :size="34" /><span class="mono">Key in AWS KMS</span></li>
        <li><PicIcon name="browser" :size="34" /><span class="mono">Checked in your browser</span></li>
        <li><PicIcon name="file" :size="34" /><a class="mono" href="/.well-known/jwks.json">Public key</a></li>
      </ul>
    </figure>
    </div>
    </div>

    <div v-if="steps.length" class="wrap result">
      <ol class="steps" aria-live="polite">
        <li v-for="(s, i) in steps" :key="i" :class="s.status">
          <span class="dot" aria-hidden="true">
            <svg v-if="s.status === 'ok'" viewBox="0 0 16 16"><path d="M4 8.5l2.6 2.6L12 5.4" /></svg>
            <svg v-else-if="s.status === 'fail'" viewBox="0 0 16 16"><path d="M5 5l6 6M11 5l-6 6" /></svg>
          </span>
          <div>
            <p class="label">{{ s.label }}</p>
            <p class="detail">{{ s.detail }}</p>
          </div>
        </li>
      </ol>

      <div class="side">
        <p v-if="verdict !== 'idle'" class="verdict" :class="verdict" role="status">
          <SealMark :size="28" :state="verdict" />
          {{ verdict === 'ok' ? 'Genuine. This receipt is exactly as RecallCheck signed it.' : 'Not verified.' }}
        </p>
        <ReceiptCard v-if="signed" :signed="signed" :state="verdict" class="card" />
      </div>
    </div>
  </section>
</template>

<style scoped>
.top {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
  gap: clamp(32px, 6vw, 96px);
  align-items: center;
}
.intro {
  max-width: 44rem;
}
.seal-fig {
  margin: 0;
  display: grid;
  justify-items: center;
  gap: 1.6rem;
}
.big-seal :deep(circle:nth-of-type(2)) {
  transform-origin: 16px 16px;
  animation: turn 24s linear infinite;
}
@keyframes turn {
  to { transform: rotate(360deg); }
}
@media (prefers-reduced-motion: reduce) {
  .big-seal :deep(circle:nth-of-type(2)) { animation: none; }
}
.proves {
  list-style: none;
  margin: 0;
  padding: 1.1rem 0.8rem;
  border-radius: 20px;
  background: color-mix(in srgb, var(--stage-out) 62%, transparent);
  backdrop-filter: blur(14px);
  width: 100%;
  max-width: 26rem;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.proves li {
  display: grid;
  justify-items: center;
  gap: 0.5rem;
  padding: 0 0.4rem;
  text-align: center;
  color: var(--amber);
  font-size: 0.8rem;
  line-height: 1.35;
}
.proves span,
.proves a {
  color: var(--ink-soft);
}
h1 {
  font-size: clamp(2.4rem, 5.5vw, 4.2rem);
  margin: 0 0 1.2rem;
}
.lede {
  color: var(--ink-soft);
  font-size: 1.1rem;
  max-width: var(--measure);
}
.form {
  display: flex;
  gap: 0.6rem;
  margin-top: 2rem;
}
.form input {
  border-radius: 999px;
  padding-inline: 1.2em;
}
.problem {
  color: var(--bad);
  margin-top: 0.7rem;
}

.result {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
  gap: clamp(32px, 6vw, 96px);
  margin-top: clamp(40px, 6vw, 80px);
  align-items: start;
}
@media (max-width: 820px) {
  .top,
  .result {
    grid-template-columns: 1fr;
  }
}

.steps {
  list-style: none;
  padding: 0;
  margin: 0;
  position: relative;
}
.steps li {
  display: flex;
  gap: 1rem;
  padding-bottom: 1.6rem;
  position: relative;
  opacity: 0.4;
  transition: opacity 0.35s var(--ease);
}
.steps li:not(:last-child)::after {
  content: '';
  position: absolute;
  left: 13px;
  top: 30px;
  bottom: 2px;
  width: 1px;
  background: var(--rule);
}
.steps li.run,
.steps li.ok,
.steps li.fail {
  opacity: 1;
}
.dot {
  flex: none;
  width: 27px;
  height: 27px;
  border-radius: 50%;
  border: 1.5px solid var(--rule);
  display: grid;
  place-items: center;
  background: var(--paper);
  transition:
    background 0.3s var(--ease),
    border-color 0.3s var(--ease);
}
.run .dot {
  border-color: var(--ink);
  border-top-color: transparent;
  animation: spin 0.7s linear infinite;
}
.ok .dot {
  background: var(--ok-deep);
  border-color: var(--ok-deep);
}
.fail .dot {
  background: var(--bad);
  border-color: var(--bad);
}
.dot svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: var(--paper);
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-dasharray: 14;
  animation: draw 0.35s var(--ease) both;
}
.label {
  font-weight: 600;
}
.detail {
  color: var(--ink-soft);
  font-size: 0.92rem;
}
.fail .detail {
  color: var(--bad);
}

.verdict {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  font: 600 1.15rem/1.3 var(--sans);
  margin-bottom: 1.4rem;
  animation: rise 0.5s var(--ease) both;
}
.card {
  animation: rise 0.6s var(--ease) both;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
@keyframes draw {
  from {
    stroke-dashoffset: 14;
  }
  to {
    stroke-dashoffset: 0;
  }
}
@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
}
</style>
