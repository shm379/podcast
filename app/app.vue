<script setup>
import {
  Home,
  LayoutGrid,
  ListMusic,
  Library,
  Heart,
  Clock3,
  Sun,
  Moon,
  Search,
  Play,
  Pause,
  Headphones,
  Send,
  Plus,
  Check,
  ExternalLink,
  LoaderCircle,
  RotateCcw,
  RotateCw,
  ChevronRight,
  ChevronLeft,
  X,
  SkipForward,
  SkipBack,
  Bookmark,
  Mic2,
  Sparkles,
  AudioLines,
  Compass,
  Globe2,
  Captions,
  PictureInPicture2,
  Speech,
  ChevronUp,
  ChevronDown,
  ScanSearch,
} from 'lucide-vue-next'
import { featured, genres, genreName, lists, listsFor, listTitle, byList, normalize, topicList } from '../shared/lists.mjs'
import { interfaceLanguages } from '../shared/interface.mjs'
import { orderEpisodes } from '../shared/episodes.mjs'
import { popularLanguages } from '../shared/languages.mjs'
const { lang, choose, rtl, t, num, digits, languageName, marketName, sortedLanguages } = useLanguage()
const {
  light,
  follows,
  saved,
  recent,
  follow,
  bookmark,
  track,
  playing,
  waiting,
  failed,
  audio,
  play,
  toggle,
  step,
  seek,
  onTime,
  onEnd,
  speed,
  episodeOrder,
  changeSpeed,
  position,
  length,
  queue,
  idx,
  closePlayer,
  record,
} = useLibrary()
const nav = computed(() => [
  ['', t('home'), Home],
  ['world', t('world'), Globe2],
  ['genres', t('genres'), LayoutGrid],
  ['lists', t('lists'), ListMusic],
  ['library', t('library'), Library],
])
const personal = computed(() => [
  ['following', t('following'), Heart],
  ['saved', t('saved'), Bookmark],
  ['history', t('history'), Clock3],
])
const home = shallowRef(),
  failedHome = ref(false),
  hero = ref(0),
  searchInput = ref()
const persian = computed(() => lang.value === 'fa')
const shelf = (ids) => ids.map((id) => home.value?.items.find((s) => s.id === id)).filter(Boolean)
// Persian has its own editorial picks. Other languages open with the top of their charts.
const picks = computed(() =>
  persian.value
    ? featured
    : shelf(home.value?.picks || []).map((s) => ({
        id: s.id,
        title: s.title.split(/\s[|–—-]\s|:\s|\swith\s/)[0],
        by: s.author,
        desc: t('heroText'),
        cover: s.cover,
      })),
)
const feature = computed(() => picks.value[hero.value % (picks.value.length || 1)])
const popular = computed(() =>
  persian.value ? shelf(lists[0].ids.slice(0, 6)) : shelf(home.value?.popular || []).slice(0, 6),
)
const globalPicks = computed(() =>
  shelf(byList('worldwide').ids)
    .filter((s) => s.language !== lang.value)
    .slice(0, 6),
)
const collections = computed(() => listsFor(lang.value))
const playlists = computed(() => (home.value?.playlists || []).map((l) => ({ ...topicList(l.slug), ...l })))
// The newest episode of each podcast in one language that has been written down, as one playlist.
const { ready: insideReady, inScope, toggleScope } = useInsights()
const mix = shallowRef([])
async function loadMix() {
  const code = lang.value
  const spoken = (route.value === 'mix' && param.value) || lang.value
  if (!insideReady.value || !['', 'mix'].includes(route.value)) return
  try {
    const { episodes } = await library('recent', { lang: code, spoken })
    const shows = episodes.length ? await api('saved?ids=' + episodes.map((e) => e.show).join(',')) : []
    if (spoken !== ((route.value === 'mix' && param.value) || lang.value)) return
    mix.value = episodes
      .map((episode) => ({ episode: { ...episode, show: undefined }, show: shows.find((s) => s.id === episode.show) }))
      .filter((row) => row.show)
  } catch {
    mix.value = []
  }
}
function playMix(row) {
  const all = mix.value.map(({ show, episode }) => ({ ...episode, show }))
  const { show, episode } = row || mix.value[0]
  if (track.value?.episode.audio !== episode.audio) return play(show, episode, all)
  // It is playing already, started from somewhere else: now the rest of the playlist follows it.
  queue.value = all
  if (row || audio.value.paused) toggle()
}
const ask = (question) => go('inside/' + escapePart(question.trim()))
function playAt(show, episode, at) {
  if (track.value?.episode.audio !== episode.audio) play(show, { ...episode, show: undefined })
  else if (audio.value.paused) toggle()
  seek(at)
}
const strip = computed(() => [...new Set([lang.value, ...popularLanguages, 'fa'])])
const worldLanguage = ref(''),
  market = ref(''),
  worldGenre = ref('')
const browse = computed(() => ['world', 'search', 'genre'].includes(route.value))
const languages = computed(() => sortedLanguages(home.value?.languages))
const markets = computed(() =>
  Object.keys(home.value?.markets || {}).sort((a, b) => marketName(a).localeCompare(marketName(b), lang.value)),
)
const captions = ref(false),
  captionPanel = ref(),
  captionWindow = ref(),
  floating = ref(false)
