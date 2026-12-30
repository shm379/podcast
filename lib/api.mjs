import { directory } from './directory.mjs'
import { reply, webhookSecret } from './bot.mjs'
import { fetchEpisodes, secureUrl } from './feed.mjs'
function json(value, status = 200, cache = 'no-store') {
  return Response.json(value, {
    status,
    headers: { 'cache-control': cache, 'x-content-type-options': 'nosniff' },
  })
}
async function appleEpisodes(id) {
  if (!Number.isSafeInteger(id) || id <= 0) return []
  const r = await fetch('https://itunes.apple.com/lookup?entity=podcastEpisode&limit=60&id=' + id, {
    signal: AbortSignal.timeout(6000),
    redirect: 'error',
  })
  if (!r.ok) return []
  const { results } = await r.json()
  return results
    .filter(
      (i) =>
        i.wrapperType === 'podcastEpisode' && i.collectionId === id && i.trackName && secureUrl(i.episodeUrl),
    )
    .slice(0, 60)
    .map((i) => ({
      title: i.trackName,
      audio: secureUrl(i.episodeUrl),
      seconds: Math.round(i.trackTimeMillis / 1000) || 0,
      date: Math.floor(Date.parse(i.releaseDate) / 1000) || 0,
    }))
}
export function makeApi(load) {
  let indexPromise, seedPromise
  const cache = new Map(),
    waiting = new Map()
  const index = () =>
    (indexPromise ??= Promise.all([load('catalog'), load('thumbs'), load('world')]).then((v) =>
      directory(...v),
    ))
  const stub = () => (seedPromise ??= load('episodes'))
  async function retrieve(row) {
    const id = row[0]
    if (cache.get(id)?.until > Date.now()) return cache.get(id).items
    if (waiting.has(id)) return waiting.get(id)
    if (waiting.size >= 12) return []
    const task = (async () => {
      let items = await fetchEpisodes(row).catch(() => [])
      if (!items.length) items = await appleEpisodes(row[8]).catch(() => [])
      if (cache.size >= 80) cache.delete(cache.keys().next().value)
      cache.set(id, { until: Date.now() + (items.length ? 900000 : 60000), items })
      return items
    })()
    waiting.set(id, task)
    try {
      return await task
    } finally {
      waiting.delete(id)
    }
  }
  return async (request, env = {}) => {
    const url = new URL(request.url)
    const params = url.searchParams
    if (url.pathname === '/api/telegram') {
      if (
        request.method !== 'POST' ||
        !env.TELEGRAM_BOT_TOKEN ||
        request.headers.get('X-Telegram-Bot-Api-Secret-Token') !==
          (await webhookSecret(env.TELEGRAM_BOT_TOKEN))
      )
        return json({ error: 'Forbidden' }, 403)
      if (Number(request.headers.get('content-length')) > 65536) return json({}, 413)
      const body = await request.text()
      if (body.length > 65536) return json({}, 413)
      let update
      try {
        update = JSON.parse(body)
      } catch {
        return json({}, 400)
      }
      const message = reply(update, await index(), env.PUBLIC_APP_URL || url.origin)
      return message ? json(message) : new Response('OK')
    }
    if (request.method !== 'GET') return json({}, 405)
    const db = await index()
    if (url.pathname === '/api/home') return json(db.home(), 200, 'public, max-age=900')
    if (url.pathname === '/api/search') return json(db.search(Object.fromEntries(params)))
    if (url.pathname === '/api/saved')
      return json(db.select((params.get('ids') || '').split(',').slice(0, 150)))
    const match = url.pathname.match(/^\/api\/shows\/(\d+)$/)
    if (match) {
      const id = Number(match[1]),
        row = db.byId.get(id)
      if (!row) return json({ error: 'پادکست پیدا نشد' }, 404)
      const [show] = db.select([id])
      const saved = (await stub())[id] || []
      const recent = params.get('recent') === '1'
      let episodes = []
      if (show.genre !== 'music' && (!recent || !saved.length)) episodes = await retrieve(row)
      return json(
        {
          show,
          episodes: episodes.length ? episodes : saved,
          snapshot: !episodes.length && !!saved.length,
          feed: row[7],
        },
        200,
        'public, max-age=180',
      )
    }
    return json({}, 404)
  }
}
