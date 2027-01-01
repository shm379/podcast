import { directory } from './directory.mjs'
import { gateText, ownPhone, pickedLanguage, reply, userLanguage, webhookSecret } from './bot.mjs'
import { isInterface } from '../shared/interface.mjs'
import { isMember, telegram } from './gate.mjs'
import { fetchEpisodes, secureUrl } from './feed.mjs'
function json(value, status = 200, cache = 'no-store') {
  return Response.json(value, {
    status,
    headers: { 'cache-control': cache, 'x-content-type-options': 'nosniff' },
  })
}
async function appleEpisodes(id) {
  if (!Number.isSafeInteger(id) || id <= 0) return { items: [], complete: false }
  const r = await fetch('https://itunes.apple.com/lookup?entity=podcastEpisode&limit=200&id=' + id, {
    signal: AbortSignal.timeout(6000),
    redirect: 'error',
  })
  if (!r.ok) return { items: [], complete: false }
  const { results } = await r.json()
  const items = results
    .filter(
      (i) =>
        i.wrapperType === 'podcastEpisode' && i.collectionId === id && i.trackName && secureUrl(i.episodeUrl),
    )
    .map((i) => ({
      title: i.trackName,
      audio: secureUrl(i.episodeUrl),
      seconds: Math.round(i.trackTimeMillis / 1000) || 0,
      date: Math.floor(Date.parse(i.releaseDate) / 1000) || 0,
    }))
  // Apple lists the latest 200 at most.
  return { items, complete: results.length < 200 }
}
export function makeApi(load, send = (...args) => fetch(...args)) {
  let indexPromise, seedPromise
  const cache = new Map(),
    waiting = new Map()
  const index = () =>
    (indexPromise ??= Promise.all([load('catalog'), load('thumbs'), load('world')]).then((v) =>
      directory(...v),
    ))
  // Whole archives vary a lot in size, so bound the cache by episodes too.
  function store(id, entry) {
    cache.delete(id)
    let held = entry.items.length
    for (const saved of cache.values()) held += saved.items.length
    for (const [key, saved] of cache) {
      if (cache.size < 80 && held <= 30000) break
      cache.delete(key)
      held -= saved.items.length
    }
    cache.set(id, entry)
  }
  const stub = () => (seedPromise ??= load('episodes'))
  async function retrieve(row) {
    const id = row[0]
    if (cache.get(id)?.until > Date.now()) return cache.get(id)
    if (waiting.has(id)) return waiting.get(id)
    if (waiting.size >= 12) return { items: [], complete: false }
    const task = (async () => {
      const failed = () => ({ items: [], complete: false })
      let found = await fetchEpisodes(row).catch(failed)
      if (!found.items.length) found = await appleEpisodes(row[8]).catch(failed)
      store(id, { ...found, until: Date.now() + (found.items.length ? 900000 : 60000) })
      return found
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
      const call = telegram(env.TELEGRAM_BOT_TOKEN, send)
      // The buttons under the channel request, “I joined” and the languages, count as a new /start
      // from the user who pressed them.
      const pressed = update?.callback_query
      const chosen = pressed?.data?.startsWith?.('lang:') && pressed.data.slice(5)
      if (pressed)
        update =
          (pressed.data === 'joined' || isInterface(chosen)) && pressed.message
            ? { message: { chat: pressed.message.chat, from: pressed.from, text: '/start' } }
            : null
      const msg = update?.message,
        id = String(msg?.from?.id),
        users = env.NABUCAST_USERS,
        channel = env.NABUCAST_CHANNEL
      if (msg?.chat?.type !== 'private' || msg.from?.is_bot) return new Response('OK')
      // With a user store bound, the bot answers only after the sender shared their own number,
      // and remembers the language each user chose.
      let user = { verified: true, ...(chosen && { lang: chosen }) }
      if (users) {
        try {
          user = JSON.parse((await users.get(id)) || '{}')
        } catch {
          user = {}
        }
        const phone = ownPhone(update),
          lang = chosen || pickedLanguage(update)
        if (/^\/delete(@|\s|$)/i.test(msg.text)) {
          await users.delete(id)
          user = { lang: user.lang }
          user.erased = true
        } else if (phone || lang) {
          user = { ...user, ...(phone && { phone }), ...(lang && { lang }) }
          await users.put(id, JSON.stringify(user))
        }
        user.verified = !!user.phone
      }
      const joined = !channel || (await isMember(call, channel, msg.from?.id, pressed?.data === 'joined'))
      if (pressed) {
        const text = chosen ? undefined : gateText(user.lang)[joined ? 'thanks' : 'notJoined']
        const old = { chat_id: msg.chat.id, message_id: pressed.message.message_id }
        await Promise.allSettled([
          call('answerCallbackQuery', { callback_query_id: pressed.id, text, show_alert: !joined && !chosen }),
          joined && call('deleteMessage', old),
        ])
        if (!joined && !chosen) return new Response('OK')
      }
      // The button beside the text field opens the app, so it appears only once both steps are done.
      const passed = joined && user.verified
      if ((users || channel) && (user.erased || (passed ? msg.contact || pickedLanguage(update) || /^\/start/.test(msg.text) : user.phone)))
        await call('setChatMenuButton', {
          chat_id: msg.chat.id,
          menu_button: passed
            ? {
                type: 'web_app',
                text: 'NabuCast',
                web_app: { url: (env.PUBLIC_APP_URL || url.origin) + '/?lang=' + userLanguage(user.lang) },
              }
            : { type: 'commands' },
        }).catch(() => {})
      const message = reply(update, await index(), env.PUBLIC_APP_URL || url.origin, user.verified, user.lang, {
        joined,
        channel,
        erased: user.erased,
        // Another language replaces the text of the same message.
        message: chosen && !joined ? pressed.message.message_id : undefined,
      })
      return message ? json(message) : new Response('OK')
    }
    if (request.method !== 'GET') return json({}, 405)
    const db = await index()
    if (url.pathname === '/api/home') return json(db.home(isInterface(params.get('lang')) ? params.get('lang') : 'fa'), 200, 'public, max-age=900')
    if (url.pathname === '/api/search') return json(db.search(Object.fromEntries(params)))
    if (url.pathname === '/api/saved')
      return json(db.select((params.get('ids') || '').split(',').slice(0, 150)))
    const match = url.pathname.match(/^\/api\/shows\/(\d+)$/)
    if (match) {
      const id = Number(match[1]),
        row = db.byId.get(id)
      if (!row) return json({ error: 'Podcast not found' }, 404)
      const [show] = db.select([id])
      const saved = (await stub())[id] || []
      const recent = params.get('recent') === '1'
      let episodes = [],
        complete = false
      if (show.genre !== 'music' && (!recent || !saved.length))
        ({ items: episodes, complete } = await retrieve(row))
      return json(
        {
          show,
          episodes: episodes.length ? episodes : saved,
          snapshot: !episodes.length && !!saved.length,
          complete,
          feed: row[7],
        },
        200,
        'public, max-age=180',
      )
    }
    return json({}, 404)
  }
}
