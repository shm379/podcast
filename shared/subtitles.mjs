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
export const mtCodes =
  'af am ar ast az ba be bg bn br bs ca ceb cs cy da de el en es et fa ff fi fr fy ga gd gl gu ha he hi hr ht hu hy id ig ilo is it ja jv ka kk km kn ko lb lg ln lo lt lv mg mk ml mn mr ms my ne nl no ns oc or pa pl ps pt ro ru sd si sk sl so sq sr ss su sv sw ta th tl tn tr uk ur uz vi wo xh yi yo zh zu'.split(
    ' ',
  )
export const mtCode = (lang) => ({ fil: 'tl', nso: 'ns', cmn: 'zh', nb: 'no' })[lang] || lang
export async function chromeTranslate(translator, text, signal) {
  signal.throwIfAborted()
  const result = await translator.translate(text, { signal })
  signal.throwIfAborted()
  return result.trim()
}
