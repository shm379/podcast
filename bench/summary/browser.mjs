// Measures load, prefill and decode speed of one model inside real Chrome.
import { createServer } from 'node:http'
import { readFileSync, existsSync } from 'node:fs'
import { execSync } from 'node:child_process'
import puppeteer from 'puppeteer-core'
const [id, dtype, device, threads = '1', throttle = '1'] = process.argv.slice(2)
const root = '/tmp/b/node_modules/'
const page = `<!doctype html><script type="module">
const w = new Worker('/worker.js', { type: 'module' })
w.onmessage = (e) => (e.data.log ? console.log(e.data.log) : (window.result = e.data))
w.onerror = (e) => (window.result = { error: e.message || 'worker did not load' })
window.go = (x) => w.postMessage(x)
</script>`
const worker = `import { env, AutoTokenizer, AutoModelForCausalLM, TextStreamer } from '/m/@huggingface/transformers/dist/transformers.min.js'
env.backends.onnx.wasm.wasmPaths = '/m/onnxruntime-web/dist/'
onmessage = async ({ data: { id, dtype, device, threads, text } }) => {
  try {
    env.backends.onnx.wasm.numThreads = threads
    if (navigator.gpu) { const a = await navigator.gpu.requestAdapter(); const i = a?.info; postMessage({ log: 'gpu ' + [i?.vendor, i?.architecture, i?.description, a?.features.has('shader-f16')].join('/') }) }
    let t = performance.now()
    const tok = await AutoTokenizer.from_pretrained(id)
    tok.chat_template ??= await (await fetch('https://huggingface.co/' + id + '/resolve/main/chat_template.jinja')).text()
    const model = await AutoModelForCausalLM.from_pretrained(id, { dtype, device })
    const load = performance.now() - t
    for (const words of [150, 1000]) {
      const inputs = tok.apply_chat_template([{ role: 'user', content: text.split(' ').slice(0, words).join(' ') + '\\n\\nSummarize this in 3 short sentences in the same language.' }], { add_generation_prompt: true, return_dict: true, enable_thinking: false })
      const n = inputs.input_ids.dims[1]
      let first, made = 0
      t = performance.now()
      const out = await model.generate({ ...inputs, max_new_tokens: 80, do_sample: false, repetition_penalty: 1.1, streamer: new TextStreamer(tok, { skip_prompt: true, callback_function() {}, token_callback_function() { made++; first ??= performance.now() } }) })
      const end = performance.now()
      postMessage({ log: JSON.stringify({ load: Math.round(load / 1000) + 's', in: n, prefill: Math.round(first - t) + 'ms', prefillTokS: Math.round(n / (first - t) * 1000), decodeTokS: +((made - 1) / (end - first) * 1000).toFixed(1), text: tok.batch_decode(out.slice(null, [n, null]), { skip_special_tokens: true })[0].slice(0, 260) }) })
    }
    postMessage({ done: true })
  } catch (e) { postMessage({ error: String(e?.message || e).slice(0, 600) }) }
}`
const type = {
  js: 'text/javascript',
  mjs: 'text/javascript',
  wasm: 'application/wasm',
}
createServer((q, r) => {
  const h =
    threads !== '1'
      ? {
          'Cross-Origin-Opener-Policy': 'same-origin',
          'Cross-Origin-Embedder-Policy': 'credentialless',
        }
      : {}
  const p = q.url.split('?')[0]
  if (p === '/')
    return r.writeHead(200, { ...h, 'content-type': 'text/html' }).end(page)
  if (p === '/worker.js')
    return r
      .writeHead(200, { ...h, 'content-type': 'text/javascript' })
      .end(worker)
  const f = root + p.slice(3)
  if (p.startsWith('/m/') && !p.includes('..') && existsSync(f))
    return r
      .writeHead(200, {
        ...h,
        'content-type': type[p.split('.').pop()] || 'text/plain',
      })
      .end(readFileSync(f))
  r.writeHead(404).end()
}).listen(8123)
const mac = process.platform === 'darwin'
const browser = await puppeteer.launch({
  executablePath: mac
    ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    : '/usr/bin/google-chrome',
  headless: !mac,
  protocolTimeout: 3000000,
  args: ['--no-sandbox', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist'],
})
const tab = await browser.newPage()
if (throttle !== '1')
  for (const s of [tab]) await s.emulateCPUThrottling(Number(throttle))
tab.on('console', (m) => console.log('  ', m.text().slice(0, 900)))
await tab.goto('http://localhost:8123/')
// Speed only: Persian episode titles stand in for a transcript.
const sample = Object.values(JSON.parse(readFileSync('data/episodes.json')))
  .flat()
  .map((e) => e.title)
  .filter((t) => /[پچگیک]/.test(t))
  .join('. ')
console.log('##', id, dtype, device, threads + ' threads')
await tab.waitForFunction('window.go')
await tab.evaluate((x) => window.go(x), {
  id,
  dtype,
  device,
  threads: Number(threads),
  text: sample,
})
let peak = 0
const timer = setInterval(() => {
  try {
    const rows = execSync('ps -axo rss,command')
      .toString()
      .split('\n')
      .filter((s) => /type=(renderer|gpu-process)/.test(s))
    peak = Math.max(
      peak,
      rows.reduce((a, s) => a + parseInt(s), 0),
    )
  } catch {}
}, 1000)
await tab.waitForFunction('window.result', { timeout: 2400000, polling: 1000 })
clearInterval(timer)
console.log(
  '  result',
  JSON.stringify(await tab.evaluate('window.result')),
  'peak browser memory',
  Math.round(peak / 1024) + 'MB',
)
await browser.close()
process.exit()
