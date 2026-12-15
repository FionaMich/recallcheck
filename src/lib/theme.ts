import { ref } from 'vue'

export type Theme = 'light' | 'dark'
const KEY = 'recallcheck-theme'
const root = document.documentElement
const system = matchMedia('(prefers-color-scheme: dark)')

/** The theme in force: the saved choice if there is one, otherwise the system's. index.html applies it before paint. */
export const theme = ref<Theme>((root.dataset.theme as Theme | undefined) ?? (system.matches ? 'dark' : 'light'))

system.addEventListener('change', (e) => {
  if (!localStorage.getItem(KEY)) theme.value = e.matches ? 'dark' : 'light'
})

export function toggleTheme() {
  theme.value = theme.value === 'dark' ? 'light' : 'dark'
  root.dataset.theme = theme.value
  localStorage.setItem(KEY, theme.value)
}
