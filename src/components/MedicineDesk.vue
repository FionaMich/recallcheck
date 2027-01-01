<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { parseNdc } from '../../amplify/functions/shared/ndc'
import { backend, sentence, type Alert, type Household, type Medicine } from '../lib/backend'
import CareSharing from './CareSharing.vue'
import SealMark from './SealMark.vue'
import TwoStep from './TwoStep.vue'
import YourData from './YourData.vue'

const props = defineProps<{ twoStep: boolean; userId: string }>()
defineEmits<{ signOut: [] }>()

const households = ref<Household[]>([])
const current = ref<string>()
const medicines = ref<Medicine[]>([])
const alerts = ref<Alert[]>([])
const busy = ref(false)
const error = ref('')

type WatchMarket = 'US' | 'CA' | 'EU'
const MARKETS: Record<WatchMarket, { label: string; code: string; example: string; name: string }> = {
  US: { label: 'United States', code: 'NDC', example: '51991-817-01', name: 'Propranolol 60 mg' },
  CA: { label: 'Canada', code: 'DIN', example: '02171929', name: 'Teva-5 ASA 400 mg' },
  EU: { label: 'European Union', code: '', example: '', name: 'Caelyx 2 mg/ml' },
}
const nickname = ref('')
const newMarket = ref<WatchMarket>('US')
const form = ref({ name: '', code: '', lot: '' })
const household = computed(() => households.value.find((h) => h.id === current.value))
/** A caregiver reads a household and its alerts. Only its owner changes what is watched; the database enforces it too. */
const mine = computed(() => household.value?.owner_id === props.userId)
const market = computed(() => (household.value?.market ?? 'US') as WatchMarket)

/** undefined: nothing typed (or an EU household, where letters name the medicine, not a code); null: unreadable. */
const code = computed<{ codeSystem: 'NDC' | 'DIN'; productCode: string; productKey: string; hint: string } | null | undefined>(() => {
  const raw = form.value.code.trim()
  if (!raw || market.value === 'EU') return undefined
  if (market.value === 'CA') {
    const din = raw.replace(/^DIN\s*/i, '')
    return /^\d{8}$/.test(din) ? { codeSystem: 'DIN', productCode: din, productKey: din, hint: `DIN ${din}` } : null
  }
  const n = parseNdc(raw)
  if (!n) return null
  const hint = `Product ${n.productKey.slice(0, 5)}-${n.productKey.slice(5)}${n.hasPackage ? `, pack ${n.normalised.slice(9)}` : ''}`
  return { codeSystem: 'NDC', productCode: n.written, productKey: n.productKey, hint }
})
const codeHint = computed(() => {
  const m = MARKETS[market.value]
  if (code.value === undefined) return m.code === 'DIN' ? 'The 8-digit DIN on the label, for example 02171929.' : `From the box or bottle label, for example ${m.example}.`
  if (code.value === null) return m.code === 'DIN' ? 'A DIN has 8 digits.' : 'That is not an NDC we can read. Use the dashes as printed on the pack.'
  return code.value.hint
})

async function attempt<T>(query: () => PromiseLike<{ data: T; error: { code?: string; status?: number } | null }>): Promise<T | undefined> {
  busy.value = true
  error.value = ''
  try {
    const { data, error: e } = await query()
    if (!e) return data
    error.value = sentence(e)
  } catch {
    error.value = sentence({ status: 0 })
  } finally {
    busy.value = false
  }
}
const db = backend()

async function loadHouseholds() {
  households.value = (await attempt<Household[] | null>(() => db.from('households').select('id, owner_id, label, market, email_alerts').order('created_at'))) ?? households.value
  if (!household.value) current.value = households.value[0]?.id
}

async function startAgain() {
  await Promise.all([loadHouseholds(), loadAlerts()])
  await loadMedicines()
}

async function addHousehold() {
  const h = await attempt<Household | null>(() =>
    db.from('households').insert({ label: nickname.value.trim() || null, market: newMarket.value, email_alerts: true }).select('id, owner_id, label, market, email_alerts').single(),
  )
  if (h) {
    nickname.value = ''
    await loadHouseholds()
    current.value = h.id
  }
}

async function setEmailAlerts(on: boolean) {
  const h = household.value
  if (!h) return
  const saved = await attempt<Household | null>(() => db.from('households').update({ email_alerts: on }).eq('id', h.id).select('email_alerts').single())
  if (saved) h.email_alerts = saved.email_alerts
}

