const stamp = (value, sep = ',') => {
  const millis = Math.max(0, Math.round(value * 1000))
  return (
    [Math.floor(millis / 3600000), Math.floor(millis / 60000) % 60, Math.floor(millis / 1000) % 60]
      .map((n) => String(n).padStart(2, '0'))
      .join(':') +
    sep +
    String(millis % 1000).padStart(3, '0')
  )
}
export const timeLabel = (seconds) => stamp(seconds).slice(0, -4).replace(/^00:/, '')
export function polish(text, lang) {
  let out = text
    .normalize('NFC')
    .replace(/[\t\n\r ]+/g, ' ')
    .replace(/\s+([،؟؛,.!?。！？、])/gu, '$1')
    .trim()
  if (lang === 'fa')
    out = out
      .replace(/[يى]/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/\?/g, '؟')
      .replace(/,(?!\d)/g, '،')
      .replace(
        /(^|\s)(ن?می) (شود|کنم|کنی|کند|کنیم|کنید|کنند|روم|رود|رسد|خواهم|دانم|بینم|تواند)(?=[\s.،؛؟!]|$)/gu,
        '$1$2‌$3',
      )
  if (['ar', 'ur'].includes(lang)) out = out.replace(/\?/g, '؟')
  return out
}
// Segment at pauses and sentence boundaries, using model word times, never a fixed reading rate.
export function cuesFromWords(words, language, enhanced = true) {
  const cues = []
  let start = 0,
    end = 0,
    raw = ''
  function flush() {
    if (!raw.trim()) return
    const text = enhanced ? polish(raw, language) : raw.trim()
    if (text) cues.push({ start, end: Math.max(end, start + 0.08), raw: raw.trim(), text })
    raw = ''
  }
  for (const word of words) {
    if (typeof word.text !== 'string') continue
    if (!word.text.trim()) {
      if (word.text.includes('\n')) flush()
      continue
    }
    const s = Number(word.start),
      t = Number(word.end)
    if (!Number.isFinite(s) || !Number.isFinite(t) || s < 0 || t < s) continue
    if (raw && (s - end > 0.85 || s - start >= 6 || raw.length + word.text.length > 82)) flush()
    if (!raw) start = s
    raw += (raw && !word.join ? ' ' : '') + word.text
    end = t
    if (/[.?!؟。！？]$/u.test(raw) && end - start >= 1.5) flush()
  }
  flush()
  return cues
}
export function currentCue(cues, time) {
  let left = 0,
    right = cues.length
  while (left < right) {
    const mid = (left + right) >>> 1
    if (cues[mid].start <= time) left = mid + 1
    else right = mid
  }
  const i = left - 1
  return i >= 0 && time < cues[i].end + 0.15 ? i : -1
}
const seconds = (s) =>
  s
    .replace(',', '.')
    .split(':')
    .reduce((a, n) => a * 60 + Number(n), 0)
export function parseSubtitles(input) {
  const cues = []
  for (const block of input
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*\n/)) {
    const lines = block.trim().split('\n')
    const ix = lines.findIndex((s) => s.includes('-->'))
    if (ix < 0 || ix > 1) continue
    const stamp = lines[ix].match(
      /^((?:\d+:)?\d{2}:\d{2}[.,]\d{1,3})\s*-->\s*((?:\d+:)?\d{2}:\d{2}[.,]\d{1,3})/,
    )
    if (!stamp) continue
    const start = seconds(stamp[1]),
      end = seconds(stamp[2])
    const text = lines
      .slice(ix + 1)
      .join(' ')
      .replace(/<[^>]{1,120}>/g, '')
      .trim()
      .slice(0, 900)
    if (text && start >= 0 && end > start && end < 604800) cues.push({ start, end, text, raw: text })
    if (cues.length >= 25000) break
  }
  return cues.sort((a, b) => a.start - b.start)
}
export function subtitleText(cues, translations = {}, format = 'srt') {
  const vtt = format === 'vtt'
  return (
    (vtt ? 'WEBVTT\n\n' : '') +
    cues
      .map((cue, i) => {
        const lines = [cue.text, translations[i]].filter(Boolean).join('\n').replace(/-->/g, '→')
        if (format === 'txt') return timeLabel(cue.start) + '  ' + lines
        const sep = vtt ? '.' : ','
        return (
          (vtt ? '' : i + 1 + '\n') + stamp(cue.start, sep) + ' --> ' + stamp(cue.end, sep) + '\n' + lines
        )
      })
      .join('\n\n') +
    '\n'
  )
}
export function googleLink(text, from, to) {
  return 'https://translate.google.com/?' + new URLSearchParams({ sl: from, tl: to, text, op: 'translate' })
}
// The 82 languages of TinyTranslate. Any of them translates directly into any other.
export const mtCodes =
  'af am ar as az ba be bg bn bs ca cs cy da de el en es et fa fi fr gl gu he hi hr hu hy id is it ja jv ka kk km kn ko ku ky lo lt lv mk ml mn mr ms mt my ne nl no or pa pl ps pt ro ru si sk sl so sq sr sv ta te tg th tk tl tr tt uk ur uz vi yue zh'.split(
    ' ',
  )
export const mtCode = (lang) =>
  ({ fil: 'tl', cmn: 'zh', nb: 'no', 'zh-Hant': 'zh', 'pt-BR': 'pt' })[lang] || lang
// TinyTranslate takes the regional variant of the target in bits 7 to 9: 1 is Traditional Chinese.
export const mtControl = (lang) => (lang === 'zh-Hant' ? 1 << 7 : 0)
export async function chromeTranslate(translator, text, signal) {
  signal.throwIfAborted()
  const result = await translator.translate(text, { signal })
  signal.throwIfAborted()
  return result.trim()
}
