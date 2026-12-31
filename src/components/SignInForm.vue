<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { backend, sentence } from '../lib/backend'

const emit = defineEmits<{ signedIn: [] }>()
const route = useRoute()
const router = useRouter()

type Mode = 'in' | 'up' | 'forgot' | 'reset' | 'code'
/** The password reset email comes back here with ?token=. */
const token = typeof route.query.token === 'string' ? route.query.token : ''
const mode = ref<Mode>(token ? 'reset' : 'in')
const email = ref('')
const password = ref('')
const code = ref('')
const busy = ref(false)
const error = ref('')
const notice = ref('')

const COPY: Record<Mode, { title: string; button: string }> = {
  in: { title: 'Sign in', button: 'Sign in' },
  up: { title: 'Create an account', button: 'Create account' },
  forgot: { title: 'Reset your password', button: 'Email me a link' },
  reset: { title: 'Choose a new password', button: 'Save password' },
  code: { title: 'Enter your code', button: 'Continue' },
}
const newPassword = computed(() => mode.value === 'up' || mode.value === 'reset')

function show(m: Mode) {
  mode.value = m
  error.value = notice.value = password.value = code.value = ''
}

async function submit() {
  busy.value = true
  error.value = notice.value = ''
  try {
    const { auth } = backend()
    const here = `${location.origin}/app`
    const address = email.value.trim()
    if (mode.value === 'in') {
      const { data, error: e } = await auth.signIn.email({ email: address, password: password.value })
      if (e) error.value = sentence(e)
      else if (data?.twoFactorRedirect) show('code')
      else emit('signedIn')
    } else if (mode.value === 'code') {
      const typed = code.value.trim()
      const digits = typed.replace(/\s/g, '')
      const { error: e } = /^\d{6}$/.test(digits) ? await auth.twoFactor.verifyTotp({ code: digits }) : await auth.twoFactor.verifyBackupCode({ code: typed })
      if (e) error.value = sentence(e)
      else emit('signedIn')
    } else if (mode.value === 'up') {
      // The name field is required by the backend; no real name is asked for or kept.
      const { error: e } = await auth.signUp.email({ email: address, password: password.value, name: 'RecallCheck user', callbackURL: here })
      if (e) return void (error.value = sentence(e))
      show('in')
      notice.value = 'Check your email and open the link to finish. It can take a minute.'
    } else if (mode.value === 'forgot') {
      const { error: e } = await auth.requestPasswordReset({ email: address, redirectTo: here })
      if (e) return void (error.value = sentence(e))
      show('in')
      notice.value = 'If that address has an account, a link to reset the password is on its way.'
    } else {
      const { error: e } = await auth.resetPassword({ token, newPassword: password.value })
      if (e) return void (error.value = sentence(e))
      await router.replace('/app')
      show('in')
      notice.value = 'Password saved. Sign in with it now.'
    }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <form class="card" @submit.prevent="submit">
    <h2>{{ COPY[mode].title }}</h2>
    <p v-if="notice" class="notice" role="status">{{ notice }}</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <label v-if="mode === 'in' || mode === 'up' || mode === 'forgot'">
      <span>Email</span>
      <input v-model="email" type="email" name="email" autocomplete="username" required maxlength="254" />
    </label>
    <label v-if="mode === 'in' || newPassword">
      <span>{{ mode === 'reset' ? 'New password' : 'Password' }}</span>
      <input
        :key="mode"
        v-model="password"
        type="password"
        name="password"
        :autocomplete="newPassword ? 'new-password' : 'current-password'"
        :minlength="newPassword ? 12 : undefined"
        maxlength="128"
        required
      />
      <small v-if="newPassword">At least 12 characters. A few unrelated words work well.</small>
    </label>
    <label v-if="mode === 'code'">
      <span>Code from your authenticator app, or a backup code</span>
      <input v-model="code" class="mono" name="code" autocomplete="one-time-code" required maxlength="40" />
    </label>
    <button class="btn" :disabled="busy">{{ busy ? 'One moment…' : COPY[mode].button }}</button>
    <p class="other">
      <template v-if="mode === 'in'">
        <button type="button" class="link" @click="show('up')">Create an account</button>
        <button type="button" class="link" @click="show('forgot')">Forgot your password?</button>
      </template>
      <button v-else type="button" class="link" @click="show('in')">Back to sign in</button>
    </p>
  </form>
</template>

<style scoped>
.card {
  display: grid;
  gap: 1.1rem;
  background: var(--card);
  border: 1px solid var(--rule);
  border-radius: var(--radius);
  backdrop-filter: blur(20px);
  padding: clamp(1.4rem, 3vw, 2.2rem);
}
h2 {
  font-size: 1.6rem;
}
label {
  display: grid;
  gap: 0.35rem;
  font-size: 0.9rem;
  font-weight: 500;
}
small {
  font-weight: 400;
  color: var(--ink-soft);
}
.error {
  color: var(--bad);
}
.notice {
  color: var(--ok-deep);
}
.other {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.6rem 1.2rem;
}
.link {
  background: none;
  border: 0;
  padding: 0;
  font: inherit;
  font-size: 0.9rem;
  text-decoration: underline;
  text-underline-offset: 0.2em;
  cursor: pointer;
  color: var(--ink-soft);
}
</style>
