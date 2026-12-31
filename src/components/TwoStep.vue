<script setup lang="ts">
import { computed, ref } from 'vue'
import { backend, sentence } from '../lib/backend'

const props = defineProps<{ enabled: boolean }>()
const on = ref(props.enabled)
const password = ref('')
const code = ref('')
const setup = ref<{ totpURI: string; backupCodes: string[] }>()
const secret = computed(() => (setup.value ? (new URL(setup.value.totpURI).searchParams.get('secret') ?? '') : ''))
const busy = ref(false)
const error = ref('')

async function run(call: () => Promise<{ error: { code?: string; status?: number } | null }>): Promise<boolean> {
  busy.value = true
  error.value = ''
  const { error: e } = await call().finally(() => (busy.value = false))
  if (e) error.value = sentence(e)
  return !e
}

const start = () =>
  run(async () => {
    const out = await backend().auth.twoFactor.enable({ password: password.value })
    if (out.data) setup.value = out.data
    password.value = ''
    return out
  })
async function confirm() {
  if (!(await run(() => backend().auth.twoFactor.verifyTotp({ code: code.value.replace(/\s/g, '') })))) return
  on.value = true
  setup.value = undefined
  code.value = ''
}
async function turnOff() {
  if (await run(() => backend().auth.twoFactor.disable({ password: password.value }))) on.value = false
  password.value = ''
}
</script>

<template>
  <details class="two">
    <summary>Two-step sign-in: {{ on ? 'on' : 'off' }}</summary>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <form v-if="setup" @submit.prevent="confirm">
      <p>Add this key to your authenticator app, or <a :href="setup.totpURI">open the app on this device</a>.</p>
      <p class="mono key">{{ secret }}</p>
      <p>Keep these backup codes somewhere safe. Each one works once.</p>
      <p class="mono key">{{ setup.backupCodes.join('  ') }}</p>
      <label>
        <span>Code the app shows now</span>
        <input v-model="code" class="mono" inputmode="numeric" autocomplete="one-time-code" required maxlength="7" />
      </label>
      <button class="btn" :disabled="busy">Turn on</button>
    </form>
    <form v-else @submit.prevent="on ? turnOff() : start()">
      <label>
        <span>Your password</span>
        <input v-model="password" type="password" autocomplete="current-password" required maxlength="128" />
      </label>
      <button class="btn" :disabled="busy">{{ on ? 'Turn off' : 'Set up' }}</button>
    </form>
  </details>
</template>

<style scoped>
.two {
  margin-top: 2rem;
  font-size: 0.9rem;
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
  max-width: 28rem;
}
label {
  display: grid;
  gap: 0.35rem;
}
.key {
  overflow-wrap: anywhere;
  user-select: all;
}
.error {
  color: var(--bad);
}
</style>
