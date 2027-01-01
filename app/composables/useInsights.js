import { computed, reactive, ref, watch } from 'vue'

// Summaries and the search inside episodes come from the library server. Where there is none, such as on
// a developer's machine, everything that needs it stays hidden.
const SCOPE = 'nabucast:scope'
let shared
export async function library(path, params = {}) {
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v))
  const response = await fetch('/api/library/' + path + (String(query) && '?' + query))
  if (!response.ok) throw Object.assign(Error('library'), { status: response.status })
  return response.json()
}
const keyOf = (show, { date, title }) => [show, date, title].join('|')

export function useInsights() {
  if (shared) return shared
  const { lang } = useLanguage()
  const status = ref(null),
    episodes = reactive(new Map()),
    asked = new Set()
  library('status')
    .then((s) => (status.value = s.episodes ? s : null))
    .catch(() => {})

  // Fetches what is known about the episodes of a show, once for each language. The answer is kept under
  // the language it was asked in, which may not be the one on screen any more.
  function prepare(show, language = lang.value) {
    const key = language + show
    if (!status.value || !show || asked.has(key)) return
    asked.add(key)
    library('shows/' + show, { lang: language })
      .then((data) => data.episodes.forEach((e) => keep(e, language)))
      .catch(() => asked.delete(key))
  }
  const keep = (e, language) => episodes.set(language + keyOf(e.show, e), e)
  const find = (show, episode, language = lang.value) => episodes.get(language + keyOf(show?.id, episode))

  // Where to search: whole podcasts and single episodes, or everything when the list is empty.
  let kept
  try {
    kept = JSON.parse(localStorage.getItem(SCOPE))
  } catch {}
  const scope = ref(Array.isArray(kept) ? kept.slice(0, 60) : [])
  watch(
    scope,
    (list) => {
      try {
        localStorage.setItem(SCOPE, JSON.stringify(list))
      } catch {}
    },
    { deep: true },
  )
  const inScope = (id) => scope.value.some((s) => s.id === id)
  const toggleScope = (item) => {
    scope.value = inScope(item.id) ? scope.value.filter((s) => s.id !== item.id) : [...scope.value, item].slice(-60)
  }
  // A search through a handful of episodes only disappoints, so it opens when there is something to find.
  const ready = computed(() => status.value?.episodes >= 20)
  shared = { known: computed(() => !!status.value), ready, status, prepare, keep, find, scope, inScope, toggleScope }
  return shared
}