async function loadMedicines() {
  const id = current.value
  if (!id) return (medicines.value = [])
  const list = await attempt<Medicine[] | null>(() => db.from('medicines').select('id, name, product_code, lot').eq('household_id', id).order('created_at'))
  if (list && id === current.value) medicines.value = list
}

async function addMedicine() {
  if (!household.value || (!code.value && !form.value.name.trim())) return
  const c = code.value
  const created = await attempt(() =>
    db
      .from('medicines')
      .insert({
        household_id: household.value!.id,
        market: household.value!.market,
        name: form.value.name.trim() || null,
        ...(c ? { code_system: c.codeSystem, product_code: c.productCode, product_key: c.productKey } : {}),
        lot: form.value.lot.trim() || null,
      })
      .select('id')
      .single(),
  )
  if (created) {
    form.value = { name: '', code: '', lot: '' }
    await loadMedicines()
  }
}

async function removeMedicine(id: string) {
  if (await attempt(() => db.from('medicines').delete().eq('id', id).select('id').single())) await loadMedicines()
}

async function markSeen(a: Alert) {
  const seen_at = new Date().toISOString()
  if (await attempt(() => db.from('alerts').update({ seen_at }).eq('id', a.id).select('id').single())) a.seen_at = seen_at
}

// Alerts arrive while the page is being used. The database sleeps when nobody asks it anything, and its
// free hours are counted, so a hidden tab, or one left alone for ten minutes, stops asking.
const EVERY = 15_000
const LEFT_ALONE = 10 * 60_000
let lastUse = Date.now()
let timer: ReturnType<typeof setInterval> | undefined
async function loadAlerts() {
  const { data, error: e } = await db
    .from('alerts')
    .select('id, household_id, medicine_id, notice_hash, receipt_hash, notice_title, notice_url, verdict, message, message_status, seen_at')
    .order('created_at', { ascending: false })
  if (e) error.value = sentence(e)
  else alerts.value = (data ?? []) as Alert[]
}
function used() {
  const wasAway = Date.now() - lastUse > LEFT_ALONE
  lastUse = Date.now()
  if (wasAway) void loadAlerts()
}
function shownAgain() {
  if (document.hidden) return
  lastUse = Date.now()
  void loadAlerts()
}
onMounted(async () => {
  await Promise.all([loadHouseholds(), loadAlerts()])
  timer = setInterval(() => {
    if (!document.hidden && Date.now() - lastUse < LEFT_ALONE) void loadAlerts()
  }, EVERY)
  document.addEventListener('visibilitychange', shownAgain)
  for (const e of ['pointerdown', 'keydown']) window.addEventListener(e, used)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  document.removeEventListener('visibilitychange', shownAgain)
  for (const e of ['pointerdown', 'keydown']) window.removeEventListener(e, used)
})
watch(current, loadMedicines)

const shown = computed(() => alerts.value.filter((a) => a.household_id === current.value))
const nameOf = (id: string) => {
  const m = medicines.value.find((x) => x.id === id)
  return m?.name || m?.product_code || 'A saved medicine'
}
const VERDICT = { match: 'Your pack is named', check_lot: 'Check your lot', name_candidate: 'Possible match, under review' } as const
</script>

