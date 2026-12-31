<script setup lang="ts">
import { computed } from 'vue'
import type { SignedReceipt } from '../../amplify/functions/shared/receipt'
import SealMark from './SealMark.vue'

const props = defineProps<{ signed: SignedReceipt; state?: 'idle' | 'ok' | 'fail' }>()

const VERDICTS: Record<string, string> = {
  match: 'Product and lot both named in the notice',
  check_lot: 'Product named; check the lot on your pack',
  name_candidate: 'Name only; held for a person to review',
}
const STANCES: Record<string, string> = {
  agree: 'Agreed',
  disagree: 'Disagreed (alert held)',
  unsure: 'Unsure',
  not_run: 'Not run',
}

const r = computed(() => props.signed.receipt)
const rows = computed(() => [
  ['Notice', `${r.value.noticeId} (${r.value.source}, ${r.value.market})`],
  ['Product', r.value.product ? `${r.value.product.system} ${r.value.product.code}` : 'Not given'],
  ['Lot listed', r.value.lotListed ? 'Yes' : 'No'],
  ['Match', VERDICTS[r.value.verdict] ?? r.value.verdict],
  ['Second model', `${STANCES[r.value.checker.stance] ?? r.value.checker.stance}`],
  ['Issued', new Date(r.value.issuedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC'],
])
</script>

<template>
  <article class="receipt" aria-label="Signed alert receipt">
    <header>
      <SealMark :size="40" :state="state ?? 'idle'" />
      <div>
        <h3>Alert receipt</h3>
        <p class="mono small">ES256 · {{ signed.receiptHash.slice(0, 16) }}…</p>
      </div>
    </header>
    <dl>
      <template v-for="[k, v] in rows" :key="k">
        <dt>{{ k }}</dt>
        <dd>{{ v }}</dd>
      </template>
    </dl>
    <p class="hash mono">{{ signed.receiptHash }}</p>
    <p class="small">
      No household, medicine or person is in this receipt. <a :href="r.noticeUrl" rel="noopener">Read the notice</a>.
    </p>
  </article>
</template>

<style scoped>
.receipt {
  --edge: 10px;
  border-radius: var(--radius) var(--radius) 0 0;
  position: relative;
  background: var(--card);
  padding: 1.6rem 1.6rem calc(1.6rem + var(--edge));
  font-size: 0.92rem;
  filter: drop-shadow(0 24px 30px rgb(30 26 22 / 0.14));
  /* Torn perforation along the bottom. */
  mask:
    radial-gradient(circle at 50% 100%, transparent 5px, #000 5.5px) 0 100% / 16px var(--edge) repeat-x,
    linear-gradient(#000, #000) 0 0 / 100% calc(100% - var(--edge) + 1px) no-repeat;
}
header {
  display: flex;
  gap: 0.9rem;
  align-items: center;
  padding-bottom: 1rem;
  border-bottom: 1px dashed var(--rule);
}
h3 {
  font-size: 1.35rem;
}
dl {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 0.45rem 1.2rem;
  margin: 1.1rem 0;
}
dt {
  color: var(--ink-soft);
}
dd {
  margin: 0;
  font-family: var(--mono);
  font-size: 0.85rem;
  overflow-wrap: anywhere;
}
.hash {
  padding: 0.8rem 0;
  border-block: 1px dashed var(--rule);
  font-size: 0.8rem;
  letter-spacing: 0.02em;
  overflow-wrap: anywhere;
  color: var(--ink-soft);
}
.small {
  font-size: 0.8rem;
  color: var(--ink-soft);
  margin-top: 0.8rem;
}
header .small {
  margin-top: 0.2rem;
}
</style>
