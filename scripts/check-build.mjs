import assert from 'node:assert/strict'
import worker from '../dist/server/index.js'
const get = (path) => worker.fetch(new Request('https://example.org' + path), {})
const root = await (await get('/')).text()
assert.match(root, /dir="rtl"/)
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
assert.ok((await (await get('/api/home')).json()).total > 10000)
assert.ok((await (await get('/api/shows/744021?recent=1')).json()).episodes.length)
console.log('Production bundle passed checks.')
