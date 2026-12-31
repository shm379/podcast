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
} from 'lucide-vue-next'
import { fa } from '../../shared/lists.mjs'
import { asrLanguage, packs } from '../../shared/asr-languages.mjs'
import { languageName } from '../../shared/languages.mjs'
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
import { viewRows, windowKind } from '../../shared/caption-view.mjs'

const props = defineProps({
  track: { type: Object, required: true },
  playing: Boolean,
  position: Number,
  duration: Number,
})
const open = defineModel('open', { type: Boolean, default: false })
const emit = defineEmits(['seek', 'toggle'])
const dialog = ref(),
  transcript = ref(),
  audioFile = ref(),
  textFile = ref()
const episode = props.track.episode
const source = ref(asrLanguage(props.track.show.language || 'fa'))
const target = ref(source.value === 'fa' ? 'en' : 'fa')
const enhanced = ref(true),
  mode = ref('chrome'),
  chromeStatus = ref('checking')
const stage = ref(''),
  issue = ref(''),
  progress = ref(0),
  advanced = ref(false)
const translating = ref(false),
  translated = ref({}),
  translationIssue = ref(''),
  modelMB = ref(0)
const cues = ref([]),
  follow = ref(true),
  filter = ref(''),
  edit = ref(-1),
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
const active = computed(() => currentCue(cues.value, props.position - offset.value))
const line = computed(() => cues.value[active.value])
const { mode: view, auto: autoWindow } = useCaptionView()
const lineTranslation = computed(() => translated.value[active.value])
const overlayRows = computed(() => viewRows(view.value, line.value?.text, lineTranslation.value))
const canAuto = windowKind(globalThis.window) === 'document' && !!globalThis.navigator?.mediaSession
defineExpose({ line, lineTranslation })
const selected = computed(() => {
  if (active.value >= 0) return active.value
  const next = cues.value.findIndex((c) => c.start >= props.position - offset.value)
  return next < 0 ? Math.max(0, cues.value.length - 1) : next
})
const visible = computed(() => {
  const q = filter.value.trim().toLowerCase()
  return cues.value
    .map((c, i) => i)
    .filter((i) => !q || (cues.value[i].text + ' ' + (translated.value[i] || '')).toLowerCase().includes(q))
})
const stageMessage = computed(
  () =>
    ({
      source: 'در حال بررسی دسترسی صدا',
      decode: 'در حال آماده‌سازی فایل',
      model: 'در حال دریافت و آماده‌سازی مدل TinyASR',
      speech: 'در حال تبدیل گفتار روی دستگاه',
    })[stage.value],
)
const sourceKey = 'nabucast:transcript:' + props.track.show.id + ':' + episode.date + ':' + episode.title
const streaming = ref(false)
let asr,
  mt,
  abort,
  translator,
  job = 0,
  translationJob = 0,
  availabilityCheck = 0,
  disposed = false
const saved = ref(false),
  overlay = ref(true)
