import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import worker from '../dist/server/index.js'
const get = (path) => worker.fetch(new Request('https://example.org' + path), {})
const root = await (await get('/')).text()
assert.match(root, /lang="en"/)
assert.match(root, /<title>NabuCast/)
assert.match(root, /https:\/\/cast\.nabuxai\.com\//)
const assets = [...root.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map((m) => m[1])
assert.ok(assets.some((url) => url.endsWith('.js')))
for (const path of [...assets, '/images/sunset.webp', '/thumbs/744021.webp']) {
  const r = await get(path)
  assert.equal(r.status, 200)
  assert.ok((await r.arrayBuffer()).byteLength > 100)
}
for (const path of [
  '/.env',
  '/index.php',
  '/server/index.js',
  '/data/catalog.json',
  '/.openai/hosting.json',
]) {
  assert.equal((await get(path)).status, 404)
}
assert.equal((await get('/api/telegram')).status, 403)
const home = await (await get('/api/home')).json()
assert.ok(home.total > 22000 && home.international > 8000)
assert.ok((await (await get('/api/search?market=us&language=en')).json()).items[0].rank)
for (const name of ['transcribe', 'translate', 'speak', 'summarize']) {
  const file = readdirSync('.output/public/_nuxt').find((f) => f.startsWith(name + '-') && f.endsWith('.js'))
  assert.ok(file)
  const response = await get('/_nuxt/' + file)
  assert.equal(response.status, 200)
  assert.match(response.headers.get('content-type'), /javascript/)
  assert.match(await response.text(), /onmessage/)
}
const engines = readdirSync('.output/public/_nuxt').filter((f) => f.endsWith('.wasm'))
assert.equal(engines.length, 2)
for (const file of engines) {
  const response = await get('/_nuxt/' + file)
  assert.equal(response.headers.get('content-type'), 'application/wasm')
  assert.ok(WebAssembly.validate(await response.arrayBuffer()))
}
assert.ok((await (await get('/api/shows/744021?recent=1')).json()).episodes.length)
console.log('Production bundle passed checks.')
