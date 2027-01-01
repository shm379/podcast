<script setup>
import { LoaderCircle, Sparkles } from 'lucide-vue-next'
import { isInterface } from '../../shared/interface.mjs'
import { mtCode, mtCodes, mtControl } from '../../shared/subtitles.mjs'
import {
  canSummarize,
  coverage,
  needsEnglish,
  parseSummary,
  passages,
  sentences,
  summaryKey,
} from '../../shared/summary.mjs'

const props = defineProps({
  track: { type: Object, required: true },
  cues: { type: Array, required: true },
  source: { type: String, required: true },
  target: { type: String, required: true },
  duration: Number,
  busy: Boolean,
})
const emit = defineEmits(['whole'])
const { t, num, percent } = useLanguage()
// A listener reads the summary in the language they chose for captions.
const language = computed(() => (mtCodes.includes(mtCode(props.target)) ? props.target : 'en'))
const key = computed(() => summaryKey(props.track.show, props.track.episode, language.value))
const stage = ref(''),
  progress = ref(0),
  issue = ref(''),
  summary = ref(null),
  supported = ref(true)
const share = computed(() => coverage(props.cues, props.duration))
const whole = computed(() => share.value > 0.93)
const readable = computed(() => !needsEnglish(props.source) || mtCodes.includes(mtCode(props.source)))
const offered = canSummarize(globalThis.navigator)
// One that was already made for everybody spares the download of the model.
const { ready, find, prepare } = useInsights()
watch([ready, () => props.track.show.id, language], ([, id, code]) => isInterface(code) && prepare(id, code), {
  immediate: true,
})
const made = computed(() => {
  const value = find(props.track.show, props.track.episode, language.value)?.summary
  return value?.lead ? { lead: value.lead, points: value.points || [], part: 1 } : null
})
let job = 0,
  workers = []
const message = computed(
  () =>
    ({
      english: t('sumEnglish'),
      model: t('sumModel'),
      summary: t('sumWriting'),
      translate: t('sumTranslate'),
    })[stage.value],
)
watch(
  [key, made],
  () => {
    stop()
    issue.value = ''
    try {
      summary.value = JSON.parse(localStorage.getItem(key.value)) || made.value
    } catch {
      summary.value = made.value
    }
  },
  { immediate: true },
)
onMounted(async () => {
  supported.value = !!(await navigator.gpu?.requestAdapter().catch(() => null))
})
onBeforeUnmount(stop)

