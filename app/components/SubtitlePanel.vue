<script setup>
import {
  Captions,
  X,
  Play,
  Pause,
  FileUp,
  Download,
  Check,
  Languages,
  Pencil,
  LoaderCircle,
  Search,
  Speech,
} from 'lucide-vue-next'
import { asrLanguage, packs } from '../../shared/asr-languages.mjs'
import {
  chromeTranslate,
  currentCue,
  googleLink,
  mtCode,
  mtCodes,
  mtControl,
  parseSubtitles,
  polish,
  subtitleText,
  timeLabel,
} from '../../shared/subtitles.mjs'
import { END, addSpan, insertCue, nextJob, reach } from '../../shared/captions.mjs'
import { captionsKey, heavyDownload, keepStorage, loadText, removeText, saveText } from '../utils/captions'
import { viewRows } from '../../shared/caption-view.mjs'

const props = defineProps({
  track: { type: Object, required: true },
  playing: Boolean,
  position: Number,
  duration: Number,
  speed: { type: Number, default: 1 },
})
const open = defineModel('open', { type: Boolean, default: false })
const emit = defineEmits(['seek', 'toggle'])
const { lang, t, num, percent, languageName } = useLanguage()
const dialog = ref(),
  transcript = ref(),
  audioFile = ref(),
  textFile = ref()
const episode = props.track.episode
const textKey = captionsKey(props.track)
// The listener's choices hold for every episode. Captions and translation are on from the start.
const settings = reactive({ on: true, target: lang.value, mode: 'local', enhanced: true })
try {
  Object.assign(settings, JSON.parse(localStorage.getItem('nabucast:captions')))
} catch {}
watch(settings, (value) => {
  try {
    localStorage.setItem('nabucast:captions', JSON.stringify(value))
  } catch {}
})
const source = ref(asrLanguage(props.track.show.language || 'fa'))
const target = ref(settings.target),
  mode = ref(settings.mode),
  chromeStatus = ref('checking')
const stage = ref(''),
  issue = ref(''),
  progress = ref(0),
  advanced = ref(false)
const translating = ref(false),
  paused = ref(false),
  translationIssue = ref(''),
  modelMB = ref(0)
// Each line carries its translations: tr[language] = { text, final }.
const cues = ref([]),
  follow = ref(true),
  filter = ref(''),
  edit = shallowRef(null),
  change = ref(''),
  correction = ref('')
const notice = ref(''),
  offset = ref(0),
  format = ref('srt')
const audioLanguages = computed(() =>
  [...new Set([asrLanguage(props.track.show.language || 'fa'), ...Object.keys(packs), ...mtCodes])].sort(
    compare,
  ),
)
const allTargets = computed(() =>
  [
    ...new Set([
      'fa',
      'en',
      'ar',
      'tr',
      'fr',
      'de',
      'es',
      ...Object.keys(packs),
      ...mtCodes,
      ...'fil ckb yue la he zh-Hant pt-BR ug bs bho co cy eo eu fy ga haw hmn ht jv ku ky lb mg mi mni ny om or pa sa si sm sn so st su sw tg tk tt yi yo zu'.split(
        ' ',
      ),
    ]),
  ].filter((c) => c !== source.value),
)
const canRecognize = computed(() => Object.hasOwn(packs, source.value))
const canLocal = computed(() => [source.value, target.value].every((x) => mtCodes.includes(mtCode(x))))
// Chrome's translator covers a few languages that the local model lacks.
const engine = computed(() => (mode.value === 'local' && canLocal.value ? 'local' : 'chrome'))
const wanted = computed(() => target.value !== source.value)
const active = computed(() => currentCue(cues.value, props.position - offset.value))
const line = computed(() => cues.value[active.value])
const selected = computed(() => {
  if (active.value >= 0) return active.value
  const next = cues.value.findIndex((c) => c.start >= props.position - offset.value)
  return next < 0 ? Math.max(0, cues.value.length - 1) : next
})
const translation = (cue) => (wanted.value && cue?.tr?.[target.value]?.text) || ''
const translatedCount = computed(() => cues.value.filter((c) => c.tr?.[target.value]?.final).length)
const visible = computed(() => {
  const q = filter.value.trim().toLowerCase()
  return cues.value
    .map((c, i) => i)
    .filter((i) => !q || (cues.value[i].text + ' ' + translation(cues.value[i])).toLowerCase().includes(q))
})
const stageMessage = computed(
  () =>
    ({
      source: t('stageSource'),
      decode: t('stageDecode'),
      model: t('stageModel'),
      speech: t('stageSpeech'),
    })[stage.value],
)
// 'held' waits for one tap, because the listener's browser asks sites to save data.
const auto = ref('loading'),
  kept = ref(false)