function compare(a, b) {
  return languageName(a).localeCompare(languageName(b), 'fa')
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
    if (globalThis.Translator)
      status = await globalThis.Translator.availability({
        sourceLanguage: source.value,
        targetLanguage: target.value,
      })
  } catch {}
  if (mine === availabilityCheck) chromeStatus.value = status
}
watch([source, target], () => {
  if (target.value === source.value) target.value = source.value === 'fa' ? 'en' : 'fa'
  stopTranslation()
  translated.value = {}
  translationIssue.value = ''
  availability()
})
onMounted(() => {
  availability()
  try {
    saved.value = !!localStorage.getItem(sourceKey)
  } catch {}
})
function save() {
  try {
    localStorage.setItem(
      sourceKey,
      JSON.stringify({
        source: source.value,
        target: target.value,
        cues: cues.value,
        translated: translated.value,
        offset: offset.value,
      }),
    )
    saved.value = true
    notice.value = 'متن و ترجمه در همین مرورگر ذخیره شد.'
  } catch {
    notice.value = 'فضای کافی نیست. فایل زیرنویس را دریافت کنید.'
  }
}
function restore() {
  try {
    const item = JSON.parse(localStorage.getItem(sourceKey))
    if (!Array.isArray(item.cues) || !item.cues.length) throw Error()
    stopSpeech()
    stopTranslation()
    source.value = item.source
    target.value = item.target
    replace(item.cues)
    offset.value = Number(item.offset) || 0
    nextTick(() => {
      translated.value = item.translated || {}
      showLine()
    })
  } catch {
    notice.value = 'متن ذخیره‌شده قابل خواندن نیست.'
  }
}
function remove() {
  try {
    localStorage.removeItem(sourceKey)
    saved.value = false
    notice.value = 'نسخهٔ ذخیره‌شده از این دستگاه پاک شد.'
  } catch {}
}
function replace(rows) {
  cues.value = rows
  translated.value = {}
  issue.value = translationIssue.value = notice.value = filter.value = ''
  follow.value = true
  edit.value = -1
  offset.value = 0
}
function stopSpeech() {
  ++job
  streaming.value = false
  asr?.terminate()
  asr = undefined
  stage.value = ''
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
  translating.value = false
  modelMB.value = 0
}
function failure(code) {
  stopSpeech()
  issue.value =
    {
      source:
        'مرورگر نتوانست صدای ناشر را برای پردازش بخواند. دسترسی ناشر یا شبکه را بررسی کنید یا فایل صوتی خود را انتخاب کنید.',
      model: 'بارگیری مدل انجام نشد. اتصال اینترنت و پشتیبانی WebAssembly را در مرورگر به‌روز بررسی کنید.',
      format: 'این صدا به صورت MP3 خوانده نشد. فایل صوتی یا زیرنویس را انتخاب کنید.',
      speech: 'پردازش متوقف شد. از فایل MP3 یا حالت سریع استفاده کنید.',
      decode: 'این فایل قابل خواندن نیست یا برای حافظهٔ این دستگاه بزرگ است. نسخهٔ MP3 را امتحان کنید.',
      empty: 'گفتاری شناسایی نشد. زبان برنامه را بررسی کنید.',
    }[code] || 'پردازش در این مرورگر ممکن نشد.'
}
async function startSpeech(file) {
  if (stage.value || !canRecognize.value) return
  stopTranslation()
  const mine = ++job
  streaming.value = false
  const language = source.value
  issue.value = notice.value = ''
  stage.value = 'source'
  progress.value = 0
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
    asr.onmessage = ({ data }) => {
      if (mine !== job || disposed) return
      if (data.error) return failure(data.error)
      if (data.stage) stage.value = data.stage
      if (data.percent != null) progress.value = data.percent
      if (data.cues?.length) {
        if (!received) {
          stopTranslation()
          replace([])
          received = true
          streaming.value = true
          advanced.value = false
        }
        cues.value.push(...data.cues)
      }
      if (data.done) {
        if (!received) failure('empty')
        else {
          stopSpeech()
          notice.value = 'تبدیل گفتار کامل شد.'
        }
      }
    }
    asr.onerror = () => {
      if (mine === job) failure(stage.value)
    }
    asr.postMessage(
      {
        language,
        enhanced: enhanced.value,
        source: episode.audio,
        local: pcm ? null : file,
        pcm,
        duration: props.duration,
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
    issue.value = 'فایل زیرنویس باید کوچک‌تر از ۴ مگابایت باشد.'
    return
  }
  const mine = ++job
  file
    .text()
    .then((text) => {
      if (mine !== job) return
      const rows = parseSubtitles(text)
      if (!rows.length) throw Error()
      stopTranslation()
      replace(rows)
      advanced.value = false
      nextTick(showLine)
    })
    .catch(() => {
      issue.value = 'زمان‌بندی معتبری در فایل SRT یا VTT پیدا نشد.'
    })
}
function download() {
  const rows = cues.value.map((c) => ({
    ...c,
    start: Math.max(0, c.start + offset.value),
    end: Math.max(0.08, c.end + offset.value),
  }))
  const url = URL.createObjectURL(
    new Blob([subtitleText(rows, translated.value, format.value)], {
      type: format.value === 'vtt' ? 'text/vtt;charset=utf-8' : 'text/plain;charset=utf-8',
    }),
  )
  const el = document.createElement('a')
  el.href = url
  el.download = 'NabuCast-' + props.track.show.id + '-' + source.value + '.' + format.value
  el.click()
  setTimeout(() => URL.revokeObjectURL(url), 20000)
}
function editLine(i) {
  stopTranslation()
  follow.value = false
  edit.value = i
  change.value = cues.value[i].text
  correction.value = translated.value[i] || ''
}
function applyEdit(i) {
  if (!change.value.trim()) return
  if (change.value.trim() !== cues.value[i].text && correction.value === (translated.value[i] || ''))
    correction.value = ''
  cues.value[i].text = change.value.trim()
  if (correction.value.trim()) translated.value[i] = correction.value.trim()
  else delete translated.value[i]
  edit.value = -1
  notice.value = 'ویرایش شد. برای نگهداری، متن را ذخیره کنید.'
}
async function translate(single = false) {
  if (!cues.value.length || translating.value) return
  stopTranslation()
  const mine = translationJob
  translating.value = true
  translationIssue.value = ''
  const src = source.value,
    dst = target.value
  const pending = new Set(
    cues.value.map((_, i) => i).filter((i) => (single ? i === selected.value : !translated.value[i])),
  )
  const live = !single && stage.value === 'speech' && !!asr && streaming.value
  let queued = cues.value.length
  // Wait only when translating a growing transcript. A single-line request always completes immediately.
  async function more() {
    while (live && stage.value && !pending.size && mine === translationJob && queued === cues.value.length)
      await new Promise((resolve) => setTimeout(resolve, 180))
    while (live && mine === translationJob && queued < cues.value.length) pending.add(queued++)
    return pending.size > 0 && mine === translationJob
  }
  const next = () => {
    const i = pending.has(active.value) ? active.value : pending.values().next().value
    pending.delete(i)
    return i
  }
  const fail = () => {
    if (mine !== translationJob) return
    translationIssue.value =
      mode.value === 'chrome'
        ? 'این جفت زبان در مرورگر آماده نیست. ترجمهٔ محلی یا پیوند Google Translate را امتحان کنید.'
        : 'مدل ترجمه بارگیری یا اجرا نشد. حافظه و اینترنت دستگاه را بررسی کنید.'
    stopTranslation()
  }
  if (!pending.size && !live) {
    stopTranslation()
    return
  }
  try {
    if (mode.value === 'chrome') {
      abort = new AbortController()
      const { signal } = abort
      const instance = await globalThis.Translator.create({
        sourceLanguage: src,
        targetLanguage: dst,
        signal,
      })
      if (mine !== translationJob) {
        instance.destroy()
        return
      }
      translator = instance
      while (await more()) {
        if (mine !== translationJob) return
        const i = next()
        const result = await chromeTranslate(instance, cues.value[i].text, signal)
        if (mine === translationJob) translated.value[i] = result
      }
      if (mine === translationJob) stopTranslation()
      availability()
    } else {
      mt = new Worker(new URL('../workers/translate.js', import.meta.url), { type: 'module' })
      mt.onerror = fail
      mt.onmessage = async ({ data }) => {
        if (mine !== translationJob || disposed) return
        if (data.error) return fail()
        if (data.loaded) {
          modelMB.value = Math.round(data.loaded / 1048576)
          return
        }
        if (data.result) translated.value[data.index] = data.result
        if (data.ready || data.result) {
          const proceed = await more()
          if (mine !== translationJob) return
          if (!proceed) {
            stopTranslation()
            return
          }
          const index = next()
          mt.postMessage({ index, text: cues.value[index].text })
        }
      }
      mt.postMessage({ init: true, source: mtCode(src), target: mtCode(dst), control: mtControl(dst) })
    }
  } catch {
    fail()
  }
}
onBeforeUnmount(() => {
  disposed = true
  stopSpeech()
  stopTranslation()
})
</script>
<template>
  <button
    v-if="overlay && !open && line"
    class="subtitle-live"
    @click="open = true"
    aria-label="باز کردن متن هم‌زمان"
  >
    <bdi v-for="(row, i) in overlayRows" :key="i" dir="auto">{{ row.text }}</bdi>
  </button>
  <dialog
    ref="dialog"
    class="subtitle-dialog"
    aria-label="متن و زیرنویس"
    @cancel.prevent="open = false"
    @close="open = false"
  >
    <div class="sub-head">
      <Captions />
      <div>
        <h2>متن و زیرنویس</h2>
        <small dir="auto">{{ episode.title }}</small>
      </div>
      <button class="icon" @click="open = false" aria-label="بستن"><X /></button>
    </div>
    <div class="sub-body">
      <div class="sub-bar" v-if="cues.length">
        <button @click="advanced = !advanced">
          <FileUp />{{ advanced ? 'بستن تنظیمات' : 'منبع و ترجمه' }}
        </button>
        <button :aria-pressed="overlay" @click="overlay = !overlay">
          <Captions />{{ overlay ? 'زیرنویس روشن' : 'زیرنویس خاموش' }}
        </button>
        <button @click="save">ذخیره روی دستگاه</button>
        <button @click="download"><Download />دریافت</button>
        <div class="sort">
          <select aria-label="قالب فایل" v-model="format">
            <option value="srt">SRT</option>
            <option value="vtt">VTT</option>
            <option value="txt">TXT</option>
          </select>
        </div>
      </div>
      <div class="sub-bar">
        <CaptionViewPicker />
        <label v-if="canAuto" class="sub-check"
          ><input type="checkbox" v-model="autoWindow" />با رفتن به تب دیگر پنجرهٔ شناور باز شود</label
        >
      </div>
      <div v-if="!cues.length || advanced" class="sub-settings">
        <div v-if="saved" class="sub-bar">
          <button @click="restore">باز کردن متن ذخیره‌شده</button
          ><button @click="remove">حذف نسخهٔ ذخیره‌شده</button>
        </div>
        <label class="sub-field"
          >زبان گفتار
          <div class="sort">
            <select v-model="source" :disabled="!!stage || translating" aria-label="زبان گفتار">
              <option v-for="code in audioLanguages" :key="code" :value="code">
                {{ languageName(code, true) }}{{ packs[code] ? '' : ' · فقط متن' }}
              </option>
            </select>
          </div>
        </label>
        <label class="sub-check"
          ><input type="checkbox" v-model="enhanced" :disabled="!!stage" />دقت بیشتر و اصلاح نگارشی</label
        >
        <p v-if="canRecognize">
          TinyASR برای {{ fa(Object.keys(packs).length) }} زبان روی همین دستگاه اجرا می‌شود. برای بار اول حدود
          ۳۵ تا ۴۳ مگابایت مدل دریافت می‌شود. صدای فایل محلی شما ارسال نمی‌شود.
        </p>
        <p v-else>برای این زبان مدل TinyASR نداریم. زبان گفتار را تغییر دهید یا زیرنویس را وارد کنید.</p>
        <div class="sub-bar">
          <button
            class="primary"
            v-if="canRecognize"
            :disabled="!!stage || translating"
            @click="startSpeech()"
          >
            <Captions />ساخت متن این قسمت
          </button>
          <button v-if="canRecognize" :disabled="!!stage || translating" @click="audioFile.click()">
            فایل صوتی من
          </button>
          <button :disabled="!!stage || translating" @click="textFile.click()">ورود SRT یا VTT</button>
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
          >پخش مستقیم برای پردازش به MP3 و اجازهٔ خواندن ناشر نیاز دارد. برای قسمت‌های طولانی فایل MP3 انتخاب
          کنید. ساخت متن جدید جای متن باز را می‌گیرد.</small
        >
        <label class="sub-field" v-if="cues.length"
          >تنظیم زمان زیرنویس به ثانیه
          <input
            type="number"
            v-model.number="offset"
            min="-3600"
            max="3600"
            step=".5"
            @change="offset = Math.max(-3600, Math.min(3600, Number(offset) || 0))"
          />
        </label>
      </div>
      <div v-if="stage" class="sub-progress" role="status">
        <LoaderCircle class="spin" /> {{ stageMessage }} {{ progress ? fa(progress) + '٪' : ''
        }}<button @click="stopSpeech">توقف</button>
      </div>
      <p v-if="issue" role="alert" class="sub-error">{{ issue }}</p>
      <p v-if="notice" class="muted" role="status">{{ notice }}</p>
      <template v-if="cues.length">
        <div class="sub-translate" v-if="!stage || streaming">
          <div class="sub-bar">
            <Languages />
            <div class="sort">
              <select v-model="target" aria-label="ترجمه به" :disabled="translating">
                <option v-for="code in allTargets" :value="code" :key="code">
                  {{ languageName(code, true) }}
                </option>
              </select>
            </div>
            <div class="sort">
              <select v-model="mode" aria-label="موتور ترجمه" :disabled="translating">
                <option value="chrome">Google Chrome</option>
                <option value="local">مدل محلی TinyTranslate</option>
              </select>
            </div>
          </div>
          <small v-if="mode === 'chrome'">{{
            chromeStatus === 'unavailable'
              ? 'ترجمهٔ داخلی Chrome برای این دستگاه یا زبان‌ها فعال نیست. از مدل محلی یا لینک گوگل استفاده کنید.'
              : chromeStatus === 'available'
                ? 'ترجمهٔ داخلی گوگل روی این دستگاه آماده است.'
                : 'Chrome ممکن است بستهٔ زبان را دانلود کند.'
          }}</small>
          <small v-else>{{
            canLocal
              ? 'مدل اختیاری ۸۲ زبان دارد. بار اول حدود ۴۵ مگابایت و برای هر زبان تازه حدود ۱۰ مگابایت دریافت می‌شود. متن روی دستگاه ترجمه می‌شود.'
              : 'این دو زبان در مدل محلی پشتیبانی نمی‌شوند.'
          }}</small>
          <div class="sub-bar">
            <template v-if="!translating">
              <button
                class="primary"
                :disabled="mode === 'chrome' ? ['unavailable', 'checking'].includes(chromeStatus) : !canLocal"
                @click="translate(false)"
              >
                {{ stage === 'speech' ? 'ترجمه هم‌زمان با ساخت متن' : 'ترجمهٔ متن' }}
              </button>
              <button
                :disabled="mode === 'chrome' ? ['unavailable', 'checking'].includes(chromeStatus) : !canLocal"
                @click="translate(true)"
              >
                فقط این سطر
              </button>
            </template>
            <template v-else
              ><LoaderCircle class="spin" />{{ modelMB ? fa(modelMB) + ' مگابایت · ' : ''
              }}{{ fa(Object.keys(translated).length) }} از {{ fa(cues.length)
              }}<button @click="stopTranslation">توقف ترجمه</button></template
            >
          </div>
          <a :href="googleLink(cues[selected].text, source, target)" target="_blank" rel="noopener noreferrer"
            >باز کردن سطر انتخابی در Google Translate</a
          >
          <small>با باز کردن این پیوند فقط متن همان سطر برای گوگل فرستاده می‌شود.</small>
          <p v-if="translationIssue" class="sub-error" role="alert">{{ translationIssue }}</p>
        </div>
        <div class="sub-bar">
          <label class="sub-find"
            ><Search /><input
              type="search"
              placeholder="جست‌وجو در متن"
              v-model="filter"
              aria-label="جست‌وجو در متن"
          /></label>
          <button :aria-pressed="follow" @click="follow = !follow">
            {{ follow ? 'همگام با پخش' : 'دنبال کردن پخش' }}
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
              translated[i],
              edit === i,
              edit === i ? change : null,
              edit === i ? correction : null,
              offset,
            ]"
            :aria-current="active === i"
          >
            <button class="sub-time" dir="ltr" @click="emit('seek', Math.max(0, cues[i].start + offset))">
              {{ timeLabel(cues[i].start + offset) }}
            </button>
            <div v-if="edit === i" class="sub-edit">
              <textarea v-model="change" dir="auto" aria-label="ویرایش گفتار" maxlength="900" />
              <textarea
                v-model="correction"
                dir="auto"
                placeholder="ویرایش ترجمه"
                aria-label="ویرایش ترجمه"
                maxlength="1000"
              />
              <div class="sub-bar">
                <button @click="applyEdit(i)"><Check />ثبت</button
                ><button @click="change = polish(cues[i].raw, source)">اصلاح متن</button
                ><button @click="edit = -1">انصراف</button>
              </div>
            </div>
            <button v-else class="sub-line" @click="emit('seek', Math.max(0, cues[i].start + offset))">
              <bdi dir="auto">{{ cues[i].text }}</bdi><bdi v-if="translated[i]" dir="auto">{{
                translated[i]
              }}</bdi>
            </button>
            <button class="icon" @click="editLine(i)" aria-label="ویرایش متن و ترجمه"><Pencil /></button>
          </article>
          <p v-if="!visible.length">چیزی پیدا نشد.</p>
        </div>
      </template>
    </div>
    <div class="sub-foot">
      <button class="main-play" @click="emit('toggle')" :aria-label="playing ? 'مکث' : 'پخش'">
        <component :is="playing ? Pause : Play" fill="currentColor" />
      </button>
      <input
        type="range"
        min="0"
        :max="duration"
        :value="position"
        dir="ltr"
        aria-label="زمان قسمت"
        @input="emit('seek', +$event.target.value)"
      />
      <span dir="ltr">{{ timeLabel(position) }}</span>
    </div>
  </dialog>
</template>
