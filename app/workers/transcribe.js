import { mono16k } from '../../shared/resample.mjs'
import { MPEGDecoder } from 'mpg123-decoder'
import { packs, revision, integrity } from '../../shared/asr-languages.mjs'
import { recognize } from '../../shared/tinyasr.mjs'
import { cuesFromWords } from '../../shared/subtitles.mjs'

const base = 'https://raw.githubusercontent.com/dkaraush/tinyasr/' + revision + '/'
async function asset(path, hash) {
  const url = base + path
  const cache = await globalThis.caches?.open('nabucast-asr-' + revision).catch(() => null)
  let response = await cache?.match(url).catch(() => null)
  if (!response) {
    response = await fetch(url, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      ...(hash ? { integrity: hash } : {}),
    })
    if (!response.ok) throw Error('model')
    if (cache) await cache.put(url, response.clone()).catch(() => {})
  }
  const buf = await response.arrayBuffer()
  if (hash) {
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', buf))
    if ('sha256-' + btoa(String.fromCharCode(...bytes)) !== hash) {
      await cache?.delete(url)
      throw Error('model')
    }
  }
  const sig = new Uint8Array(buf, 0, 2)
  if (sig[0] === 31 && sig[1] === 139)
    return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  return buf
}
let stage = 'source'
async function run({ language, enhanced, source, local, pcm, duration }) {
  if (!Object.hasOwn(packs, language)) throw Error('language')
  let reader,
    total = 0
  if (!pcm) {
    const res = local
      ? new Response(local)
      : await fetch(source, { credentials: 'omit', referrerPolicy: 'no-referrer' })
    if (!res.ok || !res.body) throw Error('source')
    const mime = res.headers.get('content-type') || ''
    if (/text\/|application\/(json|xml)|video\//i.test(mime)) throw Error('source')
    total = local?.size || Number(res.headers.get('content-length'))
    reader = res.body.getReader()
  }
  stage = 'model'
  self.postMessage({ stage })
  const [file, tag] = packs[language]
  const [wasm, model, vad, paragraph] = await Promise.all([
    asset('web/tinyasr.wasm', integrity),
    asset('models/' + file + '.tzf.gz'),
    asset('models/silero_vad.onnx.gz'),
    enhanced ? asset('models/tinypar.tpar.gz').catch(() => null) : null,
  ])
  const session = recognize({ wasm, model, vad, paragraph, language: tag, enhanced }, (words) => {
    const cues = cuesFromWords(words, language, enhanced)
    if (cues.length) self.postMessage({ cues })
  })
  stage = 'speech'
  self.postMessage({ stage })
  let bytes = 0,
    decoded = 0,
    last = -1
  function accept(x) {
    session.push(x)
    decoded += x.length
    const fraction = pcm
      ? decoded / pcm.length
      : total
        ? bytes / total
        : duration
          ? decoded / 16000 / duration
          : 0
    const percent = Math.min(99, Math.floor(fraction * 100))
    if (percent !== last) {
      last = percent
      self.postMessage({ percent, seconds: decoded / 16000 })
    }
  }
  if (pcm) {
    for (let offset = 0; offset < pcm.length; offset += 80000) accept(pcm.subarray(offset, offset + 80000))
  } else {
    const decoder = new MPEGDecoder()
    await decoder.ready
    let resample
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        for (let off = 0; off < value.length; off += 65536) {
          const chunk = value.subarray(off, off + 65536)
          bytes += chunk.byteLength
          const { samplesDecoded: n, channelData: channels, sampleRate } = decoder.decode(chunk)
          if (!n) {
            if (bytes > 2 * 1024 * 1024 && !decoded) throw Error('format')
            continue
          }
          resample ??= mono16k(sampleRate)
          const out = resample.push(channels)
          for (let i = 0; i < out.length; i += 80000) accept(out.subarray(i, i + 80000))
        }
      }
      if (resample) accept(resample.finish())
    } finally {
      decoder.free()
      await reader.cancel().catch(() => {})
    }
  }
  if (!decoded) throw Error('format')
  session.finish()
  self.postMessage({ done: true, percent: 100 })
}
self.onmessage = (event) =>
  run(event.data).catch((e) => self.postMessage({ error: e.message === 'format' ? 'format' : stage }))
