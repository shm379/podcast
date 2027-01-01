<script setup>
import { LoaderCircle, Play, Pause, RotateCcw, RotateCw, Speech } from 'lucide-vue-next'
import { viewRows, wrapLine } from '../../shared/caption-view.mjs'

const props = defineProps({
  title: { type: String, default: '' },
  episode: { type: String, default: '' },
  text: { type: String, default: '' },
  translation: { type: String, default: '' },
  note: { type: String, default: '' },
  playing: Boolean,
  voice: { type: Object, default: undefined },
})
const emit = defineEmits(['toggle', 'jump'])
const opened = defineModel('opened', { type: Boolean, default: false })
const { mode, auto, kind } = useCaptionView()
const { lang, t } = useLanguage()
const host = shallowRef(),
  video = ref(),
  held = ref({ text: '', translation: '' })
// The last line stays through short silences. A window that blinks empty is hard to read.
watch(
  () => [props.text, props.translation],
  ([text, translation]) => {
    if (text) held.value = { text, translation }
  },
  { immediate: true },
)
watch(
  () => props.episode,
  () => (held.value = { text: props.text, translation: props.translation }),
)
const rows = computed(() => (props.note ? [] : viewRows(mode.value, held.value.text, held.value.translation)))
const idle = computed(() => props.note || '…')
let pip, canvas, primer

function dress(target) {
  const doc = target.document
  doc.documentElement.lang = lang.value
  doc.documentElement.dir = document.documentElement.dir
  doc.title = props.title
  for (const node of document.querySelectorAll('style, link[rel="stylesheet"]')) {
    const copy = doc.importNode(node, true)
    // The new document has no address of its own, so links are written out in full.
    if (node.href) copy.href = node.href
    doc.head.append(copy)
  }
}
async function show() {
  if (opened.value || !kind) return
  try {
    if (kind === 'document') {
      pip = await window.documentPictureInPicture.requestWindow({ width: 460, height: 230 })
      const current = pip
      dress(current)
      current.addEventListener('pagehide', () => {
        if (pip !== current) return
        pip = host.value = undefined
        opened.value = false
      })
      host.value = current.document.body
    } else {
      // Kept playing in advance: Safari only opens the window straight from the tap.
      if (video.value.paused) video.value.play().catch(() => {})
      await video.value.requestPictureInPicture()
    }
    opened.value = true
  } catch {
    opened.value = false
  }
}
function hide() {
  if (kind === 'document') pip?.close()
  else if (document.pictureInPictureElement === video.value) document.exitPictureInPicture().catch(() => {})
}
function paint() {
  if (!canvas) return
  const { width, height } = canvas,
    pen = canvas.getContext('2d')
  pen.fillStyle = '#101014'
  pen.fillRect(0, 0, width, height)
  pen.textAlign = 'center'
  pen.textBaseline = 'middle'
  const lines = []
  for (const row of rows.value.length ? rows.value : [{ text: idle.value, minor: true }]) {
    const size = row.minor ? 30 : 42
    const font = (row.minor ? 500 : 650) + ' ' + size + "px 'Vazirmatn Variable', Tahoma, sans-serif"
    pen.font = font
    for (const text of wrapLine(row.text, width - 56, (s) => pen.measureText(s).width, row.minor ? 2 : 4))
      lines.push({ text, font, size, color: row.minor || row.pending ? '#b9b7c4' : '#fff' })
  }
  const total = lines.reduce((sum, line) => sum + line.size * 1.5, 0)
  let y = Math.max(0, (height - total) / 2)
  for (const { text, font, size, color } of lines) {
    pen.font = font
    pen.fillStyle = color
    // The canvas has no dir="auto": the first strong letter of each row decides.
    pen.direction = /^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(text) ? 'rtl' : 'ltr'
    pen.fillText(text, width / 2, y + size * 0.75)
    y += size * 1.5
  }
}
watch([rows, idle], paint)
// Chrome on a computer asks for the window itself when the listener moves to another tab. The
// browser decides whether it may: the sound must be playing and the listener must have allowed it.
function register(on) {
  try {
    navigator.mediaSession?.setActionHandler('enterpictureinpicture', on ? show : null)
  } catch {}
}
watch(auto, register)
const left = () => (opened.value = false)
onMounted(() => {
  if (!kind) return
  register(auto.value)
  if (kind !== 'video') return
  canvas = Object.assign(document.createElement('canvas'), { width: 720, height: 300 })
  paint()
  document.fonts?.load("42px 'Vazirmatn Variable'").then(paint, () => {})
  video.value.srcObject = canvas.captureStream()
  video.value.play().catch(() => {})
  // A canvas stream carries a frame only when something is painted, and Safari misses those from
  // before the video started. The line is painted again until the video has a picture.
  primer = setInterval(() => (video.value?.readyState > 1 ? clearInterval(primer) : paint()), 200)
})
onBeforeUnmount(() => {
  clearInterval(primer)
  register(false)
  hide()
  for (const track of video.value?.srcObject?.getTracks() || []) track.stop()
})
defineExpose({ kind, toggle: () => (opened.value ? hide() : show()) })
</script>
<template>
  <video
    v-if="kind === 'video'"
    ref="video"
    class="pip-source"
    muted
    playsinline
    aria-hidden="true"
    tabindex="-1"
    @leavepictureinpicture="left"
  />
  <Teleport v-if="host" :to="host">
    <section class="pip-window">
      <div class="pip-lines" aria-live="off">
        <template v-if="rows.length">
          <bdi
            v-for="(row, i) in rows"
            :key="i"
            :class="{ minor: row.minor, pending: row.pending }"
            dir="auto"
            >{{ row.text }}</bdi
          >
        </template>
        <bdi v-else class="minor">{{ idle }}</bdi>
      </div>
      <div class="pip-bar">
        <CaptionViewPicker />
        <div class="pip-controls" dir="ltr">
          <button
            v-if="voice?.available"
            type="button"
            :aria-label="t('persianVoice')"
            :title="t('readAloud')"
            :aria-pressed="voice.on"
            @click="voice.toggle()"
          >
            <LoaderCircle v-if="voice.loading" class="spin" /><Speech v-else />
          </button>
          <button type="button" :aria-label="t('back15')" @click="emit('jump', -15)"><RotateCcw /></button>
          <button type="button" :aria-label="playing ? t('pause') : t('play')" @click="emit('toggle')">
            <component :is="playing ? Pause : Play" fill="currentColor" />
          </button>
          <button type="button" :aria-label="t('forward15')" @click="emit('jump', 15)"><RotateCw /></button>
        </div>
      </div>
    </section>
  </Teleport>
