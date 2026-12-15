<script setup lang="ts">
import { Authenticator, useAuthenticator } from '@aws-amplify/ui-vue'
import '@aws-amplify/ui-vue/styles.css'
import { computed } from 'vue'
import MedicineDesk from '../components/MedicineDesk.vue'
import SealMark from '../components/SealMark.vue'
import { backendConfigured } from '../lib/outputs'

const auth = useAuthenticator()
const signedOut = computed(() => auth.authStatus !== 'authenticated')
const GETS = [
  { title: 'Save a pack', body: 'By the code on the box and the lot printed next to the expiry date. Nothing else about you.' },
  { title: 'Hear within the hour', body: 'The Watcher reads every new notice. If one names your pack, you get an email.' },
  { title: 'Check every alert', body: 'Each one carries a receipt signed in AWS KMS that anyone can verify.' },
]
</script>

<template>
  <section class="wrap desk" :class="{ split: backendConfigured && signedOut }">
    <template v-if="backendConfigured">
      <aside v-if="signedOut" class="intro">
        <p class="tag">Your medicines</p>
        <h1>Sign in to watch your packs.</h1>
        <p class="warn">Use a test address. This is a demonstration with synthetic data; do not enter real health details.</p>
        <ol class="gets">
          <li v-for="(g, i) in GETS" :key="g.title">
            <span class="mono n">0{{ i + 1 }}</span>
            <div>
              <p class="g-title">{{ g.title }}</p>
              <p class="g-body">{{ g.body }}</p>
            </div>
          </li>
        </ol>
        <p class="mono seal-line"><SealMark :size="22" state="ok" /> Every alert ends with “speak to your pharmacist”.</p>
      </aside>
      <Authenticator :login-mechanisms="['email']" :sign-up-attributes="[]">
        <template v-slot="{ user, signOut }">
          <MedicineDesk :user-id="user.userId" @sign-out="signOut" />
        </template>
      </Authenticator>
    </template>
    <p v-else class="offline">
      This build has no backend configured. Run <code>npx ampx sandbox</code> to create one, then reload.
    </p>
  </section>
</template>

<style scoped>
.desk {
  padding-top: clamp(32px, 5vw, 72px);
}
.split {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 440px);
  gap: clamp(32px, 6vw, 96px);
  align-items: center;
}
.intro h1 {
  font-size: clamp(2rem, 4vw, 3.4rem);
  line-height: 1;
  margin: 0.5rem 0 0.8rem;
  max-width: 14ch;
}
.warn {
  color: var(--ink-soft);
  font-size: 0.92rem;
  max-width: 44ch;
}
.gets {
  list-style: none;
  margin: 2rem 0 1.6rem;
  padding: 0;
  border-top: 3px solid var(--amber);
  max-width: 34rem;
}
.gets li {
  display: grid;
  grid-template-columns: 2.4em minmax(0, 1fr);
  gap: 0.8rem;
  padding: 0.9rem 0;
  border-bottom: 1px solid var(--rule-soft);
}
.gets p {
  margin: 0;
}
.n {
  color: var(--amber-deep);
  font-size: 0.8rem;
  padding-top: 0.15rem;
}
.g-title {
  font-weight: 600;
}
.g-body {
  color: var(--ink-soft);
  font-size: 0.9rem;
}
.seal-line {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  font-size: 0.74rem;
  color: var(--ink-soft);
}
.offline {
  max-width: 40rem;
}
:deep([data-amplify-authenticator]) {
  --amplify-components-authenticator-container-width-max: 440px;
}
.split :deep([data-amplify-authenticator]) {
  justify-content: stretch;
}
@media (max-width: 860px) {
  .split {
    grid-template-columns: 1fr;
  }
}
</style>
