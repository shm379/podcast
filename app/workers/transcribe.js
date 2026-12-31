import { mono16k } from '../../shared/resample.mjs'
import { MPEGDecoder } from 'mpg123-decoder'
import { packs, revision, integrity } from '../../shared/asr-languages.mjs'
import { recognize } from '../../shared/tinyasr.mjs'
import { END } from '../../shared/captions.mjs'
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
      priority: 'low',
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
let stage = 'source',
  from = 0
// Transcribes from `start` seconds to the end and leaves out the `covered` stretches. The file is
// always decoded from its first byte, because only that gives exact times for any MP3.
async function run({ language, enhanced, source, local, pcm, duration, start = 0, covered = [] }) {
  from = start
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
  const [wasm, weights, vad, paragraph] = await Promise.all([
    asset('web/tinyasr.wasm', integrity),
    asset('models/' + file + '.tzf.gz'),
    asset('models/silero_vad.onnx.gz'),
    enhanced ? asset('models/tinypar.tpar.gz').catch(() => null) : null,
  ])
  const model = recognize({ wasm, model: weights, vad, paragraph, language: tag, enhanced })
  let session, base
  function open(at) {
    base = at
    self.postMessage({ open: at })
    session = model.open((words) => {
      const cues = cuesFromWords(words, language, enhanced)
      for (const cue of cues) {
        cue.start += at
        cue.end += at
      }
      if (cues.length) self.postMessage({ cues })
    })
  }
  function close(to) {
    session?.finish()
    if (session) self.postMessage({ span: [base, to] })
    session = undefined
  }
  stage = 'speech'
  self.postMessage({ stage })
  let bytes = 0,
    decoded = 0,
    last = -1
  function accept(x) {
    for (let i = 0; i < x.length; i += 16000) {
      const at = (decoded + i) / 16000
      if (at < from || covered.some(([a, b]) => at >= a && at < b)) close(at)
      else {
        if (!session) open(at)
        session.push(x.subarray(i, i + 16000))
      }
    }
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
      self.postMessage({ percent })
    }
    if (session) self.postMessage({ at: decoded / 16000 })
    // Everything from here on is there already, so the rest of the file is not downloaded.
    const [rest] = covered.at(-1) || []
    return covered.at(-1)?.[1] === END && decoded / 16000 > Math.max(rest, from)
  }
  if (pcm) {
    for (let offset = 0; offset < pcm.length; offset += 80000) {
      if (accept(pcm.subarray(offset, offset + 80000))) break
      await turn()
    }
  } else {
    const decoder = new MPEGDecoder()
    await decoder.ready
    let resample
    try {
      let complete
      while (!complete) {
        const { done, value } = await reader.read()
        if (done) break
        for (let off = 0; off < value.length && !complete; off += 65536) {
          const chunk = value.subarray(off, off + 65536)
          bytes += chunk.byteLength
          const { samplesDecoded: n, channelData: channels, sampleRate } = decoder.decode(chunk)
          if (!n) {
            if (bytes > 2 * 1024 * 1024 && !decoded) throw Error('format')
            continue
          }
          resample ??= mono16k(sampleRate)
          const out = resample.push(channels)
          for (let i = 0; i < out.length; i += 80000) complete = accept(out.subarray(i, i + 80000))
          if (session) await turn()
        }
        await turn()
      }
      if (resample && !complete) accept(resample.finish())
    } finally {
      decoder.free()
      await reader.cancel().catch(() => {})
    }
  }
  if (!decoded) throw Error('format')
  close(END)
  model.free()
  self.postMessage({ done: true, percent: 100 })
}
// Lets a queued message in between two pieces of work.
const { port1, port2 } = new MessageChannel()
let resume
port1.onmessage = () => resume()
const turn = () =>
  new Promise((resolve) => {
    resume = resolve
    port2.postMessage(0)
  })
self.onmessage = (event) => {
  // The listener moved ahead of the transcript, so the part in between is left out.
  if (event.data.skip) {
    from = event.data.skip
    return
  }
  run(event.data).catch((e) => self.postMessage({ error: e.message === 'format' ? 'format' : stage }))
}
