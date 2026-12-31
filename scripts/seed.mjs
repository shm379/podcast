import fs from 'node:fs'
import { parseFeed, fetchEpisodes } from '../lib/feed.mjs'
import { lists, featured } from '../shared/lists.mjs'
const rows = ['catalog', 'world'].flatMap((name) => JSON.parse(fs.readFileSync('data/' + name + '.json')))
const dest = 'data/episodes.json'
const out = fs.existsSync(dest) ? JSON.parse(fs.readFileSync(dest)) : {}
const curated = [...new Set([...featured.map((x) => x.id), ...lists.flatMap((l) => l.ids)])]
for (const id of curated) {
  const row = rows.find((r) => r[0] === id)
  if (!row || row[3] === 'music') continue
  try {
    const eps = process.argv[2]
      ? parseFeed(fs.readFileSync(process.argv[2] + '/' + id + '.xml', 'utf8'), 12)
      : (await fetchEpisodes(row)).items.slice(0, 12)
    if (eps.length) out[id] = eps
    if (!process.argv[2]) await new Promise((r) => setTimeout(r, 400))
  } catch {
    console.warn('Unavailable:', id)
  }
}
fs.writeFileSync(dest, JSON.stringify(out, null, 1) + '\n')
console.log('Shows', Object.keys(out).length, 'episodes', Object.values(out).flat().length)
