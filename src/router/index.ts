import { createRouter, createWebHistory } from 'vue-router'
import HomeView from '../views/HomeView.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', name: 'home', component: HomeView, meta: { title: 'Is my medicine recalled? Scan the barcode, check the batch' } },
    { path: '/verify/:hash?', name: 'verify', component: () => import('../views/VerifyView.vue'), meta: { title: 'Verify a receipt' } },
    { path: '/recall/:hash', name: 'recall', component: () => import('../views/RecallView.vue'), meta: { title: 'Recall' } },
    { path: '/ask', name: 'ask', component: () => import('../views/AskView.vue'), meta: { title: 'Ask the recalls' } },
    { path: '/pharmacy', name: 'pharmacy', component: () => import('../views/PharmacyView.vue'), meta: { title: 'Pharmacy mode' } },
    { path: '/app', name: 'app', component: () => import('../views/AppView.vue'), meta: { title: 'Your medicines' } },
    { path: '/:rest(.*)*', redirect: '/' },
  ],
  // App.vue scrolls on navigation, through the smooth-scroll engine.
  scrollBehavior: () => false,
})

router.afterEach((to) => {
  const t = to.meta.title as string
  document.title = t === 'RecallCheck' ? t : `${t} · RecallCheck`
})

export default router