<template>
  <div>
    <header class="scene">
    <div class="wrap bar">
      <div>
        <h1>Watching {{ medicines.length }} {{ medicines.length === 1 ? 'pack' : 'packs' }}</h1>
      </div>
      <button class="btn ghost" @click="$emit('signOut')">Sign out</button>
    </div>
    </header>
    <div class="wrap">

    <p v-if="error" class="error" role="alert">{{ error }}</p>

    <div v-if="!households.length && !busy" class="first card">
      <h2>Start a household</h2>
      <p>A household is a list of medicines you watch, for yourself or someone you care for. The nickname is optional and stays in your account. We email you when a recall names one of your packs; you can turn that off at any time.</p>
      <form @submit.prevent="addHousehold" class="row">
        <label class="sr-only" for="nick">Nickname</label>
        <input id="nick" v-model="nickname" placeholder="Nickname, for example Home" maxlength="40" />
        <label class="sr-only" for="market">Where the medicines were dispensed</label>
        <select id="market" v-model="newMarket">
          <option v-for="(m, id) in MARKETS" :key="id" :value="id">{{ m.label }}</option>
        </select>
        <button class="btn" :disabled="busy">Create</button>
      </form>
    </div>

    <div v-else class="grid">
      <section class="alerts" aria-labelledby="alerts-h">
        <h2 id="alerts-h">Alerts</h2>
        <div class="tabs" v-if="households.length > 1" role="tablist">
          <button v-for="h in households" :key="h.id" role="tab" :aria-selected="h.id === current" @click="current = h.id">
            {{ h.label || 'Household' }} · {{ h.market }}{{ h.owner_id === userId ? '' : ' · caring for' }}
          </button>
        </div>
        <label v-if="mine" class="email-pref">
          <input type="checkbox" :checked="household?.email_alerts === true" :disabled="busy" @change="setEmailAlerts(($event.target as HTMLInputElement).checked)" />
          Email me when a recall names a pack in {{ household?.label || 'this household' }}
        </label>
        <p v-if="!shown.length" class="empty">
          <SealMark :size="26" state="ok" />
          No recall names your packs. We check {{ market === 'US' ? 'every hour' : 'twice a day' }}.
        </p>
        <TransitionGroup name="drop" tag="ul" class="list">
          <li v-for="a in shown" :key="a.id" class="alert card" :class="{ unseen: !a.seen_at }">
            <div class="alert-top">
              <SealMark :size="34" />
              <div>
                <p class="verdict">{{ VERDICT[a.verdict] }}</p>
                <h3>{{ a.notice_title || 'Recall notice' }}</h3>
                <p class="for">For {{ nameOf(a.medicine_id) }}</p>
              </div>
            </div>
            <p v-if="a.message_status === 'published'" class="message">{{ a.message }}</p>
            <p v-else-if="a.message_status === 'held_for_review'" class="message muted">
              A person is reviewing this match before we describe it. The notice is linked below.
            </p>
            <p v-else class="message muted">Writing a plain summary…</p>
            <div class="actions">
              <RouterLink :to="{ path: `/recall/${a.notice_hash}`, query: { receipt: a.receipt_hash } }">What to do</RouterLink>
              <a v-if="a.notice_url" :href="a.notice_url" rel="noopener">Read the notice</a>
              <RouterLink :to="`/verify/${a.receipt_hash}`">Verify the receipt</RouterLink>
              <button v-if="mine && !a.seen_at" class="link" @click="markSeen(a)">Mark as read</button>
            </div>
          </li>
        </TransitionGroup>
      </section>

      <section class="meds" aria-labelledby="meds-h">
        <h2 id="meds-h">Packs you watch</h2>
        <details class="more">
          <summary>Add a household in another country</summary>
          <form @submit.prevent="addHousehold" class="row">
            <label class="sr-only" for="nick2">Nickname</label>
            <input id="nick2" v-model="nickname" placeholder="Nickname" maxlength="40" />
            <label class="sr-only" for="market2">Where the medicines were dispensed</label>
            <select id="market2" v-model="newMarket">
              <option v-for="(m, id) in MARKETS" :key="id" :value="id">{{ m.label }}</option>
            </select>
            <button class="btn" :disabled="busy">Create</button>
          </form>
        </details>
        <form v-if="mine" class="card add" @submit.prevent="addMedicine">
          <label>
            <span>Medicine name <small>(optional)</small></span>
            <input v-model="form.name" :placeholder="MARKETS[market].name" maxlength="80" />
          </label>
          <label v-if="MARKETS[market].code">
            <span>{{ MARKETS[market].code }}</span>
            <input v-model="form.code" class="mono" :placeholder="MARKETS[market].example" inputmode="numeric" :aria-invalid="code === null" aria-describedby="code-hint" />
            <small id="code-hint" :class="{ bad: code === null, good: !!code }">{{ codeHint }}</small>
          </label>
          <p v-else class="small">EU letters name the medicine, not a pack code: write the name as it is on the box.</p>
          <label>
            <span>Lot <small>(optional, printed near the expiry date)</small></span>
            <input v-model="form.lot" class="mono" placeholder="PK25110035" maxlength="30" />
          </label>
          <button class="btn" :disabled="busy || code === null || (!code && !form.name.trim())">Watch this pack</button>
        </form>
        <ul class="list">
          <li v-for="m in medicines" :key="m.id" class="med">
            <div>
              <p class="mname">{{ m.name || 'Unnamed pack' }}</p>
              <p class="mono small">{{ m.product_code || 'No code' }}{{ m.lot ? ` · lot ${m.lot}` : '' }}</p>
            </div>
            <button v-if="mine" class="link" @click="removeMedicine(m.id)" :aria-label="`Stop watching ${m.name || m.product_code}`">Remove</button>
          </li>
        </ul>
      </section>
    </div>
    <CareSharing :user-id="userId" :household="household" :mine="mine" @left="loadHouseholds" />
    <TwoStep :enabled="twoStep" />
    <YourData :user-id="userId" @deleted="startAgain" />
    </div>
  </div>