// Ending a Worker is what gives its memory back, so each one lives only for its own step.
function stop() {
  ++job
  for (const worker of workers) worker.terminate()
  workers = []
  stage.value = ''
  progress.value = 0
}
function talk(worker, handle) {
  workers.push(worker)
  return new Promise((resolve, reject) => {
    worker.onerror = () => reject(Error(stage.value))
    worker.onmessage = ({ data }) => {
      try {
        const done = handle(data)
        if (done !== undefined) resolve(done)
      } catch (e) {
        reject(e)
      }
    }
  }).finally(() => worker.terminate())
}
function translate(texts, from, to) {
  const worker = new Worker(new URL('../workers/translate.js', import.meta.url), { type: 'module' })
  const out = []
  let started = false
  const next = () => {
    if (out.length === texts.length) return out
    const text = texts[out.length]
    worker.postMessage({ index: out.length, text, lines: [text], final: true })
  }
  const result = talk(worker, (data) => {
    if (data.ready) started = true
    // One line that the model cannot translate stays as it is, and the rest goes on.
    else if (data.error && started) out.push(texts[out.length])
    else if (data.error) throw Error(stage.value)
    else if (data.result) out.push([data.result].flat()[0])
    else return
    progress.value = Math.floor((out.length / texts.length) * 100)
    return next()
  })
  worker.postMessage({
    init: true,
    source: mtCode(from),
    target: mtCode(to),
    control: mtControl(to),
  })
  return result
}
function read(title, rows) {
  const worker = new Worker(new URL('../workers/summarize.js', import.meta.url), { type: 'module' })
  let part = 0,
    parts = 1
  const result = talk(worker, (data) => {
    if (data.error) throw Error(data.error)
    if (data.total) progress.value = Math.floor((data.loaded / data.total) * 100)
    if (data.stage) {
      stage.value = data.stage
      progress.value = 0
    }
    if (data.part) [part, parts] = [data.part - 1, data.parts]
    if (data.read) progress.value = Math.floor(((part + data.read) / parts) * 100)
    return data.summary
  })
  worker.postMessage({ title, rows })
  return result
}
async function start() {
  stop()
  const mine = job
  const saved = key.value
  const part = whole.value ? 1 : share.value
  issue.value = ''
  try {
    let title = props.track.episode.title,
      rows = passages(props.cues)
    if (needsEnglish(props.source)) {
      stage.value = 'english'
      ;[title, ...rows] = await translate([title, ...rows], props.source, 'en')
      if (mine !== job) return
    }
    stage.value = 'model'
    progress.value = 0
    let { lead, points } = parseSummary(await read(title, rows))
    if (mine !== job) return
    if (!lead && !points.length) throw Error('summary')
    if (language.value !== 'en') {
      stage.value = 'translate'
      progress.value = 0
      // Whole sentences go in, and each one finds its way back to its own line.
      const groups = [lead, ...points].map(sentences)
      const flat = await translate(groups.flat(), 'en', language.value)
      if (mine !== job) return
      const lines = groups.map((group) => flat.splice(0, group.length).join(' '))
      lead = lines[0]
      points = lines.slice(1)
    }
    summary.value = { lead, points, part }
    try {
      localStorage.setItem(saved, JSON.stringify(summary.value))
    } catch {}
    stop()
  } catch (e) {
    if (mine !== job) return
    stop()
    if (e.message === 'gpu') supported.value = false
    else
      issue.value =
        {
          english: t('sumFailEnglish'),
          model: t('sumFailModel'),
          translate: t('sumFailTranslate'),
        }[e.message] || t('sumFail')
  }
}
</script>
<template>
  <section v-if="offered || summary" class="sub-translate sub-summary" :aria-label="t('sumLabel')">
    <template v-if="summary">
      <strong>{{
        summary.part < 1 ? t('sumPart', { n: num(Math.round(summary.part * 100)) }) : t('sumTitle')
      }}</strong>
      <p v-if="summary.lead" dir="auto">{{ summary.lead }}</p>
      <ul v-if="summary.points.length">
        <li v-for="point in summary.points" :key="point" dir="auto">
          {{ point }}
        </li>
      </ul>
      <small>{{ t('sumNote') }}</small>
    </template>
    <div v-if="stage" class="sub-bar" role="status">
      <LoaderCircle class="spin" />{{ message }} {{ percent(progress)
      }}<button @click="stop">{{ t('stop') }}</button>
    </div>
    <template v-else-if="!offered" />
    <template v-else-if="!supported">
      <small
        >{{ t('sumNoGpu') }}</small
      >
    </template>
    <template v-else-if="readable">
      <div class="sub-bar">
        <button class="primary" :disabled="busy" @click="start">
          <Sparkles />{{ summary ? t('sumAgain') : t('sumTitle') }}
        </button>
        <button v-if="!whole" :disabled="busy" @click="emit('whole')">{{ t('sumWholeFirst') }}</button>
      </div>
      <small v-if="busy">{{ t('sumBusy') }}</small>
      <small v-else-if="!whole">
        {{ t('sumShare', { n: num(Math.round(share * 100)) }) }}
      </small>
      <small v-if="!summary">
        {{ t('sumDownload') }}
      </small>
    </template>
    <p v-if="issue" class="sub-error" role="alert">{{ issue }}</p>
  </section>
</template>
<style scoped>
.sub-summary p,
.sub-summary li {
  line-height: 1.95;
}
.sub-summary ul {
  margin-block: 8px;
  padding-inline-start: 20px;
  list-style: disc;
}
.sub-summary li + li {
  margin-top: 5px;
}
</style>
