<script setup lang="ts">
import { ref } from 'vue'
import { RouterLink } from 'vue-router'
import PicIcon from '../components/PicIcon.vue'
import type { AskResult } from '../../amplify/functions/shared/rag/types'
import { askAvailable, askRecalls, rateAnswer } from '../lib/ask-client'

const question = ref('')
const market = ref('')
const busy = ref(false)
const problem = ref('')
const result = ref<AskResult | null>(null)
const rated = ref(false)

const SUGGESTED = ['Which capsules had metal contamination?', 'Which tablets failed a dissolution test?', 'Was the wrong strength found in any bottle?']

async function submit(text = question.value) {
  question.value = text
  if (!text.trim() || busy.value) return
  problem.value = ''
  result.value = null
  rated.value = false
  if (!askAvailable) return (problem.value = 'This build has no backend configured.')
  busy.value = true
  try {
    result.value = await askRecalls(text, market.value || undefined)
  } catch {
    problem.value = 'The search did not answer. Try again in a minute.'
  } finally {
    busy.value = false
  }
}

async function rate(feedback: 'up' | 'down') {
  if (!result.value) return
  rated.value = true
  await rateAnswer(result.value.id, feedback === 'up').catch(() => {})
}
</script>

<template>
  <article class="ask">
    <header class="wrap hero">
      <div>
        <p class="tag">Ask the recalls</p>
        <h1>Ask in your own words.</h1>
        <p class="lede">Every sentence of the answer links to the recall notice it came from.</p>

        <form @submit.prevent="submit()">
          <label class="sr-only" for="question">Your question</label>
          <input id="question" v-model="question" type="text" maxlength="300" placeholder="Which capsules had metal contamination?" autocomplete="off" />
          <label class="sr-only" for="market">Market</label>
          <select id="market" v-model="market">
            <option value="">All markets</option>
            <option value="US">United States</option>
            <option value="CA">Canada</option>
            <option value="EU">European Union</option>
          </select>
          <button class="btn" type="submit" :disabled="busy">{{ busy ? 'Searching' : 'Ask' }}</button>
        </form>
        <ul class="suggested" aria-label="Example questions">
          <li v-for="s in SUGGESTED" :key="s"><button type="button" :disabled="busy" @click="submit(s)">{{ s }}</button></li>
        </ul>
        <p class="small">Leave out names and personal details. Your question is not saved; Amazon Bedrock reads it in EU regions.</p>
      </div>

      <figure class="how" aria-label="How an answer is found. A question is searched by its words and by its meaning, and the answer cites the notice both searches found.">
        <figcaption class="mono">How an answer is found</figcaption>
        <div aria-hidden="true">
          <p class="bubble">Which capsules had metal in them?</p>
          <ul class="ways">
            <li><PicIcon name="search" :size="34" /><span class="mono">By words</span></li>
            <li><PicIcon name="pointer" :size="34" /><span class="mono">By meaning</span></li>
          </ul>
          <div class="notice">
            <p class="mono n-id"><PicIcon name="file" :size="22" /> FDA D-0194-2027 <b>[1]</b></p>
            <p class="n-title">Propranolol 60 mg capsules</p>
            <p class="n-hit">austenitic stainless steel</p>
            <span class="line" /><span class="line short" />
          </div>
        </div>
      </figure>
    </header>

    <section class="wrap out" aria-live="polite">
      <p v-if="problem" role="alert" class="problem">{{ problem }}</p>
      <div v-if="result" class="result">
        <div class="answer" :class="result.outcome">
          <p v-if="result.message" class="says">{{ result.message }}</p>
          <p v-if="result.sentences.length" class="says">
            <template v-for="(s, i) in result.sentences" :key="i">
              {{ s.text
              }}<sup v-for="n in s.cites" :key="n"><RouterLink :to="`/recall/${result.sources[n - 1]!.noticeHash}`" :aria-label="`Source ${n}`">[{{ n }}]</RouterLink></sup>
              {{ ' ' }}
            </template>
          </p>
          <p class="scope"><PicIcon name="pharmacist" :size="34" /><span>{{ result.note }}</span></p>
          <p v-if="!rated" class="rate">
            Was this useful?
            <button type="button" class="btn ghost plain" @click="rate('up')">Yes</button>
            <button type="button" class="btn ghost plain" @click="rate('down')">No</button>
          </p>
          <p v-else class="small">Thank you.</p>
        </div>

        <div v-if="result.sources.length">
          <h2 class="mono">Notices found</h2>
          <ol class="sources">
            <li v-for="s in result.sources" :key="s.noticeHash">
              <RouterLink :to="`/recall/${s.noticeHash}`">
                <PicIcon name="file" :size="34" />
                <span>
                  <span class="mono s-id">[{{ s.n }}] {{ s.source }} {{ s.sourceId }}</span>
                  <b>{{ s.title }}</b>
                  <span class="mono found">
                    <span v-if="s.keywordRank"><PicIcon name="search" :size="16" /> words, no. {{ s.keywordRank }}</span>
                    <span v-if="s.vectorRank"><PicIcon name="pointer" :size="16" /> meaning, no. {{ s.vectorRank }}</span>
                  </span>
                </span>
              </RouterLink>
            </li>
          </ol>
        </div>

        <details>
          <summary class="mono">How this answer was made</summary>
          <dl class="meta mono">
            <div><dt>Search</dt><dd>{{ result.meta.retrieval }}</dd></div>
            <div><dt>Embedding model</dt><dd>{{ result.meta.embedModel ?? 'none' }}</dd></div>
            <div><dt>Answer model</dt><dd>{{ result.meta.answerModel ?? 'none' }}</dd></div>
            <div><dt>Prompt version</dt><dd>{{ result.meta.promptVersion }}</dd></div>
            <div><dt>Tokens in / out</dt><dd>{{ result.meta.inputTokens }} / {{ result.meta.outputTokens }}</dd></div>
            <div><dt>Sentences removed by code</dt><dd>{{ result.meta.sentencesDropped }}</dd></div>
            <div><dt>Time</dt><dd>{{ result.meta.ms }} ms</dd></div>
          </dl>
        </details>
      </div>
    </section>
  </article>
