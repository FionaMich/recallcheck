<script setup lang="ts">
import { Authenticator, useAuthenticator } from '@aws-amplify/ui-vue'
import '@aws-amplify/ui-vue/styles.css'
import { computed } from 'vue'
import MedicineDesk from '../components/MedicineDesk.vue'
import caregiversSrc from '../assets/photos/caregivers.jpg'
import PicIcon, { type PictogramName } from '../components/PicIcon.vue'
import { backendConfigured } from '../lib/outputs'

const auth = useAuthenticator()
const signedOut = computed(() => auth.authStatus !== 'authenticated')
const GETS: { icon: PictogramName; title: string }[] = [
  { icon: 'pack', title: 'Save a pack by its code and lot' },
  { icon: 'bell', title: 'Hear within the hour' },
  { icon: 'answer', title: 'Check every alert’s receipt' },
]
</script>

<template>
  <section class="wrap desk" :class="{ split: backendConfigured && signedOut }">
    <template v-if="backendConfigured">
      <aside v-if="signedOut" class="intro">
        <p class="tag">Your medicines</p>
        <h1>Sign in to watch your packs.</h1>
        <p class="warn">Use a test address: synthetic data only, no real health details.</p>
        <figure class="photo">
          <img :src="caregiversSrc" alt="An older couple walking arm in arm outside their home" loading="lazy" />
        </figure>
        <ol class="gets">
          <li v-for="g in GETS" :key="g.title">
            <PicIcon :name="g.icon" :size="34" />
            <span>{{ g.title }}</span>
          </li>
        </ol>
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
.photo {
  margin: 1.4rem 0 0;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  max-width: 34rem;
}
.photo img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.gets {
  list-style: none;
  margin: 0;
  padding: 0;
  max-width: 34rem;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  border-top: 3px solid var(--amber);
}
.gets li {
  display: grid;
  justify-items: start;
  gap: 0.5rem;
  padding: 0.9rem 0.8rem 0 0;
  color: var(--amber);
  font-weight: 600;
  font-size: 0.9rem;
  line-height: 1.3;
}
.gets li + li {
  padding-left: 0.8rem;
  border-left: 1px solid var(--rule-soft);
}
.gets li span {
  color: var(--ink);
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
