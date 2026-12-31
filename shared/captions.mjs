// Pure helpers behind automatic captions: what is transcribed, and which lines are translated together.
const ends = /[.?!؟。！？…]["'”»)]*$/u
const letters = /[\p{L}\p{N}]/u
const unspaced = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}\p{sc=Lao}\p{sc=Khmer}\p{sc=Myanmar}]/u

// Where an episode ends, whatever its length. Infinity does not survive JSON.
export const END = 1e9
// Covered stretches of an episode in seconds, sorted and merged. Small gaps are rounding, not silence.
export function addSpan(spans, [from, to]) {
  if (!(to > from)) return spans
  const out = []
  for (const [a, b] of [...spans, [from, to]].sort((x, y) => x[0] - y[0])) {
    const last = out.at(-1)
    if (last && a <= last[1] + 1.5) last[1] = Math.max(last[1], b)
    else out.push([a, b])
  }
  return out
}
// The second up to which captions run on from `time`, or null when `time` itself is not covered.
export function reach(spans, time) {
  return spans.find(([a, b]) => time >= a - 1.5 && time <= b)?.[1] ?? null
}
// A second pass over part of an episode must not repeat lines that are already there.
export function insertCue(cues, cue) {
  let i = cues.length
  while (i && cues[i - 1].start > cue.start) i--
  if (cues[i - 1]?.end > cue.start + 0.3 || cues[i]?.start < cue.end - 0.3) return false
  cues.splice(i, 0, cue)
  return true
}
// Lines are translated in groups that end with a sentence, so a line is read together with what
// follows it. `closed(line)` tells whether nothing more can be added after that line.
export function groups(cues, closed = () => true) {
  const out = []
  let from = 0,
    size = 0
  for (let i = 0; i < cues.length; i++) {
    size += cues[i].text.length
    const lines = i - from + 1,
      next = cues[i + 1],
      gap = next && next.start - cues[i].end > 4
    const full = (ends.test(cues[i].text) && lines > 1 && size > 90) || lines === 6 || size > 420
    if (!full && !gap && next) continue
    out.push({ from, to: i, complete: full || closed(cues[i]) })
    from = i + 1
    size = 0
  }
  return out
}
// TinyTranslate has no call for revising a line. It does keep standalone links in place, so links
// between the lines show where each one ends in the translation of the whole group.
export const joinLines = (lines) =>
  lines.map((s, i) => (i ? ' <a href="' + i + '" /> ' : '') + s.replace(/[<>]/g, ' ').trim()).join('')
function share(text, weights) {
  if (weights.length === 1) return [text.trim()]
  const spaced = !unspaced.test(text)
  const units = spaced ? text.trim().split(/\s+/) : Array.from(text.trim())
  const total = weights.reduce((a, b) => a + b, 0) || 1
  let used = 0,
    sum = 0
  return weights.map((w, i) => {
    sum += w
    const left = weights.length - i - 1
    const end = left
      ? Math.max(used + 1, Math.min(units.length - left, Math.round((units.length * sum) / total)))
      : units.length
    const part = units.slice(used, end).join(spaced ? ' ' : '')
    used = Math.max(used, end)
    return part
  })
}
export function splitLines(output, lines) {
  const parts = output.split(/\s*<a href="(\d+)"\s*\/>\s*/)
  const kept = [{ line: 0, text: parts[0] }]
  for (let i = 1; i < parts.length; i += 2) {
    const line = Number(parts[i]),
      last = kept.at(-1)
    // A closing mark that starts a piece belongs to the line before it.
    const [, lead, body] = parts[i + 1].match(/^([\s،؛,.;:!?؟…)»”]*)([\s\S]*)$/u)
    if (!/[،؛,.;:!?؟…]\s*$/u.test(last.text)) last.text += lead.trim()
    if (line > last.line && line < lines.length && letters.test(last.text) && letters.test(body))
      kept.push({ line, text: body })
    else last.text += ' ' + body
  }
  // A lost or empty mark leaves several lines in one piece, which is shared out by their length.
  return kept.flatMap(({ line, text }, i) =>
    share(
      text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' '),
      lines.slice(line, kept[i + 1]?.line ?? lines.length).map((s) => s.length),
    ),
  )
}
// What to translate next: complete groups from the listener's position on, then the rest. A line at
// the live edge is translated alone at once and again with its group when the lines after it arrive.
export function nextJob(cues, { time, target, closed, single = false }) {
  const pending = (c) => !c.tr?.[target]?.final
  const near = (c) => c.end >= time && c.start < time + 25
  let first
  for (const { from, to, complete } of groups(cues, closed)) {
    const lines = cues.slice(from, to + 1)
    if (!lines.some(pending)) continue
    if (single || !complete) {
      const line = lines.find((c) => (single ? pending(c) : !c.tr?.[target] && near(c)))
      if (line && line.end >= time) return { lines: [line], final: single }
      if (line) first ??= { lines: [line], final: single }
    } else {
      const job = { lines, final: true }
      if (cues[to].end >= time) return job
      first ??= job
    }
  }
  return first
}
