import { defineAsyncComponent } from 'vue'

/** The 3D scenes are decoration and slow to start, so the page's words and headline come first. */
const wordsFirst = () => new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done, 700)))

export const WaveField = defineAsyncComponent(() => wordsFirst().then(() => import('../components/WaveField.vue')))
export const MedicineStage = defineAsyncComponent(() => wordsFirst().then(() => import('../components/MedicineStage.vue')))
export const PackBottle3D = defineAsyncComponent(() => wordsFirst().then(() => import('../components/PackBottle3D.vue')))