</template>

<style scoped>
.hero {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
  gap: clamp(28px, 5vw, 80px);
  align-items: center;
  padding-top: clamp(40px, 6vw, 88px);
}
h1 {
  font-size: clamp(2.2rem, 6vw, 4.6rem);
  margin: 0.5rem 0 0.9rem;
}
form {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
  margin-top: 1.6rem;
}
input,
select {
  font: inherit;
  color: var(--ink);
  background: var(--card);
  border: 1px solid var(--rule);
  padding: 0.7rem 0.8rem;
  min-width: 0;
}
input {
  flex: 1 1 18rem;
  width: auto;
}
select {
  flex: 0 1 auto;
  width: auto;
}
.small {
  font-size: 0.85rem;
  color: var(--ink-soft);
}
.suggested {
  list-style: none;
  margin: 1rem 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem 1.2rem;
}
.suggested button {
  font: inherit;
  font-size: 0.92rem;
  text-align: left;
  color: var(--ink);
  background: none;
  border: 0;
  padding: 0.3rem 0;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
.how {
  margin: 0;
}
.how figcaption,
.out h2 {
  font-size: 0.7rem;
  font-weight: 400;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ink-soft);
  margin: 0 0 0.8rem;
}
.bubble {
  margin: 0;
  padding: 0.8rem 1rem;
  border: 1px solid var(--rule);
  background: var(--card);
  font-weight: 600;
}
.ways {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: 1fr 1fr;
}
.ways li {
  display: grid;
  justify-items: center;
  gap: 0.4rem;
  padding: 1rem 0;
  color: var(--amber);
}
.ways li + li {
  border-left: 1px solid var(--rule-soft);
}
.ways span {
  color: var(--ink-soft);
  font-size: 0.72rem;
}
.notice {
  background: var(--card);
  border: 1px solid var(--rule);
  border-top: 8px solid var(--amber);
  box-shadow: 14px 14px 0 -1px var(--amber);
  padding: 1rem 1.2rem 1.3rem;
}
.notice p {
  margin: 0 0 0.5rem;
}
.n-id {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.75rem;
}
.n-id b {
  margin-left: auto;
  color: var(--seal);
}
.n-title {
  font-weight: 600;
}
.n-hit {
  width: fit-content;
  padding: 0 0.3rem;
  background: color-mix(in srgb, var(--amber) 24%, transparent);
}
.line {
  display: block;
  height: 8px;
  margin-top: 0.5rem;
  background: var(--rule-soft);
}
.short {
  width: 60%;
}
.out {
  padding-top: clamp(32px, 5vw, 64px);
}
.result {
  display: grid;
  grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
  gap: clamp(28px, 4vw, 64px);
  align-items: start;
}
.answer {
  border: 1px solid var(--rule);
  border-left: 4px solid var(--seal);
  background: var(--card);
  padding: clamp(1rem, 3vw, 2rem);
}
.answer.emergency {
  border-left-color: var(--bad);
}
.says {
  font-size: 1.15rem;
  line-height: 1.6;
  margin: 0 0 1rem;
}
.says sup {
  margin-left: 0.15em;
  font-size: 0.7em;
}
.scope {
  display: flex;
  gap: 0.8rem;
  align-items: start;
  margin: 0;
  padding-top: 1rem;
  border-top: 1px solid var(--rule-soft);
  color: var(--ink-soft);
  font-size: 0.88rem;
}
.scope svg,
.sources svg {
  color: var(--amber);
}
.rate {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
  margin: 1.2rem 0 0;
  font-size: 0.9rem;
}
.sources {
  list-style: none;
  margin: 0;
  padding: 0;
  border-top: 1px solid var(--rule);
}
.sources li {
  border-bottom: 1px solid var(--rule-soft);
}
.sources a {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 0.9rem;
  padding: 0.9rem 0;
  color: var(--ink);
  text-decoration: none;
}
.sources a:hover b {
  text-decoration: underline;
}
.sources b {
  display: block;
  margin: 0.15rem 0 0.35rem;
  overflow-wrap: anywhere;
}
.s-id,
.found {
  font-size: 0.72rem;
  color: var(--ink-soft);
}
.found {
  display: flex;
  flex-wrap: wrap;
  gap: 0.2rem 1rem;
}
.found > span {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}
details {
  grid-column: 1 / -1;
  font-size: 0.8rem;
}
summary {
  cursor: pointer;
}
.meta {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
  gap: 0.8rem;
  margin: 1rem 0 0;
}
.meta dt {
  color: var(--ink-soft);
}
.meta dd {
  margin: 0;
  overflow-wrap: anywhere;
}
@media (max-width: 860px) {
  .hero,
  .result {
    grid-template-columns: 1fr;
  }
}
</style>
