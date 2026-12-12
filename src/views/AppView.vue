<script setup lang="ts">
import { Authenticator } from '@aws-amplify/ui-vue'
import '@aws-amplify/ui-vue/styles.css'
import MedicineDesk from '../components/MedicineDesk.vue'
import { backendConfigured } from '../lib/outputs'
</script>

<template>
  <section class="wrap desk">
    <template v-if="backendConfigured">
      <Authenticator :login-mechanisms="['email']" :sign-up-attributes="[]">
        <template #header>
          <div class="auth-head">
            <p class="tag">Your medicines</p>
            <h1>Sign in to watch your packs.</h1>
            <p>Use a test address. This is a demonstration with synthetic data; do not enter real health details.</p>
          </div>
        </template>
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
.auth-head {
  text-align: center;
  max-width: 30rem;
  margin: 0 auto 2rem;
}
.auth-head h1 {
  font-size: clamp(2rem, 4vw, 3rem);
  margin: 0.5rem 0 0.8rem;
}
.auth-head p:last-child {
  color: var(--ink-soft);
  font-size: 0.92rem;
}
.offline {
  max-width: 40rem;
}
:deep([data-amplify-authenticator]) {
  --amplify-components-authenticator-container-width-max: 440px;
}
</style>
