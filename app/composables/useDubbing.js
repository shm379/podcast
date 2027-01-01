import { computed, onBeforeUnmount, ref, shallowRef, toRaw, watch } from 'vue'
import { speechText } from '../../shared/persian-speech.mjs'
import { voices } from '../../shared/cilla.mjs'
import {
  faster,
  level,
  sampleRate,
  trim,
  voiceQueue,
} from '../../shared/voice-queue.mjs'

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
// The voices that came with the device or the browser, for one language. The natural ones come first.
const synth = globalThis.speechSynthesis
const device = 'device:'
const natural = /natural|neural|premium|enhanced|siri|google/i
const installed = ref([])
const list = () => (installed.value = synth?.getVoices() || [])
synth?.addEventListener?.('voiceschanged', list)
const ofDevice = (language) =>
  installed.value
    .filter((v) => v.lang.toLowerCase().split(/[-_]/)[0] === language)
    .sort((a, b) => natural.test(b.name) - natural.test(a.name))
    .slice(0, 12)
    .map((v) => [
      device + v.voiceURI,
      v.name.replace(/^Microsoft | Online \(Natural\).*$|\s*\(.*\)$/g, ''),
    ])

const store = 'nabucast:voice'
// How loud the voice is (1 is as loud as an ordinary programme) and how much of the original stays.
const levels = { loud: 1.3, under: 0.12 }
const within = (value, most, fallback) =>
  value >= 0 && value <= most ? value : fallback
