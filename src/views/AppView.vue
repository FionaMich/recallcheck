<script setup lang="ts">
import { onMounted, ref } from 'vue'
import MedicineDesk from '../components/MedicineDesk.vue'
import { WaveField } from '../lib/scenes'
import SignInForm from '../components/SignInForm.vue'
import caregiversSrc from '../assets/photos/caregivers.jpg'
import PicIcon, { type PictogramName } from '../components/PicIcon.vue'
import { backend, backendConfigured } from '../lib/backend'

type User = { id: string; twoFactorEnabled?: boolean | null }
/** undefined while the saved session is being read. */
const user = ref<User | null>()

async function readSession() {
  const { data } = await backend().auth.getSession()
  user.value = (data?.session?.user as User | undefined) ?? null
}
async function signOut() {
  await backend().auth.signOut()
  user.value = null
}
onMounted(() => backendConfigured && readSession())
const GETS: { icon: PictogramName; title: string }[] = [
  { icon: 'pack', title: 'Save a pack by its code and lot' },
  { icon: 'bell', title: 'Hear within the hour' },
  { icon: 'answer', title: 'Check every alert’s receipt' },
]
</script>

<template>
  <MedicineDesk v-if="user" :user-id="user.id" :two-step="user.twoFactorEnabled === true" @sign-out="signOut" />
  <section v-else class="scene">
    <WaveField low="#6f7dff" high="#ffc48f" />
    <div class="wrap" :class="{ split: backendConfigured }">
    <template v-if="backendConfigured">
      <aside class="intro">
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
      <p v-if="user === undefined" role="status">Checking sign-in…</p>
      <SignInForm v-else @signed-in="readSession" />
    </template>
    <p v-else class="offline">
      This build has no backend configured. Run <code>aws amplifygen3 local run</code> to start one.
    </p>
    </div>
  </section>
</template>

<style scoped>
.split {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 440px);
  gap: clamp(32px, 6vw, 96px);
  align-items: center;
}
.intro h1 {
  font-size: clamp(2rem, 4vw, 3.4rem);
  line-height: 1;
  margin: 0 0 0.8rem;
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
  border-radius: var(--radius);
}
.photo img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.gets {
  list-style: none;
  margin: 1rem 0 0;
  padding: 1.1rem 0.8rem;
  border-radius: 20px;
  background: color-mix(in srgb, var(--stage-out) 62%, transparent);
  backdrop-filter: blur(14px);
  max-width: 34rem;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.gets li {
  display: grid;
  justify-items: start;
  gap: 0.5rem;
  padding: 0 0.4rem;
  color: var(--amber);
  font-weight: 600;
  font-size: 0.9rem;
  line-height: 1.3;
}
.gets li span {
  color: var(--ink);
}
.offline {
  max-width: 40rem;
}
@media (max-width: 860px) {
  .split {
    grid-template-columns: 1fr;
  }
}
</style>
