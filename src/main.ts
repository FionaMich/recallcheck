import '@fontsource-variable/archivo/wdth.css'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import './assets/main.css'
import './lib/outputs'

import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import router from './router'

createApp(App).use(createPinia()).use(router).mount('#app')

// Links in our sign-in emails land on the first page with a one-time code, which only the sign-in client can exchange.
if (location.search.includes('amplifygen3_')) void import('./lib/backend').then(({ backend }) => backend())
