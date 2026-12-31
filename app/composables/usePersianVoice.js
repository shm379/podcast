import { computed, onBeforeUnmount, ref, shallowRef, toRaw, watch } from 'vue'
import { speechText } from '../../shared/persian-speech.mjs'
import { voices } from '../../shared/cilla.mjs'
import { faster, sampleRate, trim, voiceQueue } from '../../shared/voice-queue.mjs'

// The engine needs WebAssembly SIMD: every current browser, and Safari from 16.4.
const supported = (() => {
  try {
    return WebAssembly.validate(
      new Uint8Array([
        ...[0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0],
        ...[10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11],
      ]),
    )
  } catch {
    return false
  }
})()
const store = 'nabucast:voice'
let shared,
  worker,
  context,
  job,
  leaving,
  serial = 0
function state() {
  if (shared) return shared
  let kept
  try {
    kept = JSON.parse(localStorage.getItem(store))
  } catch {}
  shared = {
    on: ref(kept?.on === true && supported),
    name: ref(voices.some(([id]) => id === kept?.name) ? kept.name : voices[0][0]),
    loading: ref(false),
    megabytes: ref(0),
    issue: ref(''),
    slow: ref(false),
    speaking: ref(false),
    work: 0,
    sound: 0,
  }
  watch([shared.on, shared.name], ([on, name]) => {
    try {
      localStorage.setItem(store, JSON.stringify({ on, name }))
    } catch {}
  })
  // A browser may hold sound back until the listener touches the page.
  addEventListener('click', () => shared.on.value && wake(), true)
  return shared
}
function wake() {
  context ??= new (globalThis.AudioContext || globalThis.webkitAudioContext)()
  if (context.state !== 'running') context.resume().catch(() => {})
}
function ask(message) {
  const s = state()
  if (!worker) {
    worker = new Worker(new URL('../workers/speak.js', import.meta.url), { type: 'module' })
    s.loading.value = true
    s.work = s.sound = 0
    s.slow.value = false
  }
  const id = ++serial
  return new Promise((resolve, reject) => {
    job = reject
    worker.onerror = () => reject(Error('worker'))
    worker.onmessage = ({ data }) => {
      if (data.loaded) s.megabytes.value = Math.round(data.loaded / 1e6)
      // An answer to the previous episode's question.
      else if (data.id !== id) return
      else if (data.error) reject(Error(data.error))
      else {
        s.loading.value = false
        s.megabytes.value = 0
        resolve(data)
      }
    }
    worker.postMessage({ ...message, id })
  })
}
function quit() {
  worker?.terminate()
  worker = undefined
  job?.(Error('stopped'))
  job = undefined
  if (shared) {
    shared.loading.value = shared.speaking.value = false
    shared.megabytes.value = 0
  }
}

// Whether a line is being said right now, for the volume of the original.
export const useVoiceSpeaking = () => state().speaking

// Reads the translation of one episode aloud over the original. The queue is worked off whenever the
// position moves, so it also runs while the page is behind another tab.
export function usePersianVoice({ cues, read, time, playing, rate, wanted }) {
  const s = state()
  const available = computed(() => supported && wanted.value)
  const active = computed(() => available.value && s.on.value)
  const queue = voiceQueue({ read, clean: speechText })
  const source = shallowRef()
  let busy = false,
    gone = false,
    calm
  clearTimeout(leaving)

  function hush() {
    clearTimeout(calm)
    const node = source.value
    source.value = undefined
    s.speaking.value = false
    if (node) {
      node.onended = null
      node.stop()
    }
  }
  function say({ pcm, speed }) {
    wake()
    const data = faster(pcm, speed)
    const buffer = context.createBuffer(1, data.length, sampleRate)
    buffer.copyToChannel(data, 0)
    const node = context.createBufferSource()
    node.buffer = buffer
    node.connect(context.destination)
    node.onended = () => {
      if (source.value !== node) return
      source.value = undefined
      // The original stays low between lines that follow each other.
      calm = setTimeout(() => (s.speaking.value = false), 700)
      tick()
    }
    clearTimeout(calm)
    source.value = node
    s.speaking.value = true
    node.start()
  }
  async function prepare(next) {
    busy = true
    const name = s.name.value
    try {
      const { pcm, ms } = await ask({ voice: name, text: next.say })
      s.work += ms / 1000
      s.sound += pcm.length / sampleRate
      s.slow.value = s.sound > 15 && s.work > s.sound
      if (!gone && active.value && name === s.name.value) queue.keep(next, trim(pcm), ms / 1000)
    } catch (e) {
      if (e.message !== 'stopped') {
        quit()
        s.on.value = false
        s.issue.value = 'صدای فارسی بارگیری یا اجرا نشد. اینترنت و حافظهٔ دستگاه را بررسی کنید.'
      }
    }
    busy = false
    tick()
  }
  function tick() {
    // An answer that arrives after the episode was left must not speak over the next one, nor ask
    // the shared worker again and so take the next episode's answer away.
    if (gone || !active.value || !playing()) return
    const now = time(),
      rows = toRaw(cues.value)
    if (queue.moved(now)) hush()
    if (!source.value) {
      const next = queue.take(rows, now, rate())
      if (next) say(next)
    }
    if (!busy) {
      const next = queue.want(rows, now, rate())
      if (next) prepare(next)
    }
  }
  watch([time, cues], tick)
  watch(playing, (on) => {
    if (!context) return
    if (!on) return context.suspend().catch(() => {})
    // First, so that a line from before a jump is not heard again.
    tick()
    wake()
  })
  watch(s.name, () => {
    queue.clear()
    tick()
  })
  watch(active, (on) => {
    hush()
    queue.clear()
    if (on) {
      s.issue.value = ''
      wake()
      // The voice is fetched at once, before the first line needs it.
      if (!worker) {
        busy = true
        ask({ voice: s.name.value }).then(
          () => {
            busy = false
            tick()
          },
          (e) => {
            busy = false
            if (e.message === 'stopped') return
            quit()
            s.on.value = false
            s.issue.value = 'صدای فارسی بارگیری نشد. اینترنت را بررسی کنید و دوباره بزنید.'
          },
        )
      }
    } else quit()
  })
  onBeforeUnmount(() => {
    gone = true
    hush()
    queue.clear()
    // The next episode takes the loaded voice over. Without one it leaves memory.
    leaving = setTimeout(quit, 20000)
  })
  return { ...s, available, active, voices, toggle: () => (s.on.value = !s.on.value) }
}
