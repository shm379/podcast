<script setup>
import { LoaderCircle, Play, ScanSearch, X } from 'lucide-vue-next'
const props = defineProps({ question: String })
const emit = defineEmits(['ask', 'play'])
const { lang, t, num, digits, languageName, sortedLanguages } = useLanguage()
const { ready, status, scope, inScope, toggleScope } = useInsights()
const text = ref(props.question || ''),
  spoken = ref(''),
  results = ref(null),
  covers = ref({}),
  shows = ref([]),
  busy = ref(false),
  issue = ref('')
let turn = 0
const clock = (seconds) =>
  digits(
    new Date(Math.max(0, seconds) * 1000).toISOString().slice(seconds >= 3600 ? 11 : 14, 19),
  )
const wholeShows = computed(() => scope.value.filter((s) => s.kind === 'show').map((s) => s.id))
const single = computed(() => scope.value.filter((s) => s.kind === 'episode').map((s) => s.id))
const choices = computed(() =>
  sortedLanguages(status.value?.languages || {}).map((code) => [code, shows.value.filter((s) => s.language === code)]),
)
async function run() {
  const q = props.question?.trim()
  text.value = q || ''
  results.value = null
  issue.value = ''
  if (!q || !ready.value) return
  const mine = ++turn
  busy.value = true
  try {
    const data = await library('search', {
      q,
      lang: lang.value,
      shows: wholeShows.value.join(','),
      episodes: single.value.join(','),
      spoken: scope.value.length ? '' : spoken.value,
    })
    if (mine !== turn) return
    results.value = data.results
    const missing = [...new Set(data.results.map((r) => r.show))].filter((id) => !covers.value[id])
    if (missing.length) {
      const found = await (await fetch('/api/saved?ids=' + missing.join(','))).json()
      covers.value = { ...covers.value, ...Object.fromEntries(found.map((s) => [s.id, s])) }
    }
  } catch (e) {
    if (mine === turn) issue.value = e.status === 429 ? t('insideMany') : t('insideFail')
  } finally {
    if (mine === turn) busy.value = false
  }
}
function add(event) {
  const show = shows.value.find((s) => s.id === Number(event.target.value))
  if (show && !inScope(show.id)) toggleScope({ id: show.id, kind: 'show', name: show.name })
  event.target.value = ''
}
watch([() => props.question, ready, lang, spoken, scope], run, { immediate: true })
watch(
  ready,
  (on) => on && library('shows').then((data) => (shows.value = data.shows)).catch(() => {}),
  { immediate: true },
)
</script>
<template>
  <section class="inside">
    <p class="muted">{{ t('insideText') }}</p>
    <form class="search" @submit.prevent="emit('ask', text)">
      <ScanSearch />
      <input
        v-model="text"
        type="text"
        inputmode="search"
        maxlength="200"
        dir="auto"
        :aria-label="t('insideTitle')"
        :placeholder="t('insidePlaceholder')"
      />
      <button class="primary" :disabled="text.trim().length < 2">{{ t('insideGo') }}</button>
    </form>
    <div v-if="ready" class="inside-scope">
      <span>{{ t('insideIn') }}</span>
      <bdi v-if="!scope.length" class="chip on">{{ t('insideAll', { n: num(status.episodes) }) }}</bdi>
      <button v-for="s in scope" :key="s.id" class="chip on" @click="toggleScope(s)">
        <bdi>{{ s.name }}</bdi><X />
      </button>
      <div class="sort">
        <select :aria-label="t('insideAdd')" @change="add">
          <option value="">+ {{ t('insideAdd') }}</option>
          <optgroup v-for="[code, list] in choices" :key="code" :label="languageName(code)">
            <option v-for="s in list" :key="s.id" :value="s.id" :disabled="inScope(s.id)">{{ s.name }}</option>
          </optgroup>
        </select>
      </div>
      <div v-if="!scope.length" class="sort">
        <select v-model="spoken" :aria-label="t('podcastLanguage')">
          <option value="">{{ t('allLanguages') }}</option>
          <option v-for="[code] in choices" :key="code" :value="code">{{ languageName(code) }}</option>
        </select>
      </div>
    </div>
    <div v-if="busy" class="empty"><LoaderCircle class="spin" />{{ t('loading') }}</div>
    <div v-else-if="issue" class="empty" role="alert">
      {{ issue }}<button @click="run">{{ t('retry') }}</button>
    </div>
    <template v-else-if="results">
      <article v-for="r in results" :key="r.id" class="inside-hit">
        <a v-if="covers[r.show]" :href="'#/show/' + r.show"><Artwork :show="covers[r.show]" /></a>
        <div>
          <strong dir="auto">{{ r.title }}</strong>
          <small
            ><bdi>{{ r.name }}</bdi> · {{ languageName(r.language) }}</small
          >
          <p v-if="r.summary.lead" dir="auto">{{ r.summary.lead }}</p>
          <button
            v-for="place in r.places"
            :key="place.at"
            class="inside-place"
            :aria-label="t('playFrom', { time: clock(place.at) })"
            :disabled="!covers[r.show]"
            @click="emit('play', covers[r.show], r, place.at)"
          >
            <span><Play fill="currentColor" />{{ clock(place.at) }}</span><q dir="auto">{{ place.text }}</q>
          </button>
        </div>
      </article>
      <p v-if="!results.length" class="empty">{{ t('insideEmpty') }}</p>
    </template>
    <p v-if="ready" class="muted">
      {{ t('insideNote', { episodes: num(status.episodes), shows: num(status.shows) }) }} {{ t('insidePrivacy') }}
    </p>
    <p v-else class="empty">{{ t('insideFail') }}</p>
  </section>
</template>
