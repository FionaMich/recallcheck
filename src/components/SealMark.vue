<script setup lang="ts">
defineProps<{ size?: number; state?: 'idle' | 'ok' | 'fail' }>()
</script>

<template>
  <svg :width="size ?? 32" :height="size ?? 32" viewBox="0 0 32 32" aria-hidden="true" class="seal" :class="state">
    <circle cx="16" cy="16" r="14.5" class="disc" />
    <circle cx="16" cy="16" r="10" fill="none" stroke="currentColor" stroke-width="1.4" stroke-dasharray="1.8 2.1" opacity=".75" />
    <path v-if="state !== 'fail'" d="M11 16.5l3.4 3.4L21.5 12.6" class="mark" />
    <path v-else d="M12 12l8 8M20 12l-8 8" class="mark" />
  </svg>
</template>

<style scoped>
.seal {
  color: var(--paper);
  flex: none;
}
.disc {
  fill: var(--seal);
  transition: fill 0.4s var(--ease);
}
.ok .disc {
  fill: var(--ok-deep);
}
.fail .disc {
  fill: var(--bad);
}
.mark {
  fill: none;
  stroke: currentColor;
  stroke-width: 2.4;
  stroke-linecap: round;
  stroke-linejoin: round;
}
</style>
