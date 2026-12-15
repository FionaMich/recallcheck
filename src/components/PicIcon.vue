<script setup lang="ts">
import { computed } from 'vue'

/** Hairline pictograms drawn for RecallCheck on a 24-unit grid, so the pages carry pictures instead of sentences. */
const ring = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`
const PATHS = {
  search: `${ring(11, 11, 6.5)}M20 20l-4.4-4.4`,
  barcode: 'M4 5v14M7 5v14M9.5 5v14M13 5v14M15.5 5v14M17.5 5v14M20 5v14',
  pack: 'M3.5 7.5L12 3.5l8.5 4v9L12 20.5l-8.5-4zM3.5 7.5l8.5 4 8.5-4M12 11.5v9',
  pharmacist: `${ring(9.5, 8, 3.5)}M3 20.5c.6-4 3.2-6 6.5-6s5.9 2 6.5 6M19 9v6M16 12h6`,
  flag: 'M5 21V4M5 4h11l-2.2 4L16 12H5',
  bell: 'M6 16.5V11a6 6 0 0112 0v5.5l2 2H4zM10 20.5a2 2 0 004 0',
  scan: 'M4 8.5V4h4.5M15.5 4H20v4.5M20 15.5V20h-4.5M8.5 20H4v-4.5M4 12h16',
  pointer: 'M7 3.5l11 7.6-5 1.2 3 5.6-2.4 1.3-3-5.6-3.6 3.6z',
  answer: `${ring(12, 12, 8.5)}M8 12.4l2.8 2.8L16.2 9.6`,
  received: 'M4 13.5V20h16v-6.5M12 3.5v10M8 9.5l4 4 4-4',
  dispensed: 'M4 13.5V20h16v-6.5M12 13.5v-10M8 7.5l4-4 4 4',
  quarantine: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM8.5 12h7',
  destroyed: 'M4 7h16M9 7V4h6v3M6 7l1 13.5h10L18 7M10 11v6M14 11v6',
  key: `${ring(8, 15, 4)}M11 12l9-9M17 6l2.5 2.5M14.5 8.5L17 11`,
  browser: 'M3 4.5h18v15H3zM3 9h18M6 6.8h.01M8.5 6.8h.01',
  file: 'M6 3h8.5L18 6.5V21H6zM14 3v4h4M9 12h6M9 15.5h6',
} as const

export type PictogramName = keyof typeof PATHS
const props = defineProps<{ name: PictogramName; size?: number }>()
const d = computed(() => PATHS[props.name])
</script>

<template>
  <svg :width="size ?? 28" :height="size ?? 28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="picto">
    <path :d="d" />
  </svg>
</template>

<style scoped>
.picto {
  flex: none;
}
</style>
