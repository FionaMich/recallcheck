<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { backend, sentence, type Consent, type Household } from '../lib/backend'
import caregiversSrc from '../assets/photos/caregivers.jpg'

const props = defineProps<{ userId: string; household?: Household; mine: boolean }>()
const emit = defineEmits<{ left: [] }>()

const consents = ref<Consent[]>([])
const code = ref('')
const busy = ref(false)
const error = ref('')
const copied = ref(false)
const db = backend()

const here = computed(() => consents.value.filter((c) => c.household_id === props.household?.id))
const active = computed(() => here.value.filter((c) => !c.revoked_at))
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

type Failure = { code?: string; status?: number }
async function run(query: () => PromiseLike<{ data: unknown; error: Failure | null }>, explain: (e: Failure) => string = sentence) {
  busy.value = true
  error.value = ''
  try {
    const { error: e } = await query()
    if (e) error.value = explain(e)
    else await load()
    return !e
  } catch {
    error.value = sentence({ status: 0 })
    return false
  } finally {
    busy.value = false
  }
}
async function load() {
  const { data, error: e } = await db.from('caregiver_consents').select('id, household_id, caregiver_id, granted_at, revoked_at').order('granted_at')
  if (e) error.value = sentence(e)
  else consents.value = (data ?? []) as Consent[]
}
onMounted(load)

async function share() {
  const caregiver_id = code.value.trim()
  const h = props.household
  if (!h || !caregiver_id) return
  if (caregiver_id === props.userId) return (error.value = 'That is your own code. Ask your caregiver for theirs.')
  const before = here.value.find((c) => c.caregiver_id === caregiver_id)
  const done = before
    ? await run(() => db.from('caregiver_consents').update({ revoked_at: null }).eq('id', before.id).select('id').single())
    : await run(
        () => db.from('caregiver_consents').insert({ household_id: h.id, market: h.market, caregiver_id }).select('id').single(),
        (e) => (e.code === 'WRITE_CONFLICT' ? 'No account has that code. Ask your caregiver to copy it again.' : sentence(e)),
      )
  if (done) code.value = ''
}
const withdraw = (c: Consent) => run(() => db.from('caregiver_consents').update({ revoked_at: new Date().toISOString() }).eq('id', c.id).select('id').single())
async function leave() {
  const c = active.value.find((x) => x.caregiver_id === props.userId)
  if (c && (await run(() => db.from('caregiver_consents').delete().eq('id', c.id).select('id').single()))) emit('left')
}
async function copy() {
  await navigator.clipboard.writeText(props.userId)
  copied.value = true
}
</script>

<template>
  <section class="care" aria-labelledby="care-h">
    <img :src="caregiversSrc" alt="An older couple walking arm in arm outside their home" loading="lazy" />
    <div class="body">
      <h2 id="care-h">Caregivers</h2>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <template v-if="household && !mine">
        <p>You are helping with this household. Its owner can withdraw consent at any time.</p>
        <button class="btn ghost" :disabled="busy" @click="leave">Stop helping</button>
      </template>
      <template v-else-if="household">
        <p>Your caregiver sees this household's packs and alerts. They cannot delete anything.</p>
        <ul v-if="active.length">
          <li v-for="c in active" :key="c.id">
            <span>Code ending <b class="mono">{{ c.caregiver_id.slice(-6) }}</b>, since {{ day(c.granted_at) }}</span>
            <button class="link" :disabled="busy" :aria-label="`Withdraw consent from the caregiver whose code ends ${c.caregiver_id.slice(-6)}`" @click="withdraw(c)">Withdraw consent</button>
          </li>
        </ul>
        <form @submit.prevent="share">
          <label>
            <span>Your caregiver's code</span>
            <input v-model="code" class="mono" autocomplete="off" spellcheck="false" maxlength="64" required />
          </label>
          <button class="btn" :disabled="busy || !code.trim()">Give consent</button>
        </form>
      </template>
      <p class="own">
        Caring for someone else? Send them your code: <b class="mono">{{ userId }}</b>
        <button class="link" @click="copy">{{ copied ? 'Copied' : 'Copy' }}</button>
      </p>
    </div>
  </section>
</template>

<style scoped>
.care {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr);
  margin-top: 3rem;
  overflow: hidden;
  background: var(--card);
  border: 1px solid var(--rule-soft);
  border-radius: var(--radius);
}
.care img {
  width: 100%;
  height: 100%;
  min-height: 12rem;
  max-height: 24rem;
  object-fit: cover;
  object-position: 50% 0;
}
.body {
  display: grid;
  justify-items: start;
  align-content: center;
  gap: 1rem;
  padding: clamp(1.2rem, 2.4vw, 1.8rem);
}
h2 {
  font-size: 1.5rem;
}
ul {
  width: 100%;
  margin: 0;
  padding: 0;
  list-style: none;
}
li {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.4rem 1rem;
  padding: 0.7rem 0;
  border-bottom: 1px solid var(--rule);
}
form {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 0.6rem;
  width: 100%;
}
label {
  display: grid;
  flex: 1 1 14rem;
  gap: 0.35rem;
  font-size: 0.9rem;
  font-weight: 500;
}
.own {
  font-size: 0.9rem;
  color: var(--ink-soft);
}
.own b {
  margin-right: 0.6rem;
  overflow-wrap: anywhere;
  user-select: all;
}
.link {
  min-height: 24px;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-decoration: underline;
  text-underline-offset: 0.2em;
  cursor: pointer;
}
.error {
  color: var(--bad);
}
@media (max-width: 700px) {
  .care {
    grid-template-columns: 1fr;
  }
  .care img {
    height: 15rem;
    object-position: 50% 0;
  }
}
</style>
