// When to speak each translated line. The voice follows the programme like a live interpreter: a line
// starts with its original, is read a little faster when the previous one ran over, and lines are
// dropped only when the voice has fallen too far behind to be useful.
export const fastest = 1.4
export const patience = 7

// Lines worth preparing now: the current one and the next few that already have a translation.
export function upcoming(cues, translated, time, count = 4) {
  const out = []
  let i = cues.findIndex((c) => c.end > time)
  for (; i >= 0 && i < cues.length && out.length < count; i++) if (translated[i]) out.push(i)
  return out
}
// The speed that lets a line of the given length end before the next one starts.
export function pace(seconds, now, nextStart) {
  const room = nextStart - now
  if (!Number.isFinite(room)) return 1
  return Math.min(fastest, Math.max(1, room > 0 ? seconds / room : fastest))
}
export const tooLate = (cue, time) => time - cue.start > patience