let asr,
  mt,
  ready,
  abort,
  translator,
  job = 0,
  translationJob = 0,
  availabilityCheck = 0,
  disposed = false
let working = null,
  spans = [],
  live = null,
  fromFile = false,
  tries = 0,
  dirty = false,
  timer
function compare(a, b) {
  return languageName(a).localeCompare(languageName(b), lang.value)
}
function showLine() {
  if (!open.value || !follow.value || filter.value) return
  const el = transcript.value?.querySelector('[aria-current="true"]')
  if (el) {
    const list = transcript.value
    list.scrollTop +=
      el.getBoundingClientRect().top -
      list.getBoundingClientRect().top -
      list.clientHeight / 2 +
      el.clientHeight / 2
  }
}
// Choosing another interface language moves the captions with it.
watch(lang, (code) => (target.value = code))
watch([active, follow], () => nextTick(showLine))
watch(open, (value) => {
  if (value) {
    if (!dialog.value.open) dialog.value.showModal()
    nextTick(showLine)
  } else dialog.value?.close()
})
async function availability() {
  const mine = ++availabilityCheck
  chromeStatus.value = 'checking'
  let status = 'unavailable'
  try {
    if (globalThis.Translator && wanted.value)
      status = await globalThis.Translator.availability({
        sourceLanguage: source.value,
        targetLanguage: target.value,
      })
  } catch {}
  if (mine === availabilityCheck) {
    chromeStatus.value = status
    translateNext()
  }
}
watch([source, target, mode], ([from, to], [before]) => {
  stopTranslation()
  translationIssue.value = ''
  paused.value = false
  if (from !== before) {
    stopSpeech()
    tries = 0
    // Text in another language than the speech is of no use, unless the listener brought it.
    if (!fromFile) replace([])
    else for (const cue of cues.value) delete cue.tr
  } else if (to !== from) settings.target = to
  availability()
  keepUp()
})
onMounted(async () => {
  availability()
  timer = setInterval(save, 8000)
  addEventListener('pagehide', save)
  const [stored, heavy] = await Promise.all([loadText(textKey), heavyDownload()])
  if (disposed) return
  if (stored && !cues.value.length && !stage.value) {
    source.value = stored.source
    // The watcher above clears the text when the language changes, so this comes after it.
    await nextTick()
    cues.value = stored.cues
    spans = stored.spans
    fromFile = stored.fromFile
    offset.value = stored.offset
    kept.value = true
  }
  auto.value = heavy ? 'held' : 'on'
  keepUp()
  translateNext()
})
// Stored without asking, so an episode is transcribed and translated once.
function save() {
  if (!dirty) return
  dirty = false
  const edge = live?.last ? addSpan(spans, [live.from, live.last.end]) : spans
  saveText(textKey, {
    source: source.value,
    cues: toRaw(cues.value),
    spans: edge,
    fromFile,
    offset: offset.value,
  }).then((done) => {
    if (done) kept.value = true
    else if (!disposed) notice.value = t('noSpace')
  })
}
async function remove() {
  stopSpeech()
  stopTranslation()
  replace([])
  auto.value = 'off'
  await removeText(textKey)
  kept.value = false
  notice.value = t('removed')
}
function replace(rows) {
  cues.value = rows
  spans = []
  fromFile = false
  dirty = rows.length > 0
  issue.value = translationIssue.value = notice.value = filter.value = ''
  follow.value = true
  edit.value = null
  offset.value = 0
}
function stopSpeech() {
  ++job
  // Speech after the last finished line was heard but not written down, so it is not covered.
  if (live?.last) spans = addSpan(spans, [live.from, live.last.end])
  live = null
  asr?.terminate()
  asr = undefined
  stage.value = ''
  progress.value = 0
}
function stopTranslation() {
  ++translationJob
  abort?.abort()
  abort = undefined
  try {
    translator?.destroy()
  } catch {}
  translator = undefined
  mt?.terminate()
  mt = undefined
  ready = working = null
  translating.value = false
  modelMB.value = 0
}
function failure(code) {
  stopSpeech()
  issue.value =
    {
      source:
        t('failSource'),
      model: t('failModel'),
      format: t('failFormat'),
      speech: t('failSpeech'),
      decode: t('failDecode'),
      empty: t('failEmpty'),
    }[code] || t('failOther')
  translateNext()
}
// Keeps the transcript ahead of the listener: starts where they are, follows their jumps and
// leaves out what is there already.
function keepUp() {
  if (!settings.on || auto.value !== 'on' || !props.playing || fromFile || !canRecognize.value) return
  const time = props.position
  if (live) {
    if (live.whole) return
    if (reach(spans, time) != null || stage.value !== 'speech') return
    if (time < live.from - 2) startSpeech(null, time - 2)
    else if (time > Math.max(live.at, live.skip) + 20) {
      live.skip = time
      asr.postMessage({ skip: time - 2 })
    }
    return
  }
  if (stage.value || tries > 1) return
  const edge = reach(spans, time)
  if (edge != null && edge > Math.min(time + 90, (props.duration || END) - 5)) return
  startSpeech(null, edge ?? time - 2)
}
watch([() => props.playing, () => Math.floor(props.position)], () => {
  keepUp()
  translateNext()
})
function turnOn() {
  settings.on = true
  auto.value = 'on'
}
const shown = computed(() => settings.on && auto.value !== 'off')
const { mode: view, auto: autoWindow, opensItself } = useCaptionView()
const lineTranslation = computed(() => translation(line.value))
const overlayRows = computed(() => viewRows(view.value, line.value?.text, lineTranslation.value))
const waitingNote = computed(() =>
  stage.value === 'speech' ? t('waitLine') : t('waitCaptions'),
)
// What the floating window says while it has no line to show.
const idleNote = computed(() => {
  if (!shown.value) return t('idleOff')
  if (cues.value.length) return ''
  if (issue.value) return issue.value
  return stage.value ? waitingNote.value : t('idleNotReady')
})
const voice = useDubbing({
  cues,
  read: (cue) => cue.tr?.[target.value],
  time: () => props.position - offset.value,
  playing: () => props.playing,
  rate: () => props.speed,
  wanted: computed(() => shown.value && wanted.value),
  language: target,
})
const { on: voiceOn, name: voiceName, loading: voiceLoading, megabytes: voiceMB } = voice
const { issue: voiceIssue, slow: voiceSlow, available: voiceAvailable } = voice
const { loud: voiceLoud, under: voiceUnder, choices: voiceChoices, byDevice: voiceByDevice } = voice
defineExpose({
  line: computed(() => (shown.value ? line.value : undefined)),
  lineTranslation,
  idleNote,
  voice: computed(() => ({
    available: voiceAvailable.value,
    on: voiceOn.value,
    loading: voiceLoading.value,
    loud: voiceLoud.value,
    setLoud: (value) => (voiceLoud.value = value),
    toggle: voice.toggle,
  })),
})
function toggleCaptions() {
  settings.on = !shown.value
  auto.value = 'on'
  tries = 0
  paused.value = false
  if (settings.on) {
    keepUp()
    translateNext()
  } else {
    stopSpeech()
    stopTranslation()
  }
}
function release() {
  auto.value = 'on'
  keepUp()
}
async function startSpeech(file, start) {
  if (!canRecognize.value) return
  stopSpeech()
  const mine = ++job
  const byHand = start == null
  if (byHand) turnOn()
  const language = source.value
  issue.value = notice.value = ''
  stage.value = 'source'
  tries++
  let received = false
  try {
    let pcm
    if (file && !/\.mp[23]$/i.test(file.name) && !['audio/mpeg', 'audio/mp3'].includes(file.type)) {
      stage.value = 'decode'
      if (file.size > 24000000) throw Error()
      const offline = new OfflineAudioContext(1, 1, 16000)
      const buffer = await offline.decodeAudioData(await file.arrayBuffer())
      if (mine !== job) return
      if (buffer.duration > 1800) throw Error()
      pcm = new Float32Array(buffer.length)
      for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
        const part = buffer.getChannelData(channel)
        for (let i = 0; i < pcm.length; i++) pcm[i] += part[i] / buffer.numberOfChannels
      }
    }
    asr = new Worker(new URL('../workers/transcribe.js', import.meta.url), { type: 'module' })
    const from = Math.max(0, start || 0)
    live = { from, at: from, skip: 0, last: null, whole: byHand }
    asr.onmessage = ({ data }) => {
      if (mine !== job || disposed) return
      if (data.error) return failure(data.error)
      if (data.stage) stage.value = data.stage
      if (data.stage === 'speech') {
        keepStorage()
        keepUp()
      }
      if (data.percent != null) progress.value = data.percent
      if (data.open != null) live = { ...live, from: data.open, at: data.open, last: null }
      if (data.at) live.at = data.at
      if (data.cues?.length) {
        if (!received) {
          if (byHand) {
            stopTranslation()
            replace([])
          }
          received = true
          tries = 0
          advanced.value = false
        }
        for (const cue of data.cues) if (insertCue(cues.value, cue)) live.last = cue
        dirty = true
        translateNext()
      }
      if (data.span) {
        spans = addSpan(spans, data.span)
        live.last = null
        dirty = true
        translateNext()
      }
      if (data.done) {
        if (!cues.value.length) failure('empty')
        else {
          live = null
          stopSpeech()
          notice.value = t('speechDone')
          save()
          translateNext()
        }
      }
    }
    asr.onerror = () => {
      if (mine === job) failure(stage.value)
    }
    asr.postMessage(
      {
        language,
        enhanced: settings.enhanced,
        source: episode.audio,
        local: pcm ? null : file,
        pcm,
        duration: props.duration,
        start: live.from,
        covered: byHand ? [] : spans,
      },
      pcm ? [pcm.buffer] : [],
    )
  } catch {
    if (mine === job) failure(stage.value)
  }
}
function upload(event, type) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  if (type === 'audio') return startSpeech(file)
  if (file.size > 4 * 1024 * 1024) {
    issue.value = t('fileTooBig')
    return
  }
  const mine = ++job
  file
    .text()
    .then((text) => {
      if (mine !== job) return
      const rows = parseSubtitles(text)
      if (!rows.length) throw Error()
      stopSpeech()
      stopTranslation()
      replace(rows)
      spans = [[0, END]]
      fromFile = true
      turnOn()
      advanced.value = false
      nextTick(showLine)
      translateNext()
    })
    .catch(() => {
      issue.value = t('badFile')
    })
}
function download() {
  const rows = cues.value.map((c) => ({
    ...c,
    start: Math.max(0, c.start + offset.value),
    end: Math.max(0.08, c.end + offset.value),
  }))
  const url = URL.createObjectURL(
    new Blob([subtitleText(rows, cues.value.map(translation), format.value)], {
      type: format.value === 'vtt' ? 'text/vtt;charset=utf-8' : 'text/plain;charset=utf-8',
    }),
  )
  const el = document.createElement('a')
  el.href = url
  el.download = 'NabuCast-' + props.track.show.id + '-' + source.value + '.' + format.value
  el.click()
  setTimeout(() => URL.revokeObjectURL(url), 20000)
}
function setOffset() {
  offset.value = Math.max(-3600, Math.min(3600, Number(offset.value) || 0))
  dirty = true
}
function setTranslation(cue, text, final) {
  cue.tr = { ...cue.tr, [target.value]: { text, final } }
  dirty = true
}
function editLine(i) {
  follow.value = false
  edit.value = cues.value[i]
  change.value = edit.value.text
  correction.value = translation(edit.value)
}
function applyEdit() {
  const cue = edit.value,
    text = change.value.trim(),
    translated = correction.value.trim()
  if (!text) return
  const changed = text !== cue.text,
    corrected = translated !== translation(cue)
  cue.text = text
  // A corrected line is translated again, unless its translation was corrected by hand.
  if (changed) delete cue.tr
  if (translated && (corrected || !changed)) {
    setTranslation(cue, translated, true)
    if (corrected) cue.tr[target.value].hand = true
  }
  dirty = true
  edit.value = null
  translateNext()
}
function translationFailed(mine) {
  if (mine !== translationJob) return
  const local = engine.value === 'local'
  stopTranslation()
  // Chrome's own translator stands in where the local model cannot run and it is ready to use.
  if (local && chromeStatus.value === 'available') {
    mode.value = 'chrome'
    return
  }
  paused.value = true
  translationIssue.value = local
    ? t('translateFailLocal')
    : t('translateFailChrome')
}
// Takes one job at a time, so a jump of the listener changes what comes next.
async function translateNext() {
  if (disposed || !settings.on || paused.value || !wanted.value || auto.value !== 'on') return
  if (working) return
  const local = engine.value === 'local'
  if (!local && !['available', 'downloadable', 'downloading'].includes(chromeStatus.value)) return
  const next = nextJob(toRaw(cues.value), {
    time: props.position - offset.value,
    target: target.value,
    closed: (cue) => cue !== live?.last,
    single: !local,
  })
  if (!next) {
    // The model leaves memory once nothing more can come.
    if (translating.value && !stage.value) {
      stopTranslation()
      save()
    }
    return
  }
  const mine = translationJob
  translating.value = true
  working = next
  const done = (texts) => {
    working = null
    next.lines.forEach((cue, i) => {
      const line = reactive(cue)
      if (!line.tr?.[target.value]?.hand) setTranslation(line, texts[i], next.final)
    })
    translateNext()
  }
  try {
    const lines = next.lines.map((c) => c.text)
    if (local) {
      if (!mt) {
        mt = new Worker(new URL('../workers/translate.js', import.meta.url), { type: 'module' })
        const code = target.value
        ready = new Promise((resolve, reject) => {
          mt.onerror = reject
          mt.onmessage = ({ data }) => {
            if (data.error) reject()
            else if (data.loaded) modelMB.value = Math.round(data.loaded / 1048576)
            else if (data.ready) resolve()
          }
        })
        mt.postMessage({
          init: true,
          source: mtCode(source.value),
          target: mtCode(code),
          control: mtControl(code),
        })
      }
      await ready
      if (mine !== translationJob) return
      modelMB.value = 0
      const result = await new Promise((resolve, reject) => {
        mt.onerror = reject
        mt.onmessage = ({ data }) => (data.error ? reject() : resolve(data.result))
        mt.postMessage({ lines, final: next.final })
      })
      if (mine === translationJob) done(result)
    } else {
      if (!translator) {
        abort = new AbortController()
        const instance = await globalThis.Translator.create({
          sourceLanguage: source.value,
          targetLanguage: target.value,
          signal: abort.signal,
        })
        if (mine !== translationJob) return instance.destroy()
        translator = instance
      }
      const text = await chromeTranslate(translator, lines[0], abort.signal)
      if (mine === translationJob) done([text])
    }
  } catch {
    if (mine === translationJob) {
      working = null
      translationFailed(mine)
    }
  }
}
function pauseTranslation() {
  paused.value = !paused.value
  translationIssue.value = ''
  if (paused.value) stopTranslation()
  else translateNext()
}
onBeforeUnmount(() => {
  stopSpeech()
  save()
  stopTranslation()
  disposed = true
  clearInterval(timer)
  removeEventListener('pagehide', save)
})
</script>
<template>
  <button v-if="!open && auto === 'held' && playing && settings.on" class="subtitle-live" @click="release">
    <bdi>{{ t('saver') }}</bdi>
  </button>
  <button v-else-if="!open && voiceIssue" class="subtitle-live" @click="open = true">
    <bdi>{{ voiceIssue }}</bdi>
  </button>
  <button
    v-else-if="shown && !open && line"
    class="subtitle-live"
    @click="open = true"
    :aria-label="t('openTranscript')"
  >
    <bdi v-for="(row, i) in overlayRows" :key="i" dir="auto">{{ row.text }}</bdi>
  </button>
  <button
    v-else-if="shown && !open && playing && stage && !cues.length"
    class="subtitle-live"
    @click="open = true"
  >
    <bdi>{{ waitingNote }}</bdi>
  </button>
  <dialog
    ref="dialog"
    class="subtitle-dialog"
    :aria-label="t('captionsFull')"
    @cancel.prevent="open = false"
    @close="open = false"
  >
    <div class="sub-head">
      <Captions />
      <div>
        <h2>{{ t('captionsFull') }}</h2>
        <small dir="auto">{{ episode.title }}</small>
      </div>
      <button class="icon" @click="open = false" :aria-label="t('close')"><X /></button>
    </div>
    <div class="sub-body">
      <div class="sub-bar">
        <button :aria-pressed="shown" @click="toggleCaptions">
          <Captions />{{ shown ? t('captionsOn') : t('captionsOff') }}
        </button>
        <template v-if="cues.length">
          <button @click="advanced = !advanced">
            <FileUp />{{ advanced ? t('closeSettings') : t('sourceSettings') }}
          </button>
          <button @click="download"><Download />{{ t('download') }}</button>
          <div class="sort">
            <select :aria-label="t('fileFormat')" v-model="format">
              <option value="srt">SRT</option>
              <option value="vtt">VTT</option>
              <option value="txt">TXT</option>
            </select>
          </div>
        </template>
      </div>
      <div class="sub-bar">
        <CaptionViewPicker />
        <label v-if="opensItself" class="sub-check"
          ><input type="checkbox" v-model="autoWindow" />{{ t('autoWindow') }}</label
        >
      </div>
      <div v-if="voiceAvailable" class="sub-voice">
        <div class="sub-bar">
          <button :aria-pressed="voiceOn" @click="voice.toggle">
            <LoaderCircle v-if="voiceLoading" class="spin" /><Speech v-else />{{
              voiceOn ? t('voiceIsOn') : t('readAloud')
            }}
          </button>
          <div class="sort">
            <select v-model="voiceName" :aria-label="t('speaker')">
              <option v-for="[id, label] in voiceChoices" :key="id" :value="id">{{ label }}</option>
            </select>
          </div>
          <span v-if="voiceMB" role="status">{{ t('voiceProgress', { n: num(voiceMB) }) }}</span>
        </div>
        <div class="sub-levels">
          <label
            ><span>{{ t('voiceVolume') }}<output>{{ percent(Math.round(voiceLoud * 100)) || num(0) }}</output></span
            ><input v-model.number="voiceLoud" type="range" min="0" max="2" step="0.05"
          /></label>
          <label
            ><span>{{ t('originalVolume') }}<output>{{ percent(Math.round(voiceUnder * 100)) || num(0) }}</output></span
            ><input v-model.number="voiceUnder" type="range" min="0" max="0.6" step="0.02"
          /></label>
        </div>
        <p v-if="voiceIssue" class="sub-error" role="alert">{{ voiceIssue }}</p>
        <p v-if="voiceSlow && !voiceByDevice" class="muted" role="status">
          {{ t('voiceSlow') }}
        </p>
        <small v-if="voiceByDevice">{{ t('voiceAboutDevice') }}</small>
        <small v-else
          >{{ t('voiceAbout') }}
          <a
            href="https://huggingface.co/alitaherimotlagh/cilla-mini-fa-en"
            target="_blank"
            rel="noopener noreferrer"
            >Cilla Mini</a
          >
          {{ t('voiceLicence') }}
          <a
            href="https://creativecommons.org/licenses/by-nc/4.0/"
            target="_blank"
            rel="noopener noreferrer license"
            >CC BY-NC 4.0</a
          >
          {{ t('voiceTerms') }}</small
        >
      </div>
      <div v-if="!cues.length || advanced" class="sub-settings">
        <p>
          {{ t('autoNote') }}
        </p>
        <div v-if="kept" class="sub-bar">
          <button @click="remove">{{ t('removeText') }}</button>
        </div>
        <label class="sub-field"
          >{{ t('spokenLanguage') }}
          <div class="sort">
            <select v-model="source" :aria-label="t('spokenLanguage')">
              <option v-for="code in audioLanguages" :key="code" :value="code">
                {{ languageName(code, true) }}{{ packs[code] ? '' : ' · ' + t('textOnly') }}
              </option>
            </select>
          </div>
        </label>
        <label class="sub-check"
          ><input type="checkbox" v-model="settings.enhanced" :disabled="!!stage" />{{ t('enhanced') }}</label
        >
        <p v-if="canRecognize">
          {{ t('modelNote', { n: num(Object.keys(packs).length) }) }}
        </p>
        <p v-else>{{ t('noModel') }}</p>
        <div class="sub-bar">
          <button class="primary" v-if="canRecognize" :disabled="!!stage" @click="startSpeech()">
            <Captions />{{ cues.length ? t('rebuild') : t('build') }}
          </button>
          <button v-if="canRecognize" :disabled="!!stage" @click="audioFile.click()">{{ t('myAudio') }}</button>
          <button :disabled="!!stage" @click="textFile.click()">{{ t('importFile') }}</button>
        </div>
        <input
          type="file"
          hidden
          ref="audioFile"
          accept="audio/*,.mp3,.m4a,.wav"
          @change="upload($event, 'audio')"
        />
        <input
          type="file"
          hidden
          ref="textFile"
          accept=".srt,.vtt,text/vtt"
          @change="upload($event, 'text')"
        />
        <small
          >{{ t('streamNote') }}</small
        >
        <label class="sub-field" v-if="cues.length"
          >{{ t('offset') }}
          <input type="number" v-model.number="offset" min="-3600" max="3600" step=".5" @change="setOffset" />
        </label>
      </div>
      <div v-if="stage" class="sub-progress" role="status">
        <LoaderCircle class="spin" /> {{ stageMessage }} {{ percent(progress)
        }}<button @click="toggleCaptions">{{ t('stop') }}</button>
      </div>
      <p v-if="issue" role="alert" class="sub-error">{{ issue }}</p>
      <p v-if="notice" class="muted" role="status">{{ notice }}</p>
      <template v-if="cues.length">
        <EpisodeSummary
          :track="track"
          :cues="cues"
          :source="source"
          :target="target"
          :duration="duration"
          :busy="!!stage"
          @whole="startSpeech()"
        />
        <div class="sub-translate">
          <div class="sub-bar">
            <Languages />
            <div class="sort">
              <select v-model="target" :aria-label="t('translateTo')">
                <option :value="source">{{ t('noTranslation') }}</option>
                <option v-for="code in allTargets" :value="code" :key="code">
                  {{ languageName(code, true) }}
                </option>
              </select>
            </div>
            <div class="sort">
              <select v-model="mode" :aria-label="t('engine')" @change="settings.mode = mode">
                <option value="local">{{ t('localEngine') }}</option>
                <option value="chrome">Google Chrome</option>
              </select>
            </div>
          </div>
          <template v-if="wanted">
            <small v-if="engine === 'local'"
              >{{ t('localEngineNote') }}</small
            >
            <small v-else>{{
              (mode === 'local' ? t('localMissing') + ' ' : '') +
              (chromeStatus === 'unavailable'
                ? t('chromeOff')
                : chromeStatus === 'available'
                  ? t('chromeReady')
                  : t('chromeMay'))
            }}</small>
            <div class="sub-bar">
              <LoaderCircle v-if="translating" class="spin" />{{
                modelMB ? t('megabytes', { n: num(modelMB) }) + ' · ' : ''
              }}{{ t('translated', { n: num(translatedCount), total: num(cues.length) }) }}<button
                v-if="translating || paused"
                @click="pauseTranslation"
              >
                {{ paused ? t('resumeTranslation') : t('stopTranslation') }}
              </button>
            </div>
          </template>
          <a :href="googleLink(cues[selected].text, source, target)" target="_blank" rel="noopener noreferrer"
            >{{ t('openGoogle') }}</a
          >
          <small>{{ t('googleNote') }}</small>
          <p v-if="translationIssue" class="sub-error" role="alert">{{ translationIssue }}</p>
        </div>
        <div class="sub-bar">
          <label class="sub-find"
            ><Search /><input
              type="search"
              :placeholder="t('searchText')"
              v-model="filter"
              :aria-label="t('searchText')"
          /></label>
          <button :aria-pressed="follow" @click="follow = !follow">
            {{ follow ? t('followingPlayback') : t('followPlayback') }}
          </button>
        </div>
        <div
          v-show="open"
          ref="transcript"
          class="transcript"
          @wheel="follow = false"
          @touchmove="follow = false"
        >
          <article
            v-for="i in visible"
            :key="i"
            v-memo="[
              active === i,
              cues[i],
              cues[i].text,
              translation(cues[i]),
              edit === cues[i],
              edit === cues[i] ? change : null,
              edit === cues[i] ? correction : null,
              offset,
            ]"
            :aria-current="active === i"
          >
            <button class="sub-time" dir="ltr" @click="emit('seek', Math.max(0, cues[i].start + offset))">
              {{ timeLabel(cues[i].start + offset) }}
            </button>
            <div v-if="edit === cues[i]" class="sub-edit">
              <textarea v-model="change" dir="auto" :aria-label="t('editSpeech')" maxlength="900" />
              <textarea
                v-model="correction"
                dir="auto"
                :placeholder="t('editTranslation')"
                :aria-label="t('editTranslation')"
                maxlength="1000"
              />
              <div class="sub-bar">
                <button @click="applyEdit"><Check />{{ t('save') }}</button
                ><button @click="change = polish(cues[i].raw, source)">{{ t('tidy') }}</button
                ><button @click="edit = null">{{ t('cancel') }}</button>
              </div>
            </div>
            <button v-else class="sub-line" @click="emit('seek', Math.max(0, cues[i].start + offset))">
              <bdi dir="auto">{{ cues[i].text }}</bdi><bdi v-if="translation(cues[i])" dir="auto">{{
                translation(cues[i])
              }}</bdi>
            </button>
            <button class="icon" @click="editLine(i)" :aria-label="t('editLine')"><Pencil /></button>
          </article>
          <p v-if="!visible.length">{{ t('nothingInText') }}</p>
        </div>
      </template>
    </div>
    <div class="sub-foot">
      <button class="main-play" @click="emit('toggle')" :aria-label="playing ? t('pause') : t('play')">
        <component :is="playing ? Pause : Play" fill="currentColor" />
      </button>
      <input
        type="range"
        min="0"
        :max="duration"
        :value="position"
        dir="ltr"
        :aria-label="t('position')"
        @input="emit('seek', +$event.target.value)"
      />
      <span dir="ltr">{{ timeLabel(position) }}</span>
    </div>
  </dialog>
</template>
