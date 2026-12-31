// The feature's own Workers in real Chrome on real transcripts: what a listener gets, how long, how much memory.
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { build } from 'esbuild'
import puppeteer from 'puppeteer-core'
const id = process.argv[2] || 'LiquidAI/LFM2.5-350M-ONNX'
const { sha } = await (
  await fetch('https://huggingface.co/api/models/' + id)
).json()
console.log('revision', id, sha)
await build({
  entryPoints: [
    'app/workers/summarize.js',
    'app/workers/translate.js',
    'shared/summary.mjs',
  ],
  bundle: true,
  format: 'esm',
  outdir: '/tmp/w',
  entryNames: '[name]',
})
const page = `<!doctype html><script type="module">
import { passages, needsEnglish, parseSummary, sentences } from '/summary.js'
const talk = (file, handle) => { const w = new Worker(file, { type: 'module' }); return [w, new Promise((ok, no) => { w.onerror = (e) => no(Error(file + ' ' + e.message)); w.onmessage = ({ data }) => { if (data.error) return no(Error(JSON.stringify(data))); const r = handle(data); if (r !== undefined) ok(r) } }).finally(() => w.terminate())] }
function translate(texts, from, to) { const out = []; const next = () => { if (out.length === texts.length) return out; w.postMessage({ index: 0, text: texts[out.length] }) }; const [w, p] = talk('/translate.js', (d) => { if (d.result) out.push(d.result); if (d.ready || d.result) return next() }); w.postMessage({ init: true, source: from, target: to }); return p }
window.go = async (ep) => { try {
  const t = [performance.now()], time = {}
  const lap = (k) => { t.push(performance.now()); time[k] = Math.round((t.at(-1) - t.at(-2)) / 100) / 10 }
  let rows = passages(ep.cues)
  let title = ep.title
  if (needsEnglish(ep.lang)) { [title, ...rows] = await translate([title, ...rows], ep.lang, 'en'); lap('toEnglish') }
  console.log('title: ' + title)
  const [w, p] = talk('/summarize.js', (d) => { if (d.stage) lap('load'); return d.summary }); w.postMessage({ rows, title })
  const raw = await p; lap('summary')
  const { lead, points } = parseSummary(raw)
  const groups = [lead, ...points].map(sentences)
  const flat = await translate(groups.flat(), 'en', 'fa'); lap('toPersian')
  window.result = { time, raw, fa: groups.map((g) => flat.splice(0, g.length).join(' ')) }
} catch (e) { window.result = { error: e.message } } }
</script>`
createServer((q, r) => {
  if (q.url === '/')
    return r.writeHead(200, { 'content-type': 'text/html' }).end(page)
  const m = q.url.match(/^\/(summarize|translate|summary)\.js$/)
  if (!m) return r.writeHead(404).end()
  let js = readFileSync('/tmp/w/' + m[1] + '.js', 'utf8').replace(
    'REVISION',
    sha,
  )
  js = js.replace('LiquidAI/LFM2.5-350M-ONNX', id)
  r.writeHead(200, { 'content-type': 'text/javascript' }).end(js)
}).listen(8123)
const browser = await puppeteer.launch({
  executablePath:
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: false,
  protocolTimeout: 1500000,
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist'],
})
const tab = await browser.newPage()
tab.on('console', (m) => console.log('  ', m.text().slice(0, 500)))
for (const name of ['en-short', 'fa-short', 'fa-long', 'en-long']) {
  await tab.goto('http://localhost:8123/')
  await tab.waitForFunction('window.go')
  const ep = JSON.parse(readFileSync('out/' + name + '.json'))
  let peak = 0
  const timer = setInterval(() => {
    const rows = execSync('ps -axo rss,command').toString().split('\n')
    peak = Math.max(
      peak,
      rows
        .filter((s) => /type=(renderer|gpu-process)/.test(s))
        .reduce((a, s) => a + parseInt(s), 0),
    )
  }, 700)
  tab.evaluate((x) => void window.go(x), {
    lang: ep.lang,
    cues: ep.cues,
    title: ep.title,
  })
  await tab.waitForFunction('window.result', { timeout: 900000, polling: 500 })
  clearInterval(timer)
  const r = await tab.evaluate('window.result')
  console.log(
    '\n#####',
    name,
    ep.title,
    JSON.stringify(r.time),
    'peak',
    Math.round(peak / 1024) + 'MB',
    r.error || '',
  )
  if (r.raw) console.log(r.raw + '\n--- fa\n' + r.fa.join('\n'))
}
await browser.close()
process.exit()
