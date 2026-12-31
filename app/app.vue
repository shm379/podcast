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
} from 'lucide-vue-next'
import { featured, genres, lists, byList, normalize, fa } from '../shared/lists.mjs'
import { orderEpisodes } from '../shared/episodes.mjs'
import { languageName, marketName, popularLanguages, sortedLanguages } from '../shared/languages.mjs'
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
const nav = [
  ['', 'خانه', Home],
  ['world', 'جهان', Globe2],
  ['genres', 'دسته‌بندی‌ها', LayoutGrid],
  ['lists', 'فهرست‌ها', ListMusic],
  ['library', 'کتابخانهٔ من', Library],
]
const personal = [
  ['following', 'دنبال‌شده‌ها', Heart],
  ['saved', 'نشان‌شده‌ها', Bookmark],
  ['history', 'تاریخچه', Clock3],
]
const home = shallowRef(),
  failedHome = ref(false),
  hero = ref(0),
  searchInput = ref()
const feature = computed(() => featured[hero.value])
const popular = computed(() =>
  lists[0].ids
    .slice(0, 6)
    .map((id) => home.value?.items.find((s) => s.id === id))
    .filter(Boolean),
)
const globalPicks = computed(() =>
  byList('worldwide')
    .ids.slice(0, 6)
    .map((id) => home.value?.items.find((s) => s.id === id))
    .filter(Boolean),
)
const worldLanguage = ref(''),
  market = ref(''),
  worldGenre = ref('')
const browse = computed(() => ['world', 'search', 'genre'].includes(route.value))
const languages = computed(() => sortedLanguages(home.value?.languages))
const markets = computed(() =>
  Object.keys(home.value?.markets || {}).sort((a, b) => marketName(a).localeCompare(marketName(b), 'fa')),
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
// The original stays audible under the Persian voice. iPhones ignore the volume, so it is muted there.
const voice = computed(() => captionPanel.value?.voice)
function duck(speaking) {
  if (!audio.value) return
  audio.value.volume = speaking ? 0.18 : 1
  audio.value.muted = speaking && audio.value.volume > 0.5
}
watch(useVoiceSpeaking(), duck)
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
const genreKeys = Object.keys(genres)
const title = computed(
  () =>
    ({
      world: 'پادکست‌های جهان',
      genres: 'دسته‌بندی‌ها',
      lists: 'فهرست‌های NabuCast',
      genre: genres[param.value],
      list: activeList.value?.title,
      search: query.value ? 'نتایج جست‌وجو' : 'همهٔ پادکست‌ها',
      library: 'کتابخانهٔ من',
      saved: 'نشان‌شده‌ها',
      history: 'تاریخچهٔ پخش',
      following: 'دنبال‌شده‌ها',
      show: detail.value?.show.title,
      privacy: 'حریم خصوصی',
    })[route.value] || 'NabuCast',
)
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
const clock = (t) =>
  new Date(Math.min(86399, Math.max(0, t || 0)) * 1000)
    .toISOString()
    .slice(t >= 3600 ? 11 : 14, 19)
    .replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d])