let shared,
  worker,
  context,
  volume,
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
    on: ref(kept?.on === true),
    // The chosen voice of each language.
    names: ref({
      ...(voices.some(([id]) => id === kept?.name) && { fa: kept.name }),
      ...kept?.names,
    }),
    loud: ref(within(kept?.loud, 2, levels.loud)),
    under: ref(within(kept?.under, 0.6, levels.under)),
    loading: ref(false),
    megabytes: ref(0),
    issue: ref(''),
    slow: ref(false),
    speaking: ref(false),
    work: 0,
    sound: 0,
  }
  list()
  watch(
    [shared.on, shared.names, shared.loud, shared.under],
    ([on, names, loud, under]) => {
      if (volume) volume.gain.value = loud
      try {
        localStorage.setItem(store, JSON.stringify({ on, names, loud, under }))
      } catch {}
    },
  )
  // A browser may hold sound back until the listener touches the page.
  addEventListener('click', () => shared.on.value && wake(), true)
  return shared
}
function wake() {
  if (!context) {
    context = new (globalThis.AudioContext || globalThis.webkitAudioContext)()
    volume = context.createGain()
    volume.gain.value = state().loud.value
    // Above full volume the peaks are pressed down, so a loud voice does not crackle.
    const press = context.createDynamicsCompressor()
    press.threshold.value = -8
    press.ratio.value = 12
    press.attack.value = 0.003
    press.release.value = 0.15
    volume.connect(press).connect(context.destination)
  }
  if (context.state !== 'running') context.resume().catch(() => {})
}
function ask(message) {
  const s = state()
  if (!worker) {
    worker = new Worker(new URL('../workers/speak.js', import.meta.url), {
      type: 'module',
    })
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

// Whether a line is being said right now, and how loud the original stays meanwhile.
export const useVoiceSpeaking = () => {
  const { speaking, under } = state()
  return { speaking, under }
}

// Reads the translation of one episode aloud over the original. The queue is worked off whenever the
// position moves, so it also runs while the page is behind another tab.
export function useDubbing({
  cues,
  read,
  time,
  playing,
  rate,
  wanted,
  language,
}) {
  const { t } = useLanguage()
  const s = state()
  // Persian has its own voice on this site. Every other language is read by a voice of the device.
  const choices = computed(() => [
    ...(language.value === 'fa' && supported
      ? voices.map(([id, label]) => [id, t(label)])
      : []),
    ...ofDevice(language.value),
  ])
  const name = computed({
    get: () => {
      const chosen = s.names.value[language.value]
      return choices.value.some(([id]) => id === chosen)
        ? chosen
        : choices.value[0]?.[0]
    },
    set: (id) => (s.names.value = { ...s.names.value, [language.value]: id }),
  })
  const byDevice = computed(() => !!name.value?.startsWith(device))
  const available = computed(() => wanted.value && choices.value.length > 0)
  const active = computed(() => available.value && s.on.value)
  const queue = voiceQueue({
    read,
    clean: (text) => (byDevice.value ? text : speechText(text)),
  })
  const source = shallowRef()
  let pace = 14 // letters in a second, measured while a device voice speaks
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
  function finished() {
    source.value = undefined
    // The original stays low between lines that follow each other.
    calm = setTimeout(() => (s.speaking.value = false), 700)
    tick()
  }
  // A device voice gives no sound to work with: it is told what to say, how fast and how loud.
  function tell({ pcm: { text }, speed }) {
    const line = new SpeechSynthesisUtterance(text)
    line.voice =
      installed.value.find((v) => device + v.voiceURI === name.value) || null
    line.lang = line.voice?.lang || language.value
    line.rate = speed
    line.volume = Math.min(1, s.loud.value)
    const began = performance.now()
    const node = { onended: finished, stop: () => synth.cancel() }
    line.onend = () => {
      const seconds = (performance.now() - began) / 1000
      if (seconds > 1) pace = pace * 0.7 + (text.length / seconds / speed) * 0.3
      if (source.value === node) node.onended?.()
    }
    line.onerror = ({ error }) => {
      if (source.value !== node) return
      if (['canceled', 'interrupted'].includes(error)) return
      hush()
      if (error === 'not-allowed') return
      s.on.value = false
      s.issue.value = t('voiceFail')
    }
    clearTimeout(calm)
    source.value = node
    s.speaking.value = true
    synth.speak(line)
  }
  function say(next) {
    if (next.pcm.text) return tell(next)
    const { pcm, speed } = next
    wake()
    const data = faster(pcm, speed)
    const buffer = context.createBuffer(1, data.length, sampleRate)
    buffer.copyToChannel(data, 0)
    const node = context.createBufferSource()
    node.buffer = buffer
    node.connect(volume)
    node.onended = () => source.value === node && finished()
    clearTimeout(calm)
    source.value = node
    s.speaking.value = true
    node.start()
  }
  async function prepare(next) {
    busy = true
    const voice = name.value
    try {
      const { pcm, ms } = await ask({ voice, text: next.say })
      s.work += ms / 1000
      s.sound += pcm.length / sampleRate
      s.slow.value = s.sound > 15 && s.work > s.sound
      if (!gone && active.value && voice === name.value)
        queue.keep(next, level(trim(pcm)), ms / 1000)
    } catch (e) {
      if (e.message !== 'stopped') {
        quit()
        s.on.value = false
        s.issue.value = t('voiceFail')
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
    if (byDevice.value) {
      // Nothing to wait for: only the length of a line has to be guessed.
      for (let next; (next = queue.want(rows, now, rate()));)
        queue.keep(next, {
          text: next.say,
          length: (next.say.length / pace) * sampleRate,
        })
    } else if (!busy) {
      const next = queue.want(rows, now, rate())
      if (next) prepare(next)
    }
  }
  watch([time, cues], tick)
  watch(playing, (on) => {
    if (byDevice.value) {
      if (on) synth.resume()
      else synth.pause()
      return tick()
    }
    if (!context) return
    if (!on) return context.suspend().catch(() => {})
    // First, so that a line from before a jump is not heard again.
    tick()
    wake()
  })
  watch(name, () => {
    hush()
    queue.clear()
    if (active.value && !byDevice.value && !worker) load()
    tick()
  })
  watch(active, (on) => {
    hush()
    queue.clear()
    if (on) {
      s.issue.value = ''
      if (byDevice.value) tick()
      else load()
    } else quit()
  })
  function load() {
    wake()
    // The voice is fetched at once, before the first line needs it.
    if (!worker) {
      busy = true
      ask({ voice: name.value }).then(
        () => {
          busy = false
          tick()
        },
        (e) => {
          busy = false
          if (e.message === 'stopped') return
          quit()
          s.on.value = false
          s.issue.value = t('voiceFailLoad')
        },
      )
    }
  }
  onBeforeUnmount(() => {
    gone = true
    hush()
    queue.clear()
    // The next episode takes the loaded voice over. Without one it leaves memory.
    leaving = setTimeout(quit, 20000)
  })
  return {
    ...s,
    name,
    available,
    active,
    byDevice,
    choices,
    toggle: () => (s.on.value = !s.on.value),
  }
}
