import init, { Model } from 'phonon-tts/raw'
import plain from 'phonon-tts/wasm/phonon_tts_simd_bg.wasm?url'
import { base, config, files, revision, tokenizerJson } from '../../shared/cilla.mjs'

// Reads translated lines aloud with Cilla Mini. No text leaves this Worker.
let model,
  loaded = 0
const voices = {}

async function storage() {
  try {
    const name = 'nabucast-voice-' + revision
    for (const key of await caches.keys())
      if (key.startsWith('nabucast-voice-') && key !== name) await caches.delete(key)
    return await caches.open(name)
  } catch {}
}
async function file(cache, path) {
  const url = base + path
  const stored = await cache?.match(url)
  const response = stored || (await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' }))
  if (!response.ok) throw Error(path)
  const parts = []
  for (const reader = response.body.getReader(); ;) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value)
    self.postMessage({ loaded: (loaded += value.length) })
  }
  const blob = new Blob(parts),
    bytes = new Uint8Array(await blob.arrayBuffer())
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  if ([...digest].map((b) => b.toString(16).padStart(2, '0')).join('') !== files[path]) {
    await cache?.delete(url)
    throw Error(path)
  }
  if (!stored) await cache?.put(url, new Response(blob)).catch(() => {})
  return bytes
}
// A module with one relaxed SIMD instruction. Safari refuses it and gets the engine built without.
const relaxed = () => {
  const zeros = [253, 12, ...Array(16).fill(0)]
  const code = [0, ...zeros, ...zeros, 253, 128, 2, 11]
  return WebAssembly.validate(
    new Uint8Array([
      ...[0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0],
      ...[10, code.length + 2, 1, code.length, ...code],
    ]),
  )
}
async function start(voice) {
  const cache = await storage()
  const json = (value) => new TextEncoder().encode(JSON.stringify(value))
  if (!model) {
    const [weights, pieces] = await Promise.all([
      file(cache, 'model.safetensors'),
      file(cache, 'tokenizer.model'),
      init(relaxed() ? undefined : { module_or_path: plain }),
    ])
    model = await Model.load(
      weights,
      json(tokenizerJson(pieces)),
      json(config),
      'q8',
      'none',
      undefined,
      undefined,
      'cpu',
    )
  }
  voices[voice] ??= model.add_voice(await file(cache, 'voices/' + voice + '.safetensors'))
}
async function speak(voice, text) {
  const frames = []
  let size = 0
  model.start_generation(voices[voice], text, 0.3, 4242n)
  while (model.next_chunk() !== undefined)
    for (let pcm; (pcm = await model.generation_step()); size += pcm.length) frames.push(pcm)
  const out = new Float32Array(size)
  size = 0
  for (const pcm of frames) {
    out.set(pcm, size)
    size += pcm.length
  }
  return out
}
async function answer({ id, voice, text }) {
  try {
    if (voices[voice] == null) await start(voice)
    if (!text) return self.postMessage({ id, ready: true })
    const began = performance.now()
    const pcm = await speak(voice, text)
    self.postMessage({ id, pcm, ms: performance.now() - began }, [pcm.buffer])
  } catch (e) {
    self.postMessage({ id, error: String(e?.message || e) })
  }
}
// One at a time: a new episode may ask while the voice is still loading for the last one.
let turn = Promise.resolve()
self.onmessage = ({ data }) => (turn = turn.then(() => answer(data)))