const focus = () => searchInput.value?.focus()
const homeUrl = 'https://t.me/NabuCastBot'
// Shows in other languages whose publishers let the browser read the audio, so captions work.
const translatedPicks = computed(() =>
  [731422, 980370, 95585].map((id) => home.value?.items.find((s) => s.id === id)).filter(Boolean),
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
    home.value = await api('home')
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
      else error.value = 'دریافت اطلاعات ممکن نشد. اتصال خود را بررسی کنید.'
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
  worldLanguage.value = route.value === 'world' ? param.value : ''
  worldGenre.value = ''
  market.value = ''
  subquery.value = ''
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
watch(captions, (opened) => {
  if (opened || route.value) tg?.BackButton?.show()
  else tg?.BackButton?.hide()
})
watch(title, (v) => {
  document.title = v === 'NabuCast' ? v + ' | پادکست‌های ایران و جهان' : v + ' | NabuCast'
})
onMounted(() => {
  // Telegram appends launch data to the fragment. Parse it first, then
  // use only our own route, never the user's initData in history or requests.
  tg = window.Telegram?.WebApp
  const open = new URL(location.href).searchParams.get('open')
  if (open !== null || location.hash.includes('tgWebApp')) {
    const [section, ...rest] = (open || '').split('/')
    const path = ['show', 'list', 'genre', 'lists', 'genres', 'world', 'library', 'search', 'privacy'].includes(section)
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
        <h3>شخصی</h3>
        <a
          v-for="[slug, name, icon] in personal"
          :key="slug"
          :class="{ active: route === slug }"
          :href="'#/' + slug"
          ><component :is="icon" />{{ name }}</a
        >
      </div>
      <div class="side-group shortcuts">
        <h3>دسترسی سریع</h3>
        <a v-for="l in lists.slice(1, 4)" :key="l.slug" :href="'#/list/' + l.slug" :class="l.color"
          ><i />{{ l.title }}</a
        >
      </div>
      <a v-if="!inTelegram" class="telegram" :href="homeUrl" target="_blank" rel="noopener"><Send />ربات تلگرام</a>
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
            aria-label="جست‌وجوی پادکست یا سازنده"
            placeholder="جست‌وجوی پادکست یا سازنده…"
            maxlength="100"
            @input="search()"
          />
          <button v-if="query" type="button" aria-label="پاک کردن" @click="resetSearch">
            <X /></button
          ><kbd v-else>/</kbd>
        </form>
        <div class="actions">
          <button class="icon" aria-label="تغییر پوسته" @click="light = !light">
            <component :is="light ? Moon : Sun" />
          </button>
          <a class="round" href="#/saved" aria-label="نشان‌شده‌ها"><Bookmark /></a>
          <a v-if="!inTelegram" :href="homeUrl" class="mobile-telegram" target="_blank" rel="noopener" aria-label="ربات تلگرام"
            ><Send
          /></a>
        </div>
      </header>
      <template v-if="!route">
        <section class="hero">
          <img
            :key="hero"
            :src="hero === 0 ? '/images/sunset.webp' : '/thumbs/' + feature.id + '.webp'"
            alt=""
            :class="{ alternate: hero !== 0 }"
            fetchpriority="high"
          />
          <div class="feature">
            <div class="pick"><Sparkles />انتخاب NabuCast</div>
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
                />پخش آخرین قسمت
              </button>
              <button
                class="round"
                :aria-pressed="follows.includes(feature.id)"
                :aria-label="follows.includes(feature.id) ? 'لغو دنبال کردن' : 'دنبال کردن'"
                @click="follow(feature.id)"
              >
                <Check v-if="follows.includes(feature.id)" /><Plus v-else />
              </button>
            </div>
          </div>
          <div class="slider">
            <button aria-label="انتخاب قبلی" @click="hero = (hero + 2) % 3"><ChevronRight /></button>
            <button
              v-for="(f, i) in featured"
              :key="i"
              class="dot"
              :aria-label="f.title"
              :class="{ on: i === hero }"
              @click="hero = i"
            />
            <button aria-label="انتخاب بعدی" @click="hero = (hero + 1) % 3"><ChevronLeft /></button>
          </div>
        </section>
        <div class="world-strip" v-if="home">
          <a class="world-lead" href="#/world"><Globe2 />کشف جهان</a>
          <a href="#/world/fa">فارسی</a>
          <a v-for="code in popularLanguages.slice(0, 7)" :key="code" :href="'#/world/' + code">{{
            languageName(code)
          }}</a>
          <a href="#/world">همهٔ زبان‌ها</a>
        </div>
        <section v-if="translatedPicks.length" class="translated">
          <div>
            <h2><Captions />پادکست خارجی، زیرنویس فارسی</h2>
            <p>متن هر جمله و ترجمهٔ فارسی‌اش هم‌زمان با صدا می‌آید و روی دستگاه خودتان ساخته می‌شود.</p>
          </div>
          <div class="try">
            <button v-for="s in translatedPicks" :key="s.id" :disabled="!!playBusy" @click="latest(s.id)">
              <LoaderCircle v-if="playBusy === s.id" class="spin" /><Play v-else fill="currentColor" />
              <span>{{ languageName(s.language) }}<small dir="auto">{{ s.title.split(':')[0] }}</small></span>
            </button>
          </div>
        </section>
        <section v-if="recent.length" class="resume">
          <div class="section-title">
            <h2>ادامهٔ شنیدن</h2>
            <a href="#/history">تاریخچه</a>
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
          <h2>محبوب‌های NabuCast</h2>
          <a href="#/list/popular">مشاهدهٔ همه</a>
        </div>
        <Shows v-if="home" :items="popular" class="featured-shows" @play="latest" />
        <div v-else-if="failedHome" class="empty">
          دریافت پادکست‌ها ممکن نشد.<button @click="init">تلاش دوباره</button>
        </div>
        <div v-else class="shows skeleton"><span v-for="n in 6" :key="n" /></div>
        <template v-if="home">
          <div class="section-title">
            <h2>شنیدنی‌های جهان</h2>
            <a href="#/world">کاوش در {{ fa(languages.length) }} زبان</a>
          </div>
          <Shows :items="globalPicks" class="featured-shows" @play="latest" />
          <Collections class="world-lists" :items="lists.slice(16, 20)" />
        </template>
        <div class="section-title">
          <h2>برای هر حال‌وهوا</h2>
          <a href="#/lists">همهٔ فهرست‌ها</a>
        </div>
        <Collections :items="lists.slice(1, 9)" />
        <div class="section-title">
          <h2>کاوش در موضوعات</h2>
          <a href="#/genres">همهٔ دسته‌ها</a>
        </div>
      </template>
      <div v-else-if="route !== 'show'" class="page-title">
        <div>
          <h1>{{ title }}</h1>
          <small v-if="route === 'list' && activeList">{{ fa(activeList.ids.length) }} پادکست منتخب</small>
          <small v-else-if="browse && !loading">{{ fa(total) }} پادکست</small>
        </div>
        <div v-if="browse" class="sort">
          <select v-model="sort" aria-label="مرتب‌سازی" @change="refresh()">
            <option value="popular">پیشنهادی</option>
            <option value="latest">جدیدترین</option>
            <option value="longest">بیشترین قسمت</option>
          </select>
        </div>
      </div>
      <section v-if="browse && home" class="discovery" aria-label="فیلتر پادکست">
        <div class="filters">
          <div class="sort">
            <select v-model="worldLanguage" aria-label="زبان پادکست" @change="refresh()">
              <option value="">{{ route === 'world' ? 'زبان‌های بین‌المللی' : 'همهٔ زبان‌ها' }}</option>
              <option v-for="code in languages" :key="code" :value="code">
                {{ languageName(code, true) }} ({{ fa(home.languages[code]) }})
              </option>
            </select>
          </div>
          <div class="sort">
            <select v-model="market" aria-label="جدول محبوبیت کشور" @change="refresh()">
              <option value="">همهٔ کشورها</option>
              <option v-for="code in markets" :key="code" :value="code">
                {{ marketName(code) }} ({{ fa(home.markets[code]) }})
              </option>
            </select>
          </div>
          <div v-if="route !== 'genre'" class="sort">
            <select v-model="worldGenre" aria-label="موضوع" @change="refresh()">
              <option value="">همهٔ موضوعات</option>
              <option v-for="(label, code) in genres" :value="code" :key="code">{{ label }}</option>
            </select>
          </div>
          <button v-if="worldLanguage || market || worldGenre" class="clear-filters" @click="clearFilters">
            <X />پاک کردن
          </button>
        </div>
        <div v-if="route === 'world'" class="world-strip">
          <button
            v-for="code in ['fa', ...popularLanguages]"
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
              ? 'رتبه در جدول پادکست‌های ' + marketName(market) + ' در Apple Podcasts، ۳۰ دسامبر ۲۰۲۶.'
              : 'منتخب جدول‌های Apple Podcasts و برنامه‌های Podcast Index. زبان هر برنامه بر اساس مشخصات ناشر است.'
          }}
        </p>
      </section>
      <div v-if="error" class="empty">{{ error }}<button @click="refresh()">تلاش دوباره</button></div>
      <div v-else-if="loading && !results.length" class="empty">
        <LoaderCircle class="spin" />در حال دریافت…
      </div>
      <template v-else-if="route === 'genres' || !route">
        <div class="genres">
          <a
            v-for="(slug, i) in genreKeys.slice(0, route ? undefined : 8)"
            :key="slug"
            :href="'#/genre/' + slug"
            :style="{ '--shade': (i * 43 + 12) % 360 }"
            ><AudioLines />{{ genres[slug] }}<small v-if="home">{{ fa(home.counts[slug]) }}</small></a
          >
        </div>
        <a href="#/search/" class="more"
          >مرور همهٔ پادکست‌ها <span v-if="home">({{ fa(home.total) }})</span></a
        >
      </template>
      <Collections v-else-if="route === 'lists'" :items="lists" />
      <section v-else-if="route === 'privacy'" class="prose">
        <h2>در سایت</h2>
        <p>
          شنیدن به حساب کاربری نیاز ندارد. دنبال‌شده‌ها، نشان‌ها و تاریخچه فقط در همین مرورگر می‌مانند. زیرنویس و
          ترجمه روی دستگاه خودتان ساخته می‌شود و صدا یا متن برای ما فرستاده نمی‌شود. فایل صوتی مستقیم از سرور ناشر
          پخش می‌شود، پس ناشر نشانی اینترنتی (IP) شما را می‌بیند.
        </p>
        <h2>در ربات تلگرام</h2>
        <p>
          ربات شناسهٔ تلگرام، شمارهٔ تلفنی که خودتان با دکمهٔ تلگرام می‌فرستید و زبان انتخابی‌تان را نگه می‌دارد تا
          حسابتان را بشناسد. این اطلاعات به کسی داده نمی‌شود. ربات عضویت در کانال را فقط بررسی می‌کند و ذخیره
          نمی‌کند. با فرستادن <bdi dir="ltr">/delete</bdi> به ربات، همهٔ این اطلاعات پاک می‌شود.
        </p>
      </section>
      <template v-else-if="route === 'show' && detail">
        <section class="info">
          <Artwork :show="detail.show" />
          <div>
            <a :href="'#/genre/' + detail.show.genre">{{ genres[detail.show.genre] }}</a>
            <h1 dir="auto">{{ detail.show.title }}</h1>
            <p>
              <bdi>{{ detail.show.author }}</bdi> ·
              <a :href="'#/world/' + (detail.show.language || 'fa')">{{
                languageName(detail.show.language || 'fa')
              }}</a>
              · {{ fa(detail.show.count) }} قسمت
              <b v-if="detail.show.explicit" class="explicit">۱۸+</b>
            </p>
            <div class="buttons">
              <button class="primary" @click="follow(detail.show.id)">
                <Check v-if="follows.includes(detail.show.id)" /><Plus v-else />{{
                  follows.includes(detail.show.id) ? 'دنبال می‌کنید' : 'دنبال کردن'
                }}
              </button>
              <a :href="detail.show.link" target="_blank" rel="noopener noreferrer"
                ><ExternalLink />صفحهٔ پادکست</a
              >
            </div>
          </div>
        </section>
        <template v-if="detail.episodes.length">
          <p class="caption-hint">
            <Captions />زیرنویس و ترجمه هنگام پخش خودکار نمایش داده می‌شود. برای تنظیم یا خاموش کردن،
            «زیرنویس» را در پخش‌کننده بزنید.
          </p>
          <div class="section-title episode-tools">
            <h2>قسمت‌ها</h2>
            <LoaderCircle v-if="expanding && !awaitingOldest" class="spin" />
            <div class="sort">
              <select v-model="episodeOrder" aria-label="ترتیب قسمت‌ها">
                <option value="oldest">از قدیمی‌ترین</option>
                <option value="newest">از جدیدترین</option>
              </select>
            </div>
            <input
              v-model="subquery"
              class="filter"
              placeholder="جست‌وجو در قسمت‌ها"
              aria-label="جست‌وجو در قسمت‌ها"
            />
          </div>
          <p v-if="!expanding && !detail.complete" class="muted">
            فهرست کامل در دسترس نیست و فقط {{ fa(detail.episodes.length) }} قسمت تازه‌تر نمایش داده می‌شود.
          </p>
          <div v-if="awaitingOldest" class="empty">
            <LoaderCircle class="spin" />در حال دریافت همهٔ قسمت‌ها…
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
            نمایش بیشتر
          </button>
          <p v-if="!awaitingOldest && !filtered.length" class="empty">قسمتی با این نام پیدا نشد.</p>
        </template>
        <div v-else class="empty">
          {{
            detail.show.genre === 'music'
              ? 'شنیدن این مجموعه در صفحهٔ پادکست امکان‌پذیر است.'
              : 'پخش مستقیم این پادکست فعلاً در دسترس نیست.'
          }}<a :href="detail.show.link" target="_blank" rel="noopener noreferrer">رفتن به صفحهٔ پادکست</a>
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
            route === 'saved' ? 'برای ذخیرهٔ یک قسمت روی نشان کنار آن بزنید.' : 'هنوز قسمتی نشنیده‌اید.'
          }}<a href="#/lists">کشف پادکست‌ها</a>
        </div>
      </template>
      <template v-else>
        <div v-if="route === 'library'" class="tabs">
          <a v-for="[slug, name, icon] in personal" :key="slug" :href="'#/' + slug"
            ><component :is="icon" />{{ name }}</a
          >
        </div>
        <h2 v-if="route === 'library'">پادکست‌هایی که دنبال می‌کنید</h2>
        <Shows v-if="results.length" :items="results" @play="latest" />
        <div v-else class="empty">
          <Compass />{{
            ['following', 'library'].includes(route)
              ? 'هنوز پادکستی را دنبال نکرده‌اید.'
              : 'نتیجه‌ای پیدا نشد.'
          }}<a href="#/genres">کاوش در دسته‌بندی‌ها</a>
        </div>
        <button v-if="results.length < total" class="more" :disabled="loading" @click="refresh(true)">
          {{ loading ? 'کمی صبر کنید…' : moreError ? 'تلاش دوباره' : 'نمایش بیشتر' }}
        </button>
        <p v-if="route === 'library'" class="muted">کتابخانه در همین مرورگر ذخیره می‌شود.</p>
      </template>
      <footer>
        <div class="creator-links">
          <a href="https://cast.nabuxai.com/app/" target="_blank" rel="noopener">استودیوی سازندگان</a>
          <span>·</span>
          <a href="https://cast.nabuxai.com/creators" target="_blank" rel="noopener">پادکست‌های سازندگان</a>
          <span>·</span>
          <a href="#/privacy">حریم خصوصی</a>
        </div>
        NabuCast <span>·</span> داده‌ها از
        <a href="https://podcastindex.org/" target="_blank" rel="noopener">Podcast Index</a> و خوراک ناشران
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
      aria-label="پخش‌کننده"
    >
      <a :href="'#/show/' + track.show.id" class="now"
        ><Artwork :show="track.show" />
        <div>
          <strong dir="auto">{{ track.episode.title }}</strong><small>{{ track.show.title }}</small>
        </div></a
      >
      <div class="transport">
        <div class="controls" dir="ltr">
          <button :disabled="idx <= 0" aria-label="قسمت قبلی" @click="step(-1)"><SkipBack /></button>
          <button aria-label="۱۵ ثانیه عقب" class="jump" @click="seek(position - 15)"><RotateCcw />۱۵</button>
          <button class="main-play" :aria-label="playing ? 'مکث' : 'پخش'" @click="(tap(), toggle())">
            <LoaderCircle v-if="waiting" class="spin" /><component
              :is="playing ? Pause : Play"
              v-else
              fill="currentColor"
            />
          </button>
          <button aria-label="۱۵ ثانیه جلو" class="jump" @click="seek(position + 15)"><RotateCw />۱۵</button>
          <button :disabled="idx >= queue.length - 1" aria-label="قسمت بعدی" @click="step(1)">
            <SkipForward />
          </button>
        </div>
        <div v-if="failed" class="play-error" role="alert">
          پخش نشد.
          <a :href="track.show.link" target="_blank" rel="noopener noreferrer">شنیدن در صفحهٔ پادکست</a>
        </div>
        <div v-else class="timeline" dir="ltr">
          {{ clock(position)
          }}<input
            type="range"
            min="0"
            :max="length"
            :value="position"
            aria-label="زمان پخش"
            @input="seek(+$event.target.value)"
          />{{ clock(length) }}
        </div>
      </div>
      <div class="extra">
        <button
          class="caption-button"
          @click="captions = !captions"
          :aria-pressed="captions"
          title="متن و زیرنویس"
          aria-label="متن و زیرنویس"
        >
          <Captions /><span>زیرنویس</span>
        </button>
        <button
          v-if="voice?.available"
          :aria-pressed="voice.on"
          title="خواندن ترجمه با صدای فارسی"
          aria-label="صدای فارسی"
          @click="voice.toggle()"
        >
          <LoaderCircle v-if="voice.loading" class="spin" /><Speech v-else />
        </button>
        <button
          v-if="captionWindow?.kind"
          :aria-pressed="floating"
          title="پنجرهٔ شناور"
          aria-label="پنجرهٔ شناور زیرنویس"
          @click="captionWindow.toggle()"
        >
          <PictureInPicture2 />
        </button>
        <button dir="ltr" aria-label="سرعت پخش" @click="changeSpeed">{{ speed }}×</button
        ><button
          aria-label="نشان کردن"
          :aria-pressed="marked(track.episode)"
          @click="bookmark(track.show, track.episode)"
        >
          <Bookmark :fill="marked(track.episode) ? 'currentColor' : 'none'" /></button
        ><button aria-label="بستن پخش‌کننده" @click="closePlayer"><X /></button
        ><button
          class="widen"
          :aria-expanded="wide"
          :aria-label="wide ? 'کوچک کردن پخش‌کننده' : 'همهٔ دکمه‌های پخش'"
          @click="wide = !wide"
        >
          <component :is="wide ? ChevronDown : ChevronUp" />
        </button>
      </div>
    </section>
  </div>
</template>
