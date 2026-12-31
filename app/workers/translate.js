import { joinLines, splitLines } from '../../shared/captions.mjs'

// No transcript leaves this Worker.
// TinyTranslate (Apache-2.0) at one pinned commit: a 0.6 MB WebAssembly engine, a shared core
// and small packs per language. The engine is checked against its SHA-256 before it runs.
const commit = '7a5531ca12c0712394664dd7dc9f94d888c9a6c5'
const base = 'https://raw.githubusercontent.com/dkaraush/tinytranslate/' + commit + '/'
const engines = [
  ['web/tinytranslate-relaxed.wasm', 'c4cf7c79b6f830d6f15cfee9dae67354aed8146b2f688dd198d19f505a23c566'],
  ['web/tinytranslate.wasm', '5a2e29b465efa84a70d56aac423413a29eae94b0792b2686c248ba5b80af645b'],
  ['web/tinytranslate-scalar.wasm', 'edc9b3c8c5455000eca1e0b358c47c80126ef036eb18aa52fdb734df96e609a1'],
]
let x,
  translator,
  control = 0,
  loaded = 0

async function storage() {
  try {
    const name = 'nabucast-mt-' + commit
    for (const key of await caches.keys())
      if (key.startsWith('nabucast-mt-') && key !== name) await caches.delete(key)
    return await caches.open(name)
  } catch {}
}
async function file(cache, path, gzip = true) {
  const url = base + path
  const stored = await cache?.match(url)
  const response =
    stored || (await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', priority: 'low' }))
  if (!response.ok) throw Error(path)
  const parts = []
  for (const reader = response.body.getReader(); ;) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value)
    self.postMessage({ loaded: (loaded += value.length) })
  }
  const blob = new Blob(parts)
  // Stored before use, so a short job that ends the Worker cannot leave a pack half saved.
  if (!stored) await cache?.put(url, new Response(blob)).catch(() => {})
  const body = gzip ? blob.stream().pipeThrough(new DecompressionStream('gzip')) : blob.stream()
  return new Uint8Array(await new Response(body).arrayBuffer())
}
async function engine(cache) {
  for (const [path, expected] of engines) {
    const bytes = await file(cache, path, false)
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
    if ([...digest].map((b) => b.toString(16).padStart(2, '0')).join('') !== expected) {
      await cache?.delete(base + path)
      throw Error(path)
    }
    // Older browsers reject the faster SIMD builds; the next one is tried.
    if (WebAssembly.validate(bytes)) return (await WebAssembly.instantiate(bytes, {})).instance.exports
  }
  throw Error('WebAssembly')
}
// The engine reads model bytes and text from its own memory, which moves when it grows.
function put(bytes) {
  const at = x.tinytranslate_alloc(bytes.length)
  if (!at) throw Error('memory')
  new Uint8Array(x.memory.buffer).set(bytes, at)
  return [at, bytes.length]
}
function load(make, ...packs) {
  const held = packs.map(put)
  const result = make(...held.flat(), 0, 0)
  for (const [at, size] of held) x.tinytranslate_dealloc(at, size)
  if (!result) throw Error('model')
  return result
}
function translate(text, html, beam) {
  const [at, size] = put(new TextEncoder().encode(text))
  const out = x.tinytranslate_translate(translator, at, size, html, beam, control, 0)
  x.tinytranslate_dealloc(at, size)
  if (!out) throw Error('translation')
  const memory = new Uint8Array(x.memory.buffer)
  const result = new TextDecoder().decode(memory.slice(out, memory.indexOf(0, out)))
  x.tinytranslate_string_free(out)
  return result.trim()
}
self.onmessage = async ({ data }) => {
  try {
    if (data.init) {
      const cache = await storage()
      const { source, target } = data
      x = await engine(cache)
      const core = load(x.tinytranslate_core_load, await file(cache, 'models/core.ttpack.gz'))
      const packs = [source, source + '_in', target, target + '_out'].map((name) =>
        file(cache, 'models/' + name + '.ttpack.gz'),
      )
      translator = load((...args) => x.tinytranslate_load(core, ...args), ...(await Promise.all(packs)))
      x.tinytranslate_core_free(core)
      control = data.control || 0
      self.postMessage({ ready: true })
      return
    }
    // A line shown for a few seconds until its group is complete gets the fastest search. Two
    // beams give nearly the wording of four in a bit over half the time.
    const { lines, final } = data
    const output = translate(joinLines(lines), lines.length > 1 ? 1 : 0, final ? 2 : 1)
    self.postMessage({ result: lines.length > 1 ? splitLines(output, lines) : [output] })
  } catch {
    self.postMessage({ error: true })
  }
}
