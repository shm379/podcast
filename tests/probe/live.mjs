// Temporary: a real episode through captions, translation and voice, with the timing of the site.
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { gunzipSync } from 'node:zlib'
import { MPEGDecoder } from 'mpg123-decoder'
import init, { Model } from 'phonon-tts/raw'
import { base, config, tokenizerJson } from '../../shared/cilla.mjs'
import { speechText } from '../../shared/persian-speech.mjs'
import { recognize } from '../../shared/tinyasr.mjs'
import { mono16k } from '../../shared/resample.mjs'
import { packs, revision } from '../../shared/asr-languages.mjs'
import { cuesFromWords, mtCode } from '../../shared/subtitles.mjs'
import { nextJob } from '../../shared/captions.mjs'
import { trim, voiceQueue, sampleRate, faster } from '../../shared/voice-queue.mjs'
import worker from '../../dist/server/index.js'

const asrBase = 'https://raw.githubusercontent.com/dkaraush/tinyasr/' + revision + '/'
const bytes = async (url) => {
  const r = await fetch(url)
  if (!r.ok) throw Error(url + r.status)
  const b = Buffer.from(await r.arrayBuffer())
  return b[0] === 31 && b[1] === 139 ? new Uint8Array(gunzipSync(b)) : new Uint8Array(b)
}
const [wasm, en, fa, vad, par] = await Promise.all(
  ['web/tinyasr.wasm', 'models/' + packs.en[0] + '.tzf.gz', 'models/' + packs.fa[0] + '.tzf.gz', 'models/silero_vad.onnx.gz', 'models/tinypar.tpar.gz'].map((p) => bytes(asrBase + p)),
)
// translation worker outside a browser
const waiting = []
globalThis.self = { postMessage: (m) => { if (!m.loaded) waiting.shift()(m) } }
await import('../../app/workers/translate.js')
const mt = (data) => new Promise((r) => { waiting.push(r); self.onmessage({ data }) })
console.log('MT', JSON.stringify(await mt({ init: true, source: mtCode('en'), target: mtCode('fa') })))
const dir = createRequire(import.meta.url).resolve('phonon-tts/raw').replace(/[^/]+$/, '')
await init({ module_or_path: fs.readFileSync(dir + 'phonon_tts_bg.wasm') })
const enc = (o) => new TextEncoder().encode(JSON.stringify(o))
const tts = await Model.load(await bytes(base + 'model.safetensors'), enc(tokenizerJson(await bytes(base + 'tokenizer.model'))), enc(config), 'q8', 'none', undefined, undefined, 'cpu')
async function speak(voice, text) {
  const t = performance.now(), parts = []
  tts.start_generation(voice, text, 0.3, 4242n)
  while (tts.next_chunk() !== undefined) for (let p; (p = await tts.generation_step()); ) parts.push(p)
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) { out.set(p, at); at += p.length }
  return [trim(out), (performance.now() - t) / 1000]
}
const v = tts.add_voice(await bytes(base + 'voices/parisa.safetensors'))
for (const name of ['parisa', 'voice1', 'voice2']) {
  const [x] = await speak(tts.add_voice(await bytes(base + 'voices/' + name + '.safetensors')), 'سلام، به این قسمت از پادکست ما خوش آمدید.')
  const f = []
  for (let a = 0; a + 1400 < x.length; a += 800) {
    let e = 0
    for (let k = 0; k < 960; k++) e += x[a + k] ** 2
    if (e < 2) continue
    let best = 0, lag = 0
    for (let L = 60; L <= 340; L++) {
      let c = 0, g = 1e-6
      for (let k = 0; k < 960; k++) { c += x[a + k] * x[a + k + L]; g += x[a + k + L] ** 2 }
      c /= Math.sqrt(e * g)
      if (c > best + 0.02) { best = c; lag = L }
    }
    if (best > 0.6) f.push(24000 / lag)
  }
  f.sort((a, b) => a - b)
  console.log('PITCH', name, Math.round(f[f.length >> 1]), 'Hz from', f.length)
}
const listed = await (await worker.fetch(new Request('https://x/api/search?market=us&language=en'), {})).json()
let used = 0
for (const show of listed.items) {
  if (used > 2) break
  try {
    const d = await (await worker.fetch(new Request('https://x/api/shows/' + show.id), {})).json()
    const ep = d.episodes[0]
    if (!ep) continue
    const r = await fetch(ep.audio, { headers: { range: 'bytes=0-7999999' }, signal: AbortSignal.timeout(30000) })
    const mp3 = new Uint8Array(await r.arrayBuffer()).subarray(0, 8e6)
    const dec = new MPEGDecoder()
    await dec.ready
    const { channelData, sampleRate: rate } = dec.decode(mp3)
    dec.free()
    const pcm = mono16k(rate).push(channelData).subarray(0, 16000 * 400)
    if (pcm.length < 16000 * 120) throw Error('short')
    const m = recognize({ wasm, model: en, vad, paragraph: par, language: packs.en[1], enhanced: true })
    const cues = []
    const s = m.open((w) => cues.push(...cuesFromWords(w, 'en', true)))
    for (let i = 0; i < pcm.length; i += 16000) s.push(pcm.subarray(i, i + 16000))
    s.finish()
    m.free()
    for (let job; (job = nextJob(cues, { time: 0, target: 'fa', closed: () => true })); ) {
      const { result } = await mt({ lines: job.lines.map((c) => c.text), final: job.final })
      job.lines.forEach((c, i) => (c.tr = { fa: { text: result[i], final: true } }))
    }
    console.log('EPISODE', show.title, '|', ep.title, '| minutes', (pcm.length / 960000).toFixed(1), 'lines', cues.length, 'letters/s', (cues.reduce((n, c) => n + c.text.length, 0) / (pcm.length / 16000)).toFixed(1))
    const made = new Map()
    let work = 0, sound = 0
    for (const c of cues) {
      const say = speechText(c.tr.fa.text)
      if (!say) continue
      const [x, t] = await speak(v, say)
      made.set(c, [x, t]); work += t; sound += x.length / sampleRate
    }
    for (const c of cues.slice(4, 14)) console.log('TEXT', c.start.toFixed(1), '|', c.text, '|', c.tr.fa.text, '|', speechText(c.tr.fa.text))
    console.log('VOICE seconds', sound.toFixed(0), 'against programme', (pcm.length / 16000).toFixed(0), 'work', work.toFixed(1))
    // the site's schedule in small steps, at several listening speeds and device speeds
    for (const listening of [1, 1.25, 1.5]) for (const slower of [1, 4, 6, 8, 12]) {
      const q = voiceQueue({ read: (c) => c.tr.fa, clean: speechText })
      let freeAt = 0, making = null, said = 0, late = 0, speeds = 0, worst = 0
      for (let wall = 0; wall * listening < pcm.length / 16000; wall += 0.05) {
        const now = wall * listening
        q.moved(now)
        if (making && making.at <= wall) { q.keep(making, made.get(making.cue)[0], made.get(making.cue)[1] * slower); making = null }
        if (wall >= freeAt) {
          const n = q.take(cues, now, listening)
          if (n) { said++; late += now - n.cue.start; worst = Math.max(worst, now - n.cue.start); speeds += n.speed; freeAt = wall + n.pcm.length / sampleRate / n.speed }
        }
        if (!making) { const n = q.want(cues, now, listening); if (n) making = { ...n, at: wall + made.get(n.cue)[1] * slower } }
      }
      console.log(`TIMING listening ${listening}x device ${slower}x slower: said ${said}/${made.size} (${Math.round((100 * said) / made.size)}%), late ${(late / said).toFixed(1)}s, worst ${worst.toFixed(1)}s, speed ${(speeds / said).toFixed(2)}x`)
    }
    // does a sped-up line stay clear?
    const ear = recognize({ wasm, model: fa, vad, paragraph: par, language: packs.fa[1], enhanced: true })
    const bare = (t) => t.replace(/[^آ-یئ]/g, '').replace(/آ/g, 'ا')
    const cer = (a, b) => {
      let row = Array.from({ length: b.length + 1 }, (_, i) => i)
      for (let i = 1; i <= a.length; i++) {
        const n = [i]
        for (let j = 1; j <= b.length; j++) n[j] = Math.min(row[j] + 1, n[j - 1] + 1, row[j - 1] + (a[i - 1] !== b[j - 1]))
        row = n
      }
      return row[b.length] / a.length
    }
    for (const speed of [1, 1.2, 1.4]) {
      let sum = 0, n = 0
      for (const c of cues.filter((c) => made.has(c)).slice(0, 25)) {
        const x = faster(made.get(c)[0], speed), rs = mono16k(24000), a = rs.push([x]), b = rs.finish(), y = new Float32Array(32000 + a.length + b.length)
        y.set(a, 16000); y.set(b, 16000 + a.length)
        let heard = ''
        const st = ear.open((w) => (heard += w.map((q) => q.text).join(' ')))
        st.push(y); st.finish()
        sum += cer(bare(speechText(c.tr.fa.text)), bare(heard)); n++
      }
      console.log(`CLEAR at ${speed}x: letter errors ${((100 * sum) / n).toFixed(1)}%`)
    }
    ear.free()
    used++
  } catch (e) { console.log('SKIP', show.title, e.message) }
}
process.exit(0)
