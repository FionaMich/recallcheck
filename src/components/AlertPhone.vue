<script setup lang="ts">
import SealMark from './SealMark.vue'

/** The recall alert as it lands on a phone: the subject and wording follow the Notifier's email (amplify/functions/shared/email.ts). */
const props = defineProps<{ title: string; strength: string; firm: string; lot: string; sourceId: string }>()
const message = `${props.firm} has recalled ${props.title}, ${props.strength.toLowerCase()}, lot ${props.lot}. Check the lot number on your pack and speak to your pharmacist.`
</script>

<template>
  <figure class="phone" role="img" :aria-label="`An example alert email on a phone: Recall: ${title} names one of your packs. ${message}`">
    <div class="screen" aria-hidden="true" data-stagger>
      <p class="status mono"><span>9:41</span><span class="bars"><i /><i /><i /></span></p>
      <div class="banner">
        <SealMark :size="26" state="ok" />
        <div>
          <p class="mono app">RecallCheck · now</p>
          <p class="subject">Recall: {{ title }} names one of your packs</p>
        </div>
      </div>
      <div class="mail">
        <p class="mono meta">From RecallCheck alerts · {{ sourceId }}</p>
        <p class="lead">A recall notice names one of the packs you watch.</p>
        <p class="body">{{ message }}</p>
        <p class="link">What to do →</p>
        <p class="link ghost">Check this alert is genuine →</p>
        <p class="foot">RecallCheck never tells you to stop or change a medicine. Speak to your pharmacist.</p>
        <p class="foot mono">Synthetic demo alert</p>
      </div>
      <span class="home" />
    </div>
  </figure>
</template>

<style scoped>
.phone {
  margin: 0;
  width: min(300px, 100%);
  aspect-ratio: 9 / 18.5;
  padding: 10px;
  border-radius: 42px;
  background: var(--ink);
  box-shadow:
    0 30px 60px -20px var(--shadow),
    inset 0 0 0 2px color-mix(in srgb, var(--paper) 18%, transparent);
  justify-self: center;
}
.screen {
  height: 100%;
  border-radius: 33px;
  overflow: hidden;
  background:
    radial-gradient(120% 60% at 20% 0%, color-mix(in srgb, var(--amber) 55%, #ffd2a8) 0%, transparent 70%),
    linear-gradient(170deg, var(--amber) 0%, var(--amber-deep) 55%, #3a1a06 100%);
  padding: 14px 14px 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.status {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin: 0 6px;
  font-size: 0.7rem;
  color: #fff;
}
.bars {
  display: flex;
  gap: 2px;
  align-items: flex-end;
}
.bars i {
  width: 3px;
  background: #fff;
  border-radius: 1px;
}
.bars i:nth-child(1) { height: 5px; }
.bars i:nth-child(2) { height: 7px; }
.bars i:nth-child(3) { height: 9px; }
.banner {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  padding: 10px 12px;
  border-radius: 16px;
  background: var(--card);
  box-shadow: 0 8px 24px -12px var(--shadow);
}
.banner p,
.mail p {
  margin: 0;
}
.app {
  font-size: 0.62rem;
  color: var(--ink-soft);
  letter-spacing: 0.04em;
}
.subject {
  font-size: 0.8rem;
  font-weight: 600;
  line-height: 1.3;
  color: var(--ink);
}
.mail {
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 14px;
  border-radius: 16px;
  background: var(--card);
  border-top: 3px solid var(--bad);
}
.meta {
  font-size: 0.6rem;
  color: var(--ink-soft);
}
.lead {
  font-size: 0.82rem;
  font-weight: 600;
  line-height: 1.3;
}
.body {
  font-size: 0.76rem;
  line-height: 1.45;
  color: var(--ink);
}
.link {
  font-family: var(--mono);
  font-size: 0.64rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  padding: 8px 10px;
  background: var(--ink);
  color: var(--paper);
}
.link.ghost {
  background: none;
  color: var(--ink);
  border: 1px solid var(--rule-soft);
}
.foot {
  margin-top: 4px !important;
  font-size: 0.64rem;
  line-height: 1.4;
  color: var(--ink-soft);
}
.foot.mono {
  margin-top: 0 !important;
  color: var(--seal-deep);
}
.home {
  margin-top: auto;
  align-self: center;
  width: 38%;
  height: 4px;
  border-radius: 2px;
  background: rgb(255 255 255 / 0.85);
}
</style>
