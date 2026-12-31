// Turns a transcript into model input and the model's answer into a short summary. No network here.
import { mtCode } from './subtitles.mjs'

// The languages that LFM2.5 reads. Any other transcript is put into English first.
export const summaryLanguages = ['en', 'ar', 'zh', 'fr', 'de', 'ja', 'ko', 'pt', 'es']
// Both were read in full on real episodes. The larger one is more exact, the smaller one fits a phone.
export const summaryModels = {
  desktop: {
    id: 'LiquidAI/LFM2.5-1.2B-Instruct-ONNX',
    revision: '10f72e70abf67ac0fd7ebf15bc5854726891d864',
    megabytes: 800,
  },
  phone: {
    id: 'LiquidAI/LFM2.5-350M-ONNX',
    revision: 'd11593fd9eb408e322667926656598896c2d5ff9',
    megabytes: 290,
  },
}
// An iPad calls itself a Mac, but a Mac has no touch screen.
export const summaryModel = ({ userAgent = '', maxTouchPoints = 0, deviceMemory } = {}) =>
  /Android|iPhone|iPad|Mobile/i.test(userAgent) ||
  (/Macintosh/.test(userAgent) && maxTouchPoints > 1) ||
  deviceMemory <= 4
    ? summaryModels.phone
    : summaryModels.desktop
export const summaryKey = (show, episode, target) =>
  'nabucast:summary:' + show.id + ':' + episode.date + ':' + episode.title + ':' + target

// Abbreviations with full stops would be cut into pieces by a sentence splitter.
const plain = (text) =>
  text
    .replace(/\b(?:[A-Z]\.){2,}/g, (s) => s.replaceAll('.', ''))
    .replace(/[*_#`]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()

// Caption lines are cut by time. The translator does better with whole sentences.
export function passages(cues, limit = 240) {
  const rows = []
  for (const { text } of cues) {
    const last = rows.at(-1)
    if (last && last.length + text.length < limit && !/[.!?؟。！？]$/u.test(last))
      rows[rows.length - 1] = last + ' ' + text
    else rows.push(text)
  }
  return rows
}
export function sentences(text) {
  const clean = plain(text)
  if (!globalThis.Intl?.Segmenter) return [clean].filter(Boolean)
  return [...new Intl.Segmenter('en', { granularity: 'sentence' }).segment(clean)]
    .map((s) => s.segment.trim())
    .filter((s) => /[\p{L}\p{N}]/u.test(s))
}
// How much of the episode has text. Pauses and music between lines count as covered.
export function coverage(cues, duration) {
  if (!cues.length || !(duration > 0)) return cues.length ? 1 : 0
  let covered = 0,
    end = 0
  for (const cue of cues) {
    covered += cue.start - end < 60 ? cue.end - end : cue.end - cue.start
    end = Math.max(end, cue.end)
  }
  if (duration - end < 60) covered += duration - end
  return Math.min(1, covered / duration)
}
// Without the title a small model may take the credits or an advertisement for the subject.
export const summaryPrompt = (title, text, part) =>
  'Below is ' +
  (part ? 'one part of ' : '') +
  'the transcript of a podcast episode titled "' +
  title +
  '". It was made by speech recognition and has mistakes.\n\n<transcript>\n' +
  text +
  '\n</transcript>\n\nSummarize ' +
  (part ? 'this part' : 'the whole episode') +
  ' in English: first one sentence that says what it is about, then ' +
  (part ? 3 : 5) +
  ' short bullet points with its main facts and ideas. Use only what the transcript says. Skip advertisements and credits. Write only in English.'

export function parseSummary(output) {
  const lines = output
    .split('\n')
    .map((line) => line.trim())
    .filter(
      (line) => line && !/^<|^(?:(?:here are )?the )?(?:main|key) (?:points|facts|ideas)[^.]*:$/i.test(line),
    )
  const points = []
  let lead = ''
  for (const line of lines) {
    const point = /^(?:[-*•]|\d+[.)])\s+/.test(line)
    const text = plain(line.replace(/^(?:[-*•]|\d+[.)])\s+/, '').replace(/^\**summary:?\**:?\s*/i, ''))
      // "Here are the main points:" only leads to the list.
      .replace(/(?<=[.!?])\s+[^.!?]*:$/, '')
      .trim()
    if (!text) continue
    if (point) {
      // Small models sometimes say the same thing twice.
      if (points.length < 7 && !points.some((p) => p.toLowerCase() === text.toLowerCase())) points.push(text)
    } else if (!points.length) lead += (lead ? ' ' : '') + text
  }
  return { lead, points }
}
export const needsEnglish = (language) => !summaryLanguages.includes(mtCode(language))
