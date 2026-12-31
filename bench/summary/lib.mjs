// Runs the site's own Workers in Node, so transcripts and translations are what a listener would get.
async function worker(path) {
  const box = { postMessage: () => {} }
  globalThis.self = box
  await import(path + '?' + Math.random())
  return box
}
export async function transcribe(url, language) {
  const w = await worker('../../app/workers/transcribe.js')
  const cues = []
  return new Promise((resolve, reject) => {
    w.postMessage = (m) => {
      if (m.error) reject(Error(m.error))
      if (m.cues) cues.push(...m.cues)
      if (m.done) resolve(cues)
    }
    w.onmessage({ data: { language, enhanced: true, source: url } })
  })
}
export async function translator(source, target) {
  const w = await worker('../../app/workers/translate.js')
  const call = (data, ok) =>
    new Promise((resolve, reject) => {
      w.postMessage = (m) =>
        m.error ? reject(Error('mt')) : ok(m) ? resolve(m.result) : 0
      w.onmessage({ data })
    })
  await call({ init: true, source, target }, (m) => m.ready)
  return async (text) => {
    const out = []
    for (const line of text.split('\n')) {
      if (!line.trim()) continue
      const parts = line.match(/[^.!?؟]+[.!?؟]*\s*/g) || [line]
      const done = []
      for (const p of parts)
        if (p.trim())
          done.push(await call({ index: 0, text: p.trim() }, (m) => m.result))
      out.push(done.join(' '))
    }
    return out.join('\n')
  }
}