</template>

<style scoped>
.more {
  margin-bottom: 1rem;
  font-size: 0.9rem;
}
.more summary {
  cursor: pointer;
  color: var(--ink-soft);
}
.more .row {
  margin-top: 0.6rem;
}
.bar {
  display: flex;
  justify-content: space-between;
  align-items: end;
  gap: 1rem;
}
h1 {
  font-size: clamp(2rem, 4vw, 3.2rem);
}
h2 {
  font-size: 1.5rem;
  margin-bottom: 1rem;
}
.card {
  background: var(--card);
  border: 1px solid var(--rule-soft);
  border-radius: var(--radius);
  padding: clamp(1.2rem, 2.4vw, 1.8rem);
}
.error {
  margin-top: 1rem;
  color: var(--bad);
}
.first {
  max-width: 36rem;
  margin-top: 2rem;
}
.first p {
  color: var(--ink-soft);
  margin-bottom: 1rem;
}
.row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
}
.grid {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
  gap: clamp(24px, 4vw, 56px);
  margin-top: 2rem;
}
@media (max-width: 860px) {
  .grid {
    grid-template-columns: 1fr;
  }
}
.email-pref {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 1rem;
  cursor: pointer;
}
.email-pref input {
  width: 1.1rem;
  height: 1.1rem;
  accent-color: var(--ink);
}
.tabs {
  display: flex;
  gap: 0.4rem;
  margin-bottom: 1rem;
}
.tabs button {
  border: 1px solid var(--rule);
  background: none;
  border-radius: 999px;
  padding: 0.55em 1.1em;
  font: inherit;
  cursor: pointer;
}
.tabs [aria-selected='true'] {
  background: var(--ink);
  color: var(--paper);
  border-color: var(--ink);
}
.empty {
  display: flex;
  gap: 0.7rem;
  align-items: center;
  color: var(--ink-soft);
}
.list {
  list-style: none;
  padding: 0;
  margin: 0;
  display: grid;
  gap: 0.9rem;
}
.alert.unseen {
  border-color: var(--seal);
  box-shadow: 0 0 0 1px var(--seal);
}
.alert-top {
  display: flex;
  gap: 0.9rem;
}
.verdict {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--bad);
}
.alert h3 {
  font: 600 1.05rem/1.35 var(--sans);
  letter-spacing: 0;
  margin: 0.2rem 0;
}
.for,
.small {
  font-size: 0.85rem;
  color: var(--ink-soft);
}
.message {
  margin: 1rem 0;
  white-space: pre-line;
}
.muted {
  color: var(--ink-soft);
  font-style: italic;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 1.2rem;
  font-size: 0.9rem;
}
.link {
  background: none;
  border: 0;
  padding: 0;
  font: inherit;
  text-decoration: underline;
  text-underline-offset: 0.2em;
  cursor: pointer;
  color: var(--ink-soft);
}
.add {
  display: grid;
  gap: 1rem;
  margin-bottom: 1.4rem;
}
.add label {
  display: grid;
  gap: 0.35rem;
  font-size: 0.9rem;
  font-weight: 500;
}
.add small {
  font-weight: 400;
  color: var(--ink-soft);
}
.add small.bad {
  color: var(--bad);
}
.add small.good {
  color: var(--ok-deep);
}
.med {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.8rem 0;
  border-bottom: 1px solid var(--rule);
}
.mname {
  font-weight: 500;
}
.drop-enter-active {
  transition: all 0.6s var(--ease);
}
.drop-enter-from {
  opacity: 0;
  transform: translateY(-16px) scale(0.98);
}
</style>