watch(
  () => track.value?.episode.audio,
  () => {
    captions.value = false
  },
)
// The original stays audible under the dubbing voice. iPhones ignore the volume, so it is muted there.
const voice = computed(() => captionPanel.value?.voice)
const { speaking, under } = useVoiceSpeaking()
watch([speaking, under], () => {
  if (!audio.value) return
  audio.value.volume = speaking.value ? under.value : 1
  audio.value.muted = speaking.value && audio.value.volume > 0.65
})
const route = ref(''),
  param = ref(''),
  query = ref(''),
  sort = ref('popular'),
  subquery = ref('')
const loading = ref(false),
  error = ref(''),
  moreError = ref(false),
  page = ref(0),
  results = shallowRef([]),
  total = ref(0),
  detail = shallowRef(),
  expanding = ref(false)
const activeList = computed(() => byList(param.value))
const activeTopic = computed(() => topicList(param.value))
const genreKeys = Object.keys(genres)
const title = computed(
  () =>
    ({
      world: t('worldTitle'),
      genres: t('genres'),
      lists: t('listsTitle'),
      genre: genreName(param.value, lang.value),
      list: activeTopic.value
        ? genreName(activeTopic.value.genre, lang.value) + ' · ' + languageName(activeTopic.value.language)
        : activeList.value && listTitle(activeList.value, lang.value),
      inside: t('insideTitle'),
      mix: t('mixTitle', { language: languageName(param.value || lang.value) }),
      search: query.value ? t('results') : t('allPodcasts'),
      library: t('library'),
      saved: t('saved'),
      history: t('historyTitle'),
      following: t('following'),
      show: detail.value?.show.title,
      privacy: t('privacy'),
    })[route.value] || 'NabuCast',
)
const { find: findInsight } = useInsights()
const hasInsight = computed(() => detail.value?.episodes.some((e) => findInsight(detail.value.show, e)))
function insideShow() {
  const { id, title: name } = detail.value.show
  if (!inScope(id)) toggleScope({ id, kind: 'show', name })
  go('inside')
}
const ordered = computed(() => orderEpisodes(detail.value?.episodes || [], episodeOrder.value))
const filtered = computed(() =>
  ordered.value.filter((e) => normalize(e.title).includes(normalize(subquery.value))),
)
// The saved snapshot holds only recent episodes: never offer its first one as the oldest.
const awaitingOldest = computed(() => expanding.value && episodeOrder.value === 'oldest')
const episodeStep = 100,
  episodeLimit = ref(episodeStep)
watch([episodeOrder, subquery, () => detail.value?.show.id], () => {
  episodeLimit.value = episodeStep
})
// Next and previous follow the order on screen.
watch(episodeOrder, (order) => {
  if (track.value && track.value.show.id === detail.value?.show.id)
    queue.value = orderEpisodes(queue.value, order)
})
const libraryRows = computed(() => (route.value === 'saved' ? saved.value : recent.value))
const isPlaying = (episode) => playing.value && episode.audio === track.value?.episode.audio
const marked = (episode) => saved.value.some((s) => s.episode.audio === episode.audio)
const escapePart = (s) => encodeURIComponent(new TextDecoder().decode(new TextEncoder().encode(s)))
const go = (path) => (location.hash = '#/' + path)
const clock = (seconds) =>
  digits(
    new Date(Math.min(86399, Math.max(0, seconds || 0)) * 1000)
      .toISOString()
      .slice(seconds >= 3600 ? 11 : 14, 19),
  )
const focus = () => searchInput.value?.focus()
const homeUrl = 'https://t.me/NabuCastBot'
// Shows in other languages whose publishers let the browser read the audio, so captions work.
// They speak clearly and are not news: a wrong word in a machine translation must do no harm here.
const translatedPicks = computed(() =>
  shelf([3440558, 980370, 95585, 634274, 4059359])
    .filter((s) => s.language !== lang.value)
    .slice(0, 3),
)
// On a phone the player is one row until the listener opens it.
const wide = ref(false),
  inTelegram = ref(false)
const played = computed(() => (length.value ? Math.min(100, (position.value / length.value) * 100) : 0))
const tap = () => tg?.HapticFeedback?.impactOccurred?.('light')
const playBusy = ref(null)
let revision = 0,
  timer,
  tg
