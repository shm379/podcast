import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
export function useLibrary() {
  function stored(key, fallback) {
    const name = 'mojcast:' + key
    let value
    try {
      value = JSON.parse(localStorage.getItem(name))
    } catch {}
    const state = ref(value ?? fallback)
    watch(
      state,
      (v) => {
        try {
          localStorage.setItem(name, JSON.stringify(v))
        } catch {}
      },
      { deep: true },
    )
    return state
  }
  const follows = stored('following', []),
    saved = stored('saved', []),
    recent = stored('recent', [])
  const light = stored('light', false),
    speed = stored('speed', 1),
    episodeOrder = stored('episodeOrder', 'oldest')
  function follow(id) {
    follows.value = follows.value.includes(id)
      ? follows.value.filter((n) => n !== id)
      : [id, ...follows.value]
  }
  function bookmark(show, episode) {
    const list = saved.value.filter((e) => e.episode.audio !== episode.audio)
    saved.value = list.length === saved.value.length ? [{ show, episode }, ...list] : list
  }
  const audio = ref(),
    playing = ref(false),
    waiting = ref(false),
    failed = ref(false)
  const track = ref(),
    position = ref(0),
    length = ref(0),
    queue = ref([])
  const idx = computed(() => queue.value.findIndex((e) => e.audio === track.value?.episode.audio))
  function record(done = false) {
    if (!track.value || failed.value) return
    const { show, episode } = track.value
    const from = done ? 0 : Math.floor(position.value)
    recent.value = [
      { show, episode, from },
      ...recent.value.filter((r) => r.episode.audio !== episode.audio),
    ].slice(0, 60)
  }
  function toggle() {
    if (!audio.value.paused) {
      audio.value.pause()
      return
    }
    const source = audio.value.src
    failed.value = false
    waiting.value = true
    audio.value.play().catch((e) => {
      if (source === audio.value.src && e.name !== 'AbortError') {
        failed.value = true
        waiting.value = false
      }
    })
  }
  function play(show, episode, episodes = [episode]) {
    if (track.value?.episode.audio === episode.audio) {
      toggle()
      return
    }
    record()
    queue.value = episodes
    track.value = { show, episode }
    position.value = recent.value.find((i) => i.episode.audio === episode.audio)?.from || 0
    length.value = episode.seconds
    audio.value.src = episode.audio
    audio.value.playbackRate = speed.value
    if (position.value) audio.value.currentTime = position.value
    toggle()
  }
  function step(direction) {
    const next = queue.value[idx.value + direction]
    // A playlist holds episodes of several podcasts, each with its own.
    if (next) play(next.show || track.value.show, next, queue.value)
  }
  function seek(t) {
    position.value = audio.value.currentTime = Math.max(0, Math.min(length.value || Infinity, t))
  }
  function onTime() {
    const t = audio.value.currentTime
    if (Math.floor(t / 5) !== Math.floor(position.value / 5) && t > 0) {
      position.value = t
      record()
    }
    if (!audio.value.seeking) position.value = t
  }
  function onEnd() {
    position.value = 0
    record(true)
    step(1)
  }
  function changeSpeed() {
    const rates = [1, 1.25, 1.5, 1.75, 2, 0.75]
    audio.value.playbackRate = speed.value = rates[(rates.indexOf(speed.value) + 1) % rates.length]
  }
  function closePlayer() {
    record()
    audio.value.pause()
    audio.value.removeAttribute('src')
    audio.value.load()
    track.value = null
    queue.value = []
    playing.value = waiting.value = false
  }
  const savePosition = () => record()
  onMounted(() => window.addEventListener('pagehide', savePosition))
  onBeforeUnmount(() => window.removeEventListener('pagehide', savePosition))
  return {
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
  }
}
