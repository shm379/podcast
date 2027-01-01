// When each translated line is read aloud. The voice works like a live interpreter: a line starts with
// its original, is read a little faster when time is short, and is left out only when the voice has
// fallen too far behind to be useful.
export const sampleRate = 24000
export const fastest = 1.4
export const patience = 7
const ahead = 30

// The speed that lets a line end before the next one starts.
export function pace(seconds, room) {
  if (!Number.isFinite(room)) return 1
  return Math.min(fastest, Math.max(1, room > 0 ? seconds / room : fastest))
}
// One episode's lines. `read(cue)` gives the translation as { text, final }, `clean(text)` what the
// voice should say of it. Lines are held by their object, so insertions before them do not matter.
export function voiceQueue({ read, clean }) {
  let spoken = new WeakSet(),
    ready = new Map(),
    last = 0,
    letters = 0,
    seconds = 0
  const first = (cues, time) => cues.findIndex((c) => c.start > time - patience)
  return {
    // True when the listener moved to another place, so what is being said no longer fits.
    moved(time) {
      const jump = time < last - 0.5 || time > last + 4
      last = time
      if (jump) spoken = new WeakSet()
      return jump
    },
    // The line to say now, together with the speed that fits before the next line.
    take(cues, time, rate = 1) {
      for (const cue of ready.keys()) if (cue.start <= time - patience) ready.delete(cue)
      let i = first(cues, time)
      if (i < 0) return
      for (; i < cues.length && cues[i].start <= time + 0.1; i++) {
        const cue = cues[i],
          item = ready.get(cue)
        if (!item || spoken.has(cue)) continue
        // Lines before it can no longer be said in order.
        for (let j = i; j >= 0 && cues[j].start > time - patience; j--) spoken.add(cues[j])
        ready.delete(cue)
        const next = cues[i + 1]
        return {
          cue,
          pcm: item.pcm,
          speed: pace(item.pcm.length / sampleRate, next ? (next.start - time) / rate : Infinity),
        }
      }
    },
    // The next line worth preparing. A line whose translation may still change waits until it is near.
    // On a slow device it skips lines that would be ready too late, so the voice stays with the programme.
    want(cues, time, rate = 1) {
      let i = first(cues, time)
      if (i < 0) return
      for (; i < cues.length && cues[i].start < time + ahead; i++) {
        const cue = cues[i],
          { text, final } = read(cue) || {},
          near = cue.start - time
        if (!text || spoken.has(cue) || (!final && near > 5)) continue
        const have = ready.get(cue)
        if (have && (have.text === text || near < 3)) continue
        const say = clean(text)
        if (!say) spoken.add(cue)
        else if (!letters || time + (say.length * seconds * rate) / letters < cue.start + patience - 1)
          return { cue, text, say }
      }
    },
    // `cost` is how many seconds the line took to prepare. Older ones count less.
    keep({ cue, text, say }, pcm, cost = 0) {
      ready.set(cue, { text, pcm })
      letters = letters * 0.8 + say.length
      seconds = seconds * 0.8 + cost
    },
    clear() {
      ready = new Map()
      spoken = new WeakSet()
    },
  }
}
// The voice leaves some silence around a line, which costs time that the next line needs.
export function trim(pcm, edge = sampleRate * 0.04) {
  let from = 0,
    to = pcm.length
  while (from < to && Math.abs(pcm[from]) < 0.008) from++
  while (to > from && Math.abs(pcm[to - 1]) < 0.008) to--
  return pcm.subarray(Math.max(0, from - edge), Math.min(pcm.length, to + edge))
}
// Brings every line to the same loudness, near that of a broadcast, whatever the voice made of it.
export function level(pcm, target = 0.16) {
  let sum = 0,
    count = 0,
    peak = 0
  for (const x of pcm) {
    const size = Math.abs(x)
    if (size > peak) peak = size
    // Pauses say nothing about how loud somebody speaks.
    if (size > 0.01) {
      sum += x * x
      count++
    }
  }
  if (!count) return pcm
  const gain = Math.min(target / Math.sqrt(sum / count), 5, 1.4 / peak)
  return pcm.map((x) => x * gain)
}
// Shortens speech without raising its pitch: overlapping windows are taken at wider steps, each moved
// to where it continues the previous one best (WSOLA).
export function faster(pcm, speed) {
  if (speed < 1.03) return pcm
  const size = 720,
    hop = size / 2,
    reach = 240
  const out = new Float32Array(Math.ceil(pcm.length / speed) + size)
  const fade = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size))
  let from = 0,
    at = 0
  for (; ; at += hop) {
    const ideal = Math.round(at * speed)
    if (ideal + size + reach >= pcm.length) break
    if (at) {
      let best = -Infinity
      const follow = from + hop
      for (let start = Math.max(0, ideal - reach); start <= ideal + reach; start += 4) {
        let match = 0,
          energy = 1e-6
        for (let i = 0; i < size; i += 3) {
          const x = pcm[start + i]
          match += x * pcm[follow + i]
          energy += x * x
        }
        match /= Math.sqrt(energy)
        if (match > best) {
          best = match
          from = start
        }
      }
    }
    for (let i = 0; i < size; i++) out[at + i] += pcm[from + i] * (at || i >= hop ? fade[i] : 1)
  }
  if (!at) return pcm
  // The rest is joined unchanged, at the point where the last window fades out.
  const rest = pcm.subarray(from + hop)
  const joined = new Float32Array(at + rest.length)
  joined.set(out.subarray(0, at))
  for (let i = 0; i < rest.length; i++)
    joined[at + i] = rest[i] * (i < hop ? fade[i] : 1) + (i < hop ? out[at + i] : 0)
  return joined
}