async function api(path) {
  const response = await fetch('/api/' + path)
  if (!response.ok) throw new Error('request failed')
  return response.json()
}
async function init() {
  failedHome.value = false
  try {
    const code = lang.value
    const data = await api('home?lang=' + code)
    if (code === lang.value) home.value = data
  } catch {
    failedHome.value = true
  }
}
async function latest(id) {
  if (playBusy.value) return
  playBusy.value = id
  const version = revision
  try {
    const data = await api('shows/' + id + '?recent=1')
    if (version !== revision) return
    if (data.episodes.length) play(data.show, data.episodes[0], data.episodes)
    else go('show/' + id)
  } catch {
    if (version === revision) go('show/' + id)
  } finally {
    playBusy.value = null
  }
}
async function refresh(more = false) {
  const token = ++revision
  error.value = ''
  moreError.value = false
  if (!more) {
    results.value = []
    detail.value = undefined
    page.value = total.value = 0
    expanding.value = false
  }
  loading.value = true
  try {
    if (route.value === 'list' || browse.value) {
      const params = new URLSearchParams({ page: more ? page.value + 1 : 0, sort: sort.value })
      if (route.value === 'search') params.set('prefer', lang.value)
      if (route.value === 'world') params.set('scope', 'world')
      else params.set(route.value === 'search' ? 'query' : route.value, param.value)
      if (browse.value) {
        if (worldLanguage.value) params.set('language', worldLanguage.value)
        if (market.value) params.set('market', market.value)
        if (worldGenre.value && route.value !== 'genre') params.set('genre', worldGenre.value)
      }
      const data = await api('search?' + params)
      if (revision !== token) return
      total.value = data.total
      results.value = [...results.value, ...data.items]
      if (more) page.value++
    } else if (route.value === 'show') {
      if (!/^\d+$/.test(param.value)) throw new Error()
      const path = 'shows/' + param.value
      const data = await api(path + '?recent=1')
      if (revision !== token) return
      detail.value = data
      if (data.snapshot) {
        expanding.value = true
        api(path)
          .then((fresh) => {
            if (token === revision && fresh.episodes.length) detail.value = fresh
          })
          .catch(() => {})
          .finally(() => {
            if (token === revision) expanding.value = false
          })
      }
    } else if (['following', 'library'].includes(route.value) && follows.value.length) {
      const start = more ? results.value.length : 0
      const data = await api('saved?ids=' + follows.value.slice(start, start + 150).join(','))
      if (revision === token) {
        results.value = [...results.value, ...data]
        total.value = data.length === 150 ? follows.value.length : results.value.length
      }
    }
  } catch {
    if (token === revision) {
      if (more) moreError.value = true
      else error.value = t('requestFailed')
    }
  } finally {
    if (token === revision) loading.value = false
  }
}
function navigate() {
  clearTimeout(timer)
  const parts = location.hash.replace(/^#\/?/, '').split('/')
  route.value = parts[0]
  try {
    param.value = decodeURIComponent(parts.slice(1).join('/')).slice(0, 100)
  } catch {
    param.value = ''
  }
  query.value = route.value === 'search' ? param.value : ''
  // A topic opens with shows in the listener's language. The Persian directory lists its own first.
  worldLanguage.value =
    route.value === 'world' ? param.value : route.value === 'genre' && !persian.value ? lang.value : ''
  worldGenre.value = ''
  market.value = ''
  subquery.value = ''
  loadMix()
  sort.value = 'popular'
  window.scrollTo(0, 0)
  if (route.value) tg?.BackButton?.show()
  else tg?.BackButton?.hide()
  refresh()
}
function clearFilters() {
  market.value = worldGenre.value = worldLanguage.value = ''
  sort.value = 'popular'
  refresh()
}
function filterLanguage(code) {
  worldLanguage.value = code === worldLanguage.value ? '' : code
  refresh()
}
function resetSearch() {
  query.value = ''
  search(true)
  focus()
}
function onPlaying() {
  playing.value = true
  waiting.value = false
  record()
}
function onPause() {
  playing.value = false
  waiting.value = false
}
function onError() {
  failed.value = true
  waiting.value = false
  playing.value = false
}
function search(now = false) {
  clearTimeout(timer)
  const run = () => go('search/' + escapePart(query.value.trim()))
  if (now) {
    run()
    searchInput.value.blur()
  } else timer = setTimeout(run, 320)
}
function keydown(e) {
  if (captions.value) return
  if (e.key === '/' && !['INPUT', 'TEXTAREA'].includes(e.target.tagName)) {
    e.preventDefault()
    focus()
  }
  if (e.key === 'Escape') searchInput.value.blur()
}
function back() {
  if (captions.value) {
    captions.value = false
    return
  }
  if (history.state?.nabucast) history.back()
  else go('')
}
function onHash() {
  history.replaceState({ ...history.state, nabucast: true }, '')
  navigate()
}
function theme() {
  if (!tg?.isVersionAtLeast?.('6.1')) return
  const color = light.value ? '#faf9f8' : '#101014'
  tg.setHeaderColor(tg.isVersionAtLeast('6.9') ? color : 'bg_color')
  tg.setBackgroundColor(color)
}
watch(light, theme)
watch(insideReady, loadMix)
watch(lang, () => {
  hero.value = 0
  init()
  navigate()
})
watch(captions, (opened) => {
  if (opened || route.value) tg?.BackButton?.show()
  else tg?.BackButton?.hide()
})
watch([title, lang], ([v]) => {
  document.title = v === 'NabuCast' ? v + ' | ' + t('siteTitle') : v + ' | NabuCast'
})
onMounted(() => {
  // Telegram appends launch data to the fragment. Parse it first, then
  // use only our own route, never the user's initData in history or requests.
  tg = window.Telegram?.WebApp
  const open = new URL(location.href).searchParams.get('open')
  if (open !== null || location.hash.includes('tgWebApp')) {
    const [section, ...rest] = (open || '').split('/')
    const path = ['show', 'list', 'genre', 'lists', 'genres', 'world', 'library', 'search', 'privacy', 'inside', 'mix'].includes(section)
      ? section + '/' + escapePart(rest.join('/').slice(0, 100))
      : ''
    history.replaceState({}, '', location.pathname + '#/' + path)
  }
  if (tg?.platform === 'unknown' || !tg?.isVersionAtLeast?.('6.1')) tg = undefined
  inTelegram.value = !!tg
  // A first visit from Telegram starts in the theme of the Telegram app.
  let chosen
  try {
    chosen = localStorage.getItem('mojcast:light')
  } catch {}
  if (tg?.colorScheme && chosen === null) light.value = tg.colorScheme === 'light'
  tg?.ready()
  tg?.expand()
  // Dragging the timeline must not pull the app down.
  if (tg?.isVersionAtLeast('7.7')) tg.disableVerticalSwipes()
  tg?.BackButton?.onClick(back)
  theme()
  window.addEventListener('hashchange', onHash)
  window.addEventListener('keydown', keydown)
  navigate()
  init()
})
onBeforeUnmount(() => {
  clearTimeout(timer)
  tg?.BackButton?.offClick(back)
  window.removeEventListener('hashchange', onHash)
  window.removeEventListener('keydown', keydown)
})
</script>
<template>
  <div :class="['shell', { light, hasPlayer: track, widePlayer: wide }]">
    <aside>
      <a class="brand" href="#/"
        ><img src="/mark.svg" alt="" /><bdi dir="ltr">Nabu<span>Cast</span></bdi></a
      >
      <nav>
        <a
          v-for="[slug, name, icon] in nav"
          :key="slug"
          :class="{
            active:
              route === slug ||
              route + 's' === slug ||
              (slug === 'library' && personal.some((p) => p[0] === route)),
          }"
          :href="'#/' + slug"
          ><component :is="icon" />{{ name }}</a
        >
      </nav>
      <div class="side-group">
        <h3>{{ t('personal') }}</h3>
        <a
          v-for="[slug, name, icon] in personal"
          :key="slug"
          :class="{ active: route === slug }"
          :href="'#/' + slug"
          ><component :is="icon" />{{ name }}</a
        >
      </div>
      <div class="side-group shortcuts">
        <h3>{{ t('quick') }}</h3>
        <a v-for="l in collections.slice(1, 4)" :key="l.slug" :href="'#/list/' + l.slug" :class="l.color"
          ><i />{{ listTitle(l, lang) }}</a
        >
      </div>
      <a v-if="!inTelegram" class="telegram" :href="homeUrl" target="_blank" rel="noopener"><Send />{{ t('bot') }}</a>
    </aside>
    <main>
      <header>
        <a class="brand" href="#/"
          ><img src="/mark.svg" alt="" /><bdi dir="ltr">Nabu<span>Cast</span></bdi></a
        >
        <form class="search" @submit.prevent="search(true)">
          <Search />
          <input
            v-model="query"
            ref="searchInput"
            type="text"
            inputmode="search"
            :aria-label="t('search')"
            :placeholder="t('search') + '…'"
            maxlength="100"
            @input="search()"
          />
          <button v-if="query" type="button" :aria-label="t('clear')" @click="resetSearch">
            <X /></button
          ><kbd v-else>/</kbd>
        </form>
        <div class="actions">
          <label class="language">
            <Globe2 /><span aria-hidden="true">{{ lang.toUpperCase() }}</span>
            <select :value="lang" :aria-label="t('language')" @change="choose($event.target.value)">
              <option v-for="(name, code) in interfaceLanguages" :key="code" :value="code">{{ name }}</option>
            </select>
          </label>
          <button class="icon" :aria-label="t('theme')" @click="light = !light">
            <component :is="light ? Moon : Sun" />
          </button>
          <a class="round" href="#/saved" :aria-label="t('saved')"><Bookmark /></a>
          <a v-if="!inTelegram" :href="homeUrl" class="mobile-telegram" target="_blank" rel="noopener" :aria-label="t('bot')"
            ><Send
          /></a>
        </div>
      </header>
      <template v-if="!route">
        <section v-if="feature" class="hero" :class="{ long: feature.title.length > 16 }">
          <img
            :key="hero"
            :src="hero === 0 ? '/images/sunset.webp' : feature.cover || '/thumbs/' + feature.id + '.webp'"
            alt=""
            :class="{ alternate: hero !== 0 }"
            fetchpriority="high"
          />
          <div class="feature">
            <div class="pick"><Sparkles />{{ t('pick') }}</div>
            <h1>
              <a :href="'#/show/' + feature.id">{{ feature.title }}</a>
            </h1>
            <div class="byline"><Mic2 />{{ feature.by }}</div>
            <p>{{ feature.desc }}</p>
            <div class="buttons">
              <button class="primary" :disabled="!!playBusy" @click="latest(feature.id)">
                <LoaderCircle v-if="playBusy === feature.id" class="spin" /><Play
                  v-else
                  fill="currentColor"
                />{{ t('playLatest') }}
              </button>
              <button
                class="round"
                :aria-pressed="follows.includes(feature.id)"
                :aria-label="follows.includes(feature.id) ? t('unfollow') : t('follow')"
                @click="follow(feature.id)"
              >
                <Check v-if="follows.includes(feature.id)" /><Plus v-else />
              </button>
            </div>
          </div>
          <div class="slider">
            <button :aria-label="t('prevPick')" @click="hero = (hero + 2) % 3">
              <component :is="rtl ? ChevronRight : ChevronLeft" />
            </button>
            <button
              v-for="(f, i) in picks"
              :key="i"
              class="dot"
              :aria-label="f.title"
              :class="{ on: i === hero }"
              @click="hero = i"
            />
            <button :aria-label="t('nextPick')" @click="hero = (hero + 1) % 3">
              <component :is="rtl ? ChevronLeft : ChevronRight" />
            </button>
          </div>
        </section>
        <div v-else class="hero waiting" />
        <div class="world-strip" v-if="home">
          <a class="world-lead" href="#/world"><Globe2 />{{ t('exploreWorld') }}</a>
          <a v-for="code in strip.slice(0, 8)" :key="code" :href="'#/world/' + code">{{
            languageName(code)
          }}</a>
          <a href="#/world">{{ t('allLanguages') }}</a>
        </div>
        <section v-if="translatedPicks.length" class="translated">
          <div>
            <h2><Captions />{{ t('captionsTitle') }}</h2>
            <p>{{ t('captionsText') }}</p>
          </div>
          <div class="try">
            <button v-for="s in translatedPicks" :key="s.id" :disabled="!!playBusy" @click="latest(s.id)">
              <LoaderCircle v-if="playBusy === s.id" class="spin" /><Play v-else fill="currentColor" />
              <span>{{ languageName(s.language) }}<small dir="auto">{{ s.title.split(':')[0] }}</small></span>
            </button>
          </div>
        </section>
        <section v-if="insideReady" class="translated inside-card">
          <div>
            <h2><ScanSearch />{{ t('insideTitle') }}</h2>
            <p>{{ t('insideText') }}</p>
          </div>
          <form class="search" @submit.prevent="ask($event.target.elements.question.value)">
            <input
              name="question"
              type="text"
              inputmode="search"
              minlength="2"
              maxlength="100"
              required
              dir="auto"
              :aria-label="t('insideTitle')"
              :placeholder="t('insidePlaceholder')"
            />
            <button class="primary">{{ t('insideGo') }}</button>
          </form>
        </section>
        <section v-if="recent.length" class="resume">
          <div class="section-title">
            <h2>{{ t('resume') }}</h2>
            <a href="#/history">{{ t('history') }}</a>
          </div>
          <EpisodeRow
            v-for="r in recent.slice(0, 1)"
            :key="r.episode.audio"
            v-bind="r"
            with-cover
            :is-playing="isPlaying(r.episode)"
            :starred="marked(r.episode)"
            @play="play(r.show, r.episode)"
            @save="bookmark(r.show, r.episode)"
          />
        </section>
        <div class="section-title">
          <h2>{{ t('popular') }}</h2>
          <a :href="persian ? '#/list/popular' : '#/world/' + lang">{{ t('seeAll') }}</a>
        </div>
        <Shows v-if="home" :items="popular" class="featured-shows" @play="latest" />
        <div v-else-if="failedHome" class="empty">
          {{ t('loadFailed') }}<button @click="init">{{ t('retry') }}</button>
        </div>
        <div v-else class="shows skeleton"><span v-for="n in 6" :key="n" /></div>
        <template v-if="mix.length > 2">
          <div class="section-title">
            <h2>{{ t('mixTitle', { language: languageName(lang) }) }}</h2>
            <a :href="'#/mix/' + lang">{{ t('seeAll') }}</a>
          </div>
          <EpisodeRow
            v-for="r in mix.slice(0, 3)"
            :key="r.episode.audio"
            v-bind="r"
            with-cover
            :is-playing="isPlaying(r.episode)"
            :starred="marked(r.episode)"
            @play="playMix(r)"
            @save="bookmark(r.show, r.episode)"
          />
        </template>
        <template v-if="playlists.length">
          <div class="section-title">
            <h2>{{ t('playlists', { language: languageName(lang) }) }}</h2>
            <a href="#/lists">{{ t('seeAll') }}</a>
          </div>
          <Collections :items="playlists.slice(0, 8)" />
        </template>
        <template v-if="home">
          <div class="section-title">
            <h2>{{ t('worldPicks') }}</h2>
            <a href="#/world">{{ t('browseLanguages', { n: num(languages.length) }) }}</a>
          </div>
          <Shows :items="globalPicks" class="featured-shows" @play="latest" />
          <Collections class="world-lists" :items="persian ? lists.slice(16, 20) : collections" />
        </template>
        <template v-if="persian">
          <div class="section-title">
            <h2>{{ t('moods') }}</h2>
            <a href="#/lists">{{ t('allLists') }}</a>
          </div>
          <Collections :items="lists.slice(1, 9)" />
        </template>
        <div class="section-title">
          <h2>{{ t('topics') }}</h2>
          <a href="#/genres">{{ t('allTopics') }}</a>
        </div>
      </template>
      <div v-else-if="route !== 'show'" class="page-title">
        <div>
          <h1>{{ title }}</h1>
          <small v-if="route === 'mix'">{{ t('mixText') }}</small>
          <small v-else-if="route === 'list' && activeTopic && !loading">{{ t('podcasts', { n: num(total) }) }}</small>
          <small v-else-if="route === 'list' && activeList">{{ t('picked', { n: num(activeList.ids.length) }) }}</small>
          <small v-else-if="browse && !loading">{{ t('podcasts', { n: num(total) }) }}</small>
        </div>
 <button v-if="route === 'mix' && mix.length" class="primary" @click="playMix()">
          <Play fill="currentColor" />{{ t('playAll') }}
        </button>
        <div v-if="browse" class="sort">
          <select v-model="sort" :aria-label="t('sort')" @change="refresh()">
            <option value="popular">{{ t('suggested') }}</option>
            <option value="latest">{{ t('newest') }}</option>
            <option value="longest">{{ t('mostEpisodes') }}</option>
          </select>
        </div>
      </div>
      <section v-if="browse && home" class="discovery" :aria-label="t('filters')">
        <div class="filters">
          <div class="sort">
            <select v-model="worldLanguage" :aria-label="t('podcastLanguage')" @change="refresh()">
              <option value="">{{ route === 'world' ? t('international') : t('allLanguages') }}</option>
              <option v-for="code in languages" :key="code" :value="code">
                {{ languageName(code, true) }} ({{ num(home.languages[code]) }})
              </option>
            </select>
          </div>
          <div class="sort">
            <select v-model="market" :aria-label="t('countryChart')" @change="refresh()">
              <option value="">{{ t('allCountries') }}</option>
              <option v-for="code in markets" :key="code" :value="code">
                {{ marketName(code) }} ({{ num(home.markets[code]) }})
              </option>
            </select>
          </div>
          <div v-if="route !== 'genre'" class="sort">
            <select v-model="worldGenre" :aria-label="t('topic')" @change="refresh()">
              <option value="">{{ t('everyTopic') }}</option>
              <option v-for="code in genreKeys" :value="code" :key="code">{{ genreName(code, lang) }}</option>
            </select>
          </div>
          <button v-if="worldLanguage || market || worldGenre" class="clear-filters" @click="clearFilters">
            <X />{{ t('clear') }}
          </button>
        </div>
        <div v-if="route === 'world'" class="world-strip">
          <button
            v-for="code in strip"
            type="button"
            :key="code"
            :aria-pressed="worldLanguage === code"
            @click="filterLanguage(code)"
          >
            {{ languageName(code) }}
          </button>
        </div>
        <p v-if="market || route === 'world'" class="muted">
          {{
            market
              ? t('rankNote', { country: marketName(market) })
              : t('worldNote')
          }}
        </p>
      </section>
      <div v-if="error" class="empty">{{ error }}<button @click="refresh()">{{ t('retry') }}</button></div>
      <div v-else-if="loading && !results.length" class="empty">
        <LoaderCircle class="spin" />{{ t('loading') }}
      </div>
      <template v-else-if="route === 'genres' || !route">
        <div class="genres">
          <a
            v-for="(slug, i) in genreKeys.slice(0, route ? undefined : 8)"
            :key="slug"
            :href="'#/genre/' + slug"
            :style="{ '--shade': (i * 43 + 12) % 360 }"
            ><AudioLines />{{ genreName(slug, lang) }}<small v-if="home">{{ num(home.counts[slug]) }}</small></a
          >
        </div>
        <a href="#/search/" class="more"
          >{{ t('browseAll') }} <span v-if="home">({{ num(home.total) }})</span></a
        >
      </template>
      <template v-else-if="route === 'lists'">
        <Collections :items="collections" />
        <div class="section-title">
          <h2>{{ t('playlists', { language: languageName(lang) }) }}</h2>
          <a v-if="insideReady" :href="'#/mix/' + lang">{{ t('mixTitle', { language: languageName(lang) }) }}</a>
        </div>
        <Collections :items="playlists" />
      </template>
      <InsideSearch v-else-if="route === 'inside'" :question="param" @ask="ask" @play="playAt" />
      <template v-else-if="route === 'mix'">
        <EpisodeRow
          v-for="r in mix"
          :key="r.episode.audio"
          v-bind="r"
          with-cover
          :is-playing="isPlaying(r.episode)"
          :starred="marked(r.episode)"
          @play="playMix(r)"
          @save="bookmark(r.show, r.episode)"
        />
        <p v-if="!mix.length" class="empty">{{ t('nothing') }}</p>
      </template>
      <section v-else-if="route === 'privacy'" class="prose">
        <h2>{{ t('siteHead') }}</h2>
        <p>
          {{ t('sitePrivacy') }}
        </p>
        <p>{{ t('insideTitle') }}: {{ t('insidePrivacy') }}</p>
        <h2>{{ t('botHead') }}</h2>
        <p>
          {{ t('botPrivacy') }}
        </p>
      </section>
      <template v-else-if="route === 'show' && detail">
        <section class="info">
          <Artwork :show="detail.show" />
          <div>
            <a :href="'#/genre/' + detail.show.genre">{{ genreName(detail.show.genre, lang) }}</a>
            <h1 dir="auto">{{ detail.show.title }}</h1>
            <p>
              <bdi>{{ detail.show.author }}</bdi> ·
              <a :href="'#/world/' + (detail.show.language || 'fa')">{{
                languageName(detail.show.language || 'fa')
              }}</a>
              · {{ t('episodes', { n: num(detail.show.count) }) }}
              <b v-if="detail.show.explicit" class="explicit">{{ t('adult') }}</b>
            </p>
            <div class="buttons">
              <button class="primary" @click="follow(detail.show.id)">
                <Check v-if="follows.includes(detail.show.id)" /><Plus v-else />{{
                  follows.includes(detail.show.id) ? t('followingShow') : t('follow')
                }}
              </button>
              <button
                v-if="insideReady && hasInsight"
                :aria-pressed="inScope(detail.show.id)"
                @click="insideShow"
              >
                <ScanSearch />{{ t('inShow') }}
              </button>
              <a :href="detail.show.link" target="_blank" rel="noopener noreferrer"
                ><ExternalLink />{{ t('showPage') }}</a
              >
            </div>
          </div>
        </section>
        <template v-if="detail.episodes.length">
          <p class="caption-hint">
            <Captions />{{ t('captionHint') }}
          </p>
          <div class="section-title episode-tools">
            <h2>{{ t('episodesTitle') }}</h2>
            <LoaderCircle v-if="expanding && !awaitingOldest" class="spin" />
            <div class="sort">
              <select v-model="episodeOrder" :aria-label="t('episodeOrder')">
                <option value="oldest">{{ t('oldestFirst') }}</option>
                <option value="newest">{{ t('newestFirst') }}</option>
              </select>
            </div>
            <input
              v-model="subquery"
              class="filter"
              :placeholder="t('searchEpisodes')"
              :aria-label="t('searchEpisodes')"
            />
          </div>
          <p v-if="!expanding && !detail.complete" class="muted">
            {{ t('partial', { n: num(detail.episodes.length) }) }}
          </p>
          <div v-if="awaitingOldest" class="empty">
            <LoaderCircle class="spin" />{{ t('loadingAll') }}
          </div>
          <EpisodeRow
            v-for="ep in awaitingOldest ? [] : filtered.slice(0, episodeLimit)"
            :key="ep.audio"
            :episode="ep"
            :show="detail.show"
            :is-playing="isPlaying(ep)"
            :starred="marked(ep)"
            @play="play(detail.show, ep, filtered)"
            @save="bookmark(detail.show, ep)"
          />
          <button
            v-if="!awaitingOldest && filtered.length > episodeLimit"
            class="more"
            @click="episodeLimit += episodeStep"
          >
            {{ t('more') }}
          </button>
          <p v-if="!awaitingOldest && !filtered.length" class="empty">{{ t('noEpisode') }}</p>
        </template>
        <div v-else class="empty">
          {{
            detail.show.genre === 'music'
              ? t('musicNote')
              : t('noDirect')
          }}<a :href="detail.show.link" target="_blank" rel="noopener noreferrer">{{ t('goShowPage') }}</a>
        </div>
      </template>
      <template v-else-if="['saved', 'history'].includes(route)">
        <EpisodeRow
          v-for="r in libraryRows"
          :key="r.episode.audio"
          v-bind="r"
          with-cover
          :starred="marked(r.episode)"
          :is-playing="isPlaying(r.episode)"
          @play="play(r.show, r.episode)"
          @save="bookmark(r.show, r.episode)"
        />
        <div v-if="!libraryRows.length" class="empty">
          <Headphones />{{
            route === 'saved' ? t('savedEmpty') : t('historyEmpty')
          }}<a href="#/lists">{{ t('discover') }}</a>
        </div>
      </template>
      <template v-else>
        <div v-if="route === 'library'" class="tabs">
          <a v-for="[slug, name, icon] in personal" :key="slug" :href="'#/' + slug"
            ><component :is="icon" />{{ name }}</a
          >
        </div>
        <h2 v-if="route === 'library'">{{ t('followedTitle') }}</h2>
        <Shows v-if="results.length" :items="results" @play="latest" />
        <div v-else class="empty">
          <Compass />{{
            ['following', 'library'].includes(route)
              ? t('followingEmpty')
              : t('nothing')
          }}<a href="#/genres">{{ t('browseTopics') }}</a>
        </div>
        <button v-if="results.length < total" class="more" :disabled="loading" @click="refresh(true)">
          {{ loading ? t('wait') : moreError ? t('retry') : t('more') }}
        </button>
        <p v-if="route === 'library'" class="muted">{{ t('localNote') }}</p>
      </template>
      <footer>
        <div class="creator-links">
          <a href="https://cast.nabuxai.com/app/" target="_blank" rel="noopener">{{ t('studio') }}</a>
          <span>·</span>
          <a href="https://cast.nabuxai.com/creators" target="_blank" rel="noopener">{{ t('creators') }}</a>
          <span>·</span>
          <a href="#/privacy">{{ t('privacy') }}</a>
        </div>
        NabuCast <span>·</span> {{ t('dataFrom') }}
        <a href="https://podcastindex.org/" target="_blank" rel="noopener">Podcast Index</a> {{ t('feeds') }}
      </footer>
    </main>
    <CaptionWindow
      v-if="track"
      ref="captionWindow"
      v-model:opened="floating"
      :title="track.episode.title"
      :episode="track.episode.audio"
      :text="captionPanel?.line?.text"
      :translation="captionPanel?.lineTranslation"
      :note="captionPanel?.idleNote"
      :playing="playing"
      :voice="voice"
      @toggle="toggle"
      @jump="seek(position + $event)"
    />
    <SubtitlePanel
      v-if="track"
      ref="captionPanel"
      :key="track.episode.audio"
      v-model:open="captions"
      :track="track"
      :playing="playing"
      :position="position"
      :duration="length"
      :speed="speed"
      @seek="seek"
      @toggle="toggle"
    />
    <audio
      ref="audio"
      preload="none"
      @playing="onPlaying"
      @pause="onPause"
      @waiting="waiting = true"
      @timeupdate="onTime"
      @durationchange="Number.isFinite(audio.duration) && (length = audio.duration)"
      @error="onError"
      @ended="onEnd"
    />
    <section
      v-if="track"
      :class="['player', { wide }]"
      :style="{ '--played': played + '%' }"
      :aria-label="t('player')"
    >
      <a :href="'#/show/' + track.show.id" class="now"
        ><Artwork :show="track.show" />
        <div>
          <strong dir="auto">{{ track.episode.title }}</strong><small>{{ track.show.title }}</small>
        </div></a
      >
      <div class="transport">
        <div class="controls" dir="ltr">
          <button :disabled="idx <= 0" :aria-label="t('prevEpisode')" @click="step(-1)"><SkipBack /></button>
          <button :aria-label="t('back15')" class="jump" @click="seek(position - 15)"><RotateCcw />{{ num(15) }}</button>
          <button class="main-play" :aria-label="playing ? t('pause') : t('play')" @click="(tap(), toggle())">
            <LoaderCircle v-if="waiting" class="spin" /><component
              :is="playing ? Pause : Play"
              v-else
              fill="currentColor"
            />
          </button>
          <button :aria-label="t('forward15')" class="jump" @click="seek(position + 15)"><RotateCw />{{ num(15) }}</button>
          <button :disabled="idx >= queue.length - 1" :aria-label="t('nextEpisode')" @click="step(1)">
            <SkipForward />
          </button>
        </div>
        <div v-if="failed" class="play-error" role="alert">
          {{ t('playFailed') }}
          <a :href="track.show.link" target="_blank" rel="noopener noreferrer">{{ t('listenThere') }}</a>
        </div>
        <div v-else class="timeline" dir="ltr">
          {{ clock(position)
          }}<input
            type="range"
            min="0"
            :max="length"
            :value="position"
            :aria-label="t('position')"
            @input="seek(+$event.target.value)"
          />{{ clock(length) }}
        </div>
      </div>
      <div class="extra">
        <button
          class="caption-button"
          @click="captions = !captions"
          :aria-pressed="captions"
          :title="t('captionsFull')"
          :aria-label="t('captionsFull')"
        >
          <Captions /><span>{{ t('captions') }}</span>
        </button>
        <button
          v-if="voice?.available"
          :aria-pressed="voice.on"
          :title="t('readAloud')"
          :aria-label="t('persianVoice')"
          @click="voice.toggle()"
        >
          <LoaderCircle v-if="voice.loading" class="spin" /><Speech v-else />
        </button>
        <input
          v-if="voice?.on"
          class="voice-level"
          type="range"
          min="0"
          max="2"
          step="0.05"
          :value="voice.loud"
          :title="t('voiceVolume')"
          :aria-label="t('voiceVolume')"
          @input="voice.setLoud(+$event.target.value)"
        />
        <button
          v-if="captionWindow?.kind"
          :aria-pressed="floating"
          :title="t('floating')"
          :aria-label="t('floatingCaptions')"
          @click="captionWindow.toggle()"
        >
          <PictureInPicture2 />
        </button>
        <button dir="ltr" :aria-label="t('speed')" @click="changeSpeed">{{ speed }}×</button
        ><button
          :aria-label="t('bookmark')"
          :aria-pressed="marked(track.episode)"
          @click="bookmark(track.show, track.episode)"
        >
          <Bookmark :fill="marked(track.episode) ? 'currentColor' : 'none'" /></button
        ><button :aria-label="t('closePlayer')" @click="closePlayer"><X /></button
        ><button
          class="widen"
          :aria-expanded="wide"
          :aria-label="wide ? t('collapse') : t('expand')"
          @click="wide = !wide"
        >
          <component :is="wide ? ChevronDown : ChevronUp" />
        </button>
      </div>
    </section>
  </div>
</template>