</template>
<style>
/* Laid out but invisible: browsers refuse picture-in-picture for a video that is not rendered. */
.pip-source {
  position: fixed;
  inset-block-end: 0;
  inset-inline-start: 0;
  width: 2px;
  height: 2px;
  opacity: 0;
  pointer-events: none;
}
.pip-window {
  position: fixed;
  inset: 0;
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
  background: #101014;
  color: #f8f7fb;
}
.pip-lines {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 14px 18px 6px;
  overflow: auto;
  text-align: center;
  line-height: 1.6;
  font-weight: 650;
  font-size: clamp(1rem, 4.6vw, 2.2rem);
}
.pip-lines::before,
.pip-lines::after {
  content: '';
  margin: auto;
}
.pip-lines bdi {
  overflow-wrap: anywhere;
}
.pip-lines .minor {
  font-size: 0.72em;
  font-weight: 500;
}
.pip-lines :is(.minor, .pending) {
  color: #b9b7c4;
}
.pip-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 12px;
  padding: 8px 12px 10px;
}
.pip-controls {
  display: flex;
  gap: 6px;
}
.pip-controls button {
  width: 36px;
  height: 36px;
  border-radius: 50%;
}
.pip-controls button[aria-pressed='true'] {
  background: #f8f7fb;
  color: #101014;
}
.pip-controls button:hover:not([aria-pressed='true']) {
  background: #fff2;
}
.pip-controls svg {
  width: 20px;
  height: 20px;
}
</style>
