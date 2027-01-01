<script setup lang="ts">
import { ref } from 'vue'
import { backend, sentence } from '../lib/backend'

const props = defineProps<{ userId: string }>()
const emit = defineEmits<{ deleted: [] }>()

const sure = ref(false)
const done = ref(false)
const busy = ref(false)
const error = ref('')
const TABLES = ['households', 'medicines', 'alerts', 'caregiver_consents'] as const

async function run(work: () => Promise<void>) {
  busy.value = true
  error.value = ''
  try {
    await work()
  } catch (e) {
    error.value = sentence(e as { code?: string; status?: number })
  } finally {
    busy.value = false
  }
}

/** Only the person's own rows: a household they help with belongs to someone else. */
const download = () =>
  run(async () => {
    const file: Record<string, unknown> = { exported_at: new Date().toISOString(), note: 'Synthetic demo data from RecallCheck' }
    for (const table of TABLES) {
      const { data, error: e } = await backend().from(table).select().eq('owner_id', props.userId)
      if (e) throw e
      file[table] = data
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }))
    Object.assign(document.createElement('a'), { href: url, download: 'recallcheck-my-data.json' }).click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  })

/** Packs, alerts and consents go with their household, in the database. */
const erase = () =>
  run(async () => {
    const owned = await backend().from('households').delete().eq('owner_id', props.userId).select('id')
    if (owned.error) throw owned.error
    const helping = await backend().from('caregiver_consents').delete().eq('caregiver_id', props.userId).select('id')
    if (helping.error) throw helping.error
    sure.value = false
    done.value = true
    emit('deleted')
  })
</script>

<template>
  <section class="yours" aria-labelledby="yours-h">
    <h2 id="yours-h">Your data</h2>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="done" role="status">Your data is deleted.</p>
    <button class="btn ghost" :disabled="busy" @click="download">Download my data</button>
    <details>
      <summary>Delete my data</summary>
      <form @submit.prevent="erase">
        <p>This deletes every household you own, with its packs, alerts and consents, and stops you helping with others. It cannot be undone. Your sign-in stays. Signed receipts stay public: they never held anything about you.</p>
        <label>
          <input v-model="sure" type="checkbox" required />
          Yes, delete it all
        </label>
        <button class="btn" :disabled="busy || !sure">Delete my data</button>
      </form>
    </details>
  </section>
</template>

<style scoped>
.yours {
  display: grid;
  justify-items: start;
  gap: 1rem;
  margin-top: 2rem;
  font-size: 0.9rem;
}
h2 {
  font-size: 1.5rem;
}
summary {
  cursor: pointer;
  color: var(--ink-soft);
}
form {
  display: grid;
  justify-items: start;
  gap: 0.8rem;
  margin-top: 0.8rem;
  max-width: 34rem;
}
label {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 24px;
  cursor: pointer;
}
.error {
  color: var(--bad);
}
</style>
