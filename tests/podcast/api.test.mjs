import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { directory } from '../../lib/directory.mjs'
import { makeApi } from '../../lib/api.mjs'
import { duration, parseFeed, fetchEpisodes } from '../../lib/feed.mjs'
import { orderEpisodes } from '../../shared/episodes.mjs'
import { botLanguages, gateText, ownPhone, reply, userLanguage, webhookSecret } from '../../lib/bot.mjs'
import { featured, genreName, genres, lists, listsFor, listTitle, normalize } from '../../shared/lists.mjs'
import { messages, translate } from '../../shared/messages.mjs'
import { viewModes } from '../../shared/caption-view.mjs'
import { voices } from '../../shared/cilla.mjs'

const load = (name) =>
  name === 'thumbs'
    ? fs.readdirSync('web-public/thumbs').map((n) => parseInt(n))
    : JSON.parse(fs.readFileSync('data/' + name + '.json'))
const catalog = [...load('catalog'), ...load('world')],
  episodes = load('episodes'),
  db = directory(load('catalog'), load('thumbs'), load('world'))
const api = makeApi(load),
  host = 'https://example.org'
const update = (text) => ({ message: { text, chat: { id: 123, type: 'private' } } })
const get = (path) => api(new Request(host + '/api/' + path))
test('distinct directory, plausible metadata and every genre populated', () => {
  assert.ok(catalog.length > 10000)
  assert.equal(db.byId.size, catalog.length)
  assert.equal(
    Object.values(db.counts).reduce((a, b) => a + b, 0),
    catalog.length,
  )
  for (const genre of Object.keys(genres)) assert.ok(db.counts[genre] > 0)
  for (const [id, title, , genre, count, , cover, url] of catalog) {
    assert.ok(Number.isSafeInteger(id) && title && genres[genre] && count > 0)
    assert.ok(!cover || cover.startsWith('https://'))
    assert.ok(url.startsWith('https://'))
  }
})
test('all curated IDs exist, each collection uses distinct shows and features are ready', () => {
  assert.ok(lists.length >= 16)
  assert.equal(lists.length, new Set(lists.map((l) => l.slug)).size)
  for (const l of lists) {
    assert.equal(new Set(l.ids).size, l.ids.length)
    assert.deepEqual(
      db.search({ list: l.slug }).items.map((s) => s.id),
      l.ids,
    )
  }
  for (const id of [...featured.map((f) => f.id), ...lists[0].ids.slice(0, 6)]) {
    assert.ok(episodes[id]?.length)
    assert.ok(fs.existsSync('web-public/thumbs/' + id + '.webp'))
  }
  for (const [id, items] of Object.entries(episodes)) {
    assert.notEqual(db.byId.get(+id)[3], 'music')
    for (const item of items) assert.ok(item.title && item.audio.startsWith('https://'))
  }
})
test('search matches Arabic characters and both digit sets, including inside a collection', () => {
  assert.equal(normalize('آب كيسه‌ ۱۶١'), normalize('اب کیسه161'))
  assert.equal(db.search({ query: 'راديو راه' }).items[0].id, 744021)
  assert.equal(db.search({ list: 'popular', query: 'طبقه 16' }).items[0].id, 152922)
  assert.equal(db.search({ list: 'missing' }).total, 0)
  assert.equal(db.search({ page: 0, limit: 900 }).items.length, 48)
  const a = db.search({ genre: 'books', sort: 'latest' }),
    b = db.search({ genre: 'books', sort: 'latest', page: 1 })
  assert.equal(a.total, db.counts.books)
  assert.ok(a.items.every((s) => s.genre === 'books'))
  assert.ok(a.items.at(-1).last >= b.items[0].last)
  assert.ok(!b.items.some((i) => a.items.some((j) => j.id === i.id)))
})
test('every language has playlists of its own shows by topic', async () => {
  const home = await (await get('home?lang=es')).json()
  assert.ok(home.playlists.length >= 8)
  for (const { slug, size } of home.playlists) {
    const found = await (await get('search?limit=48&list=' + slug)).json()
    assert.equal(found.total, size)
    assert.ok(found.items.every((s) => s.language === 'es' && s.genre === slug.slice(3) && !s.explicit))
  }
  assert.equal((await (await get('search?list=es-nothing')).json()).total, 0)
})
test('HTTP directory, offline detail and music fallback', async () => {
  const home = await (await get('home')).json()
  assert.equal(home.total, catalog.length)
  assert.equal((await get('shows/0')).status, 404)
  assert.deepEqual(
    (await (await get('saved?ids=11284,0,744021')).json()).map((s) => s.id),
    [11284, 744021],
  )
  const info = await (await get('shows/744021?recent=1')).json()
  assert.equal(info.episodes.length, episodes[744021].length)
  assert.equal(info.complete, false)
  const music = await (await get('shows/' + catalog.find((r) => r[3] === 'music')[0])).json()
  assert.deepEqual(music.episodes, [])
  assert.ok(music.show.link.startsWith('https://'))
})
test('feed parsing keeps playable unique enclosures and ignores entity declarations', () => {
  const item =
    '<item><title><![CDATA[سلام <b>دوست</b>]]></title><itunes:duration>1:05:07</itunes:duration><enclosure type="audio/mpeg" url="https://cdn.example.org/voice?a=1&amp;b=2"/></item>'
  assert.equal(duration('3:06'), 186)
  assert.equal(duration('no'), 0)
  const items = parseFeed(item + item + item.replace('https://cdn.example.org/voice', 'file:///test'))
  assert.equal(items.length, 1)
  assert.equal(items[0].seconds, 3907)
  assert.equal(items[0].audio, 'https://cdn.example.org/voice?a=1&b=2')
  assert.equal(parseFeed('<!ENTITY test "unsafe">' + item).length, 0)
})
test('episode notes are short plain text without links and hosting lines', () => {
  const item = (notes) =>
    '<item><title>Salt</title><description>' + notes + '</description><enclosure type="audio/mpeg" url="https://cdn.example.org/a"/></item>'
  const notes = (text) => parseFeed(item(text))[0].notes
  assert.equal(
    notes('<![CDATA[<p>Why the sea is salty &amp; what Ana&#39;s team found.</p><script>x()</script> https://example.org/x Hosted on Acast. See acast.com/privacy for more information.]]>'),
    "Why the sea is salty & what Ana's team found.",
  )
  assert.equal(notes('&lt;p&gt;Escaped twice, as many feeds do it.&lt;/p&gt;'), 'Escaped twice, as many feeds do it.')
  assert.equal(notes('Ep. 12'), undefined)
  const long = notes('word '.repeat(400))
  assert.ok(long.length <= 482 && long.endsWith(' …'))
})
const archive = (count) =>
  Array.from(
    { length: count },
    (_, i) =>
      `<item><title>قسمت ${count - i}</title><pubDate>${new Date(1.6e12 + (count - i) * 864e5).toUTCString()}</pubDate><description><![CDATA[${'متن '.repeat(400)}]]></description><enclosure type="audio/mpeg" url="https://cdn.example.org/${count - i}.mp3"/></item>`,
  )
const feedOf = (chunks) => async () =>
  new Response(
    new ReadableStream({
      async pull(c) {
        const next = chunks.shift()
        if (next instanceof Error) c.error(next)
        else if (next) c.enqueue(next)
        else c.close()
      },
    }),
  )
const source = { 7: 'https://feeds.acast.com/example' }
test('the whole archive is read, so the oldest episode is the real first one', async () => {
  const bytes = new TextEncoder().encode('<rss><channel>' + archive(654).join('\n') + '</channel></rss>')
  const chunks = []
  for (let i = 0; i < bytes.length; i += 16381) chunks.push(bytes.subarray(i, i + 16381))
  const { items, complete } = await fetchEpisodes(source, feedOf(chunks))
  assert.equal(items.length, 654)
  assert.equal(complete, true)
  assert.equal(items[0].title, 'قسمت 654')
  assert.equal(orderEpisodes(items)[0].title, 'قسمت 1')
})
test('an archive that breaks off or passes the limit is marked incomplete', async () => {
  const encode = (s) => new TextEncoder().encode(s)
  const broken = await fetchEpisodes(
    source,
    feedOf([encode(archive(150).slice(0, 90).join('')), new Error('timeout')]),
  )
  assert.equal(broken.items.length, 90)
  assert.equal(broken.complete, false)
  const long = await fetchEpisodes(source, feedOf([encode(archive(2600).join(''))]))
  assert.equal(long.items.length, 2500)
  assert.equal(long.complete, false)
})
test('episodes are ordered by date both ways, with undated ones last', () => {
  const list = [{ date: 3 }, { date: 0 }, { date: 1 }, { date: 2 }]
  assert.deepEqual(
    orderEpisodes(list).map((e) => e.date),
    [1, 2, 3, 0],
  )
  assert.deepEqual(
    orderEpisodes(list, 'newest').map((e) => e.date),
    [3, 2, 1, 0],
  )
  assert.equal(list[0].date, 3)
})
test('only allowlisted publisher hosts can be requested, including on redirect', async () => {
  let calls = 0
  const request = async () => {
    calls++
    return Response.redirect('https://unlisted.example.org/')
  }
  await fetchEpisodes({ 7: 'https://unlisted.example.org/' }, request)
  assert.equal(calls, 0)
  await fetchEpisodes({ 7: 'https://feeds.acast.com/example' }, request)
  assert.equal(calls, 1)
})
test('bot commands link to the correct view without conflicting with Telegram launch data', () => {
  for (const cmd of ['/start', '/genres', '/lists', '/search', '/random', '/world', '/help', 'رادیو راه']) {
    const out = reply(update(cmd), db, host)
    assert.equal(out.method, 'sendMessage')
    assert.equal(out.chat_id, 123)
    for (const key of out.reply_markup.inline_keyboard.flat()) {
      const url = new URL(key.web_app.url)
      assert.equal(url.origin, host)
      assert.ok(url.searchParams.has('open'))
      assert.equal(url.hash, '')
    }
  }
  const keys = reply(update('رادیو راه'), db, host).reply_markup.inline_keyboard.flat()
  assert.equal(new URL(keys[0].web_app.url).searchParams.get('open'), 'show/744021')
  assert.equal(new URL(keys.at(-1).web_app.url).searchParams.get('open'), 'search/رادیو راه')
  assert.equal(reply({ message: { text: '/start', chat: { id: -1, type: 'group' } } }, db, host), null)
})
test('Telegram rejects missing or wrong secret and accepts a signed test request', async () => {
  const env = { TELEGRAM_BOT_TOKEN: 'test-only' }
  const make = (secret, body) =>
    new Request(host + '/api/telegram', {
      method: 'POST',
      body,
      headers: { 'x-telegram-bot-api-secret-token': secret },
    })
  const secret = await webhookSecret(env.TELEGRAM_BOT_TOKEN)
  assert.equal((await api(make(secret, '{}'))).status, 403)
  assert.equal((await api(make('invalid', '{}'), env)).status, 403)
  assert.equal((await api(make(secret, 'invalid'), env)).status, 400)
  const r = await api(make(secret, JSON.stringify(update('/start'))), env)
  assert.equal((await r.json()).method, 'sendMessage')
})

test('Telegram uses the NabuCast public origin even when the webhook lives elsewhere', async () => {
  const env = { TELEGRAM_BOT_TOKEN: 'test-only', PUBLIC_APP_URL: 'https://cast.nabuxai.com' }
  const r = await api(
    new Request(host + '/api/telegram', {
      method: 'POST',
      headers: { 'X-Telegram-Bot-Api-Secret-Token': await webhookSecret(env.TELEGRAM_BOT_TOKEN) },
      body: JSON.stringify(update('/start')),
    }),
    env,
  )
  const reply = await r.json()
  assert.match(reply.text, /NabuCast/)
  for (const button of reply.reply_markup.inline_keyboard.flat()) {
    assert.equal(new URL(button.web_app.url).origin, env.PUBLIC_APP_URL)
  }
})

test('global filters combine with topic, chart rank and text, without duplicating a show', async () => {
  const home = db.home()
  assert.ok(home.international > 8000)
  assert.ok(Object.keys(home.languages).length >= 200)
  assert.ok(Object.keys(home.markets).length >= 160)
  assert.equal(
    Object.values(home.languages).reduce((a, b) => a + b),
    home.total,
  )
  assert.equal(db.search({ scope: 'world' }).total, home.international)
  assert.equal(db.search({ scope: 'world', language: 'fa' }).total, home.languages.fa)
  const chart = await (await get('search?scope=world&market=us&language=en')).json()
  assert.ok(chart.total > 35)
  assert.ok(chart.items.every((r, i) => r.language === 'en' && r.rank > (chart.items[i - 1]?.rank || 0)))
  const first = chart.items[0]
  const filtered = db.search({ market: 'us', language: 'en', genre: first.genre, query: first.title })
  assert.ok(filtered.items.some((x) => x.id === first.id && x.rank === first.rank))
  assert.equal(db.search({ language: 'none' }).total, 0)
  assert.equal(db.search({ market: 'constructor' }).total, 0)
  assert.equal(normalize('café'), normalize('cafe'))
  const world = load('world')
  const ids = world.filter((row) => row[8]).map((row) => row[8])
  assert.equal(ids.length, new Set(ids).size)
  for (const row of world) {
    assert.match(row[10], /^[a-z]{2,3}$/)
    for (const rank of Object.values(row[11])) assert.ok(Number.isInteger(rank) && rank >= 1 && rank <= 100)
  }
  const paths = reply(update('/world'), db, host)
    .reply_markup.inline_keyboard.flat()
    .map((key) => new URL(key.web_app.url).searchParams.get('open'))
  for (const path of ['world', 'world/en', 'world/ar', 'list/worldwide']) assert.ok(paths.includes(path))
})
test('with a user store the bot asks for the sender’s own number before anything else', async () => {
  const saved = new Map()
  const env = {
    TELEGRAM_BOT_TOKEN: 'test-only',
    NABUCAST_USERS: { get: async (id) => saved.get(id), put: async (id, phone) => void saved.set(id, phone) },
  }
  const secret = await webhookSecret(env.TELEGRAM_BOT_TOKEN)
  const send = async (message) =>
    (
      await api(
        new Request(host + '/api/telegram', {
          method: 'POST',
          headers: { 'X-Telegram-Bot-Api-Secret-Token': secret },
          body: JSON.stringify({ message }),
        }),
        env,
      )
    ).json()
  const base = { ...update('/start').message, from: { id: 123 } }
  const contact = (user_id, phone_number) => ({ ...base, text: undefined, contact: { user_id, phone_number } })
  for (const text of ['/start', '/world', 'رادیو راه']) {
    const asked = await send({ ...base, text })
    assert.equal(asked.reply_markup.keyboard[0][0].request_contact, true)
    assert.equal(asked.reply_markup.inline_keyboard, undefined)
  }
  // Someone else's card, a card with no account, and a malformed number do not verify.
  for (const card of [contact(999, '989120000000'), contact(undefined, '989120000000'), contact(base.from.id, 'x')])
    assert.ok((await send(card)).reply_markup.keyboard)
  assert.equal(saved.size, 0)
  // The language can be chosen before the number is confirmed, and the request follows it.
  assert.equal((await send({ ...base, text: '/language' })).reply_markup.keyboard.flat().length, 8)
  const turkish = await send({ ...base, text: 'Türkçe' })
  assert.match(turkish.text, /numaranı doğrula/)
  assert.equal(turkish.reply_markup.keyboard[0][0].request_contact, true)
  await send({ ...base, text: 'فارسی' })
  const welcome = await send(contact(base.from.id, '989120000000'))
  assert.ok(welcome.reply_markup.inline_keyboard.length)
  assert.deepEqual([...saved], [[String(base.from.id), '{"lang":"fa","phone":"+989120000000"}']])
  // The language keyboard changes the answers and is remembered with the number.
  const picker = await send({ ...base, text: '/language' })
  assert.deepEqual(picker.reply_markup.keyboard.flat().map((k) => k.text).slice(0, 2), ['English', 'فارسی'])
  const english = await send({ ...base, text: 'English' })
  assert.match(english.text, /now speaks English[\s\S]*Welcome to NabuCast/)
  assert.equal(JSON.parse(saved.get(String(base.from.id))).lang, 'en')
  assert.equal((await send({ ...base, text: '/world' })).text, 'Which language shall we start with?')
  assert.ok((await send({ ...base, text: '/world' })).reply_markup.inline_keyboard)
  assert.equal(ownPhone({ message: { ...contact(base.from.id, '+989120000000'), chat: { id: -5, type: 'group' } } }), null)
})
test('the bot starts in English and speaks the language each user chose', () => {
  const from = (text = '/start', language_code = 'fa') => ({
    message: { text, from: { id: 5, language_code }, chat: { id: 5, type: 'private' } },
  })
  assert.equal(botLanguages.length, 8)
  assert.equal(botLanguages[0], 'en')
  assert.deepEqual(['tr', 'ja', undefined, 'constructor'].map(userLanguage), ['tr', 'en', 'en', 'en'])
  assert.match(reply(from(), db, host).text, /Welcome to NabuCast/)
  const seen = new Set()
  for (const code of botLanguages)
    for (const cmd of ['/start', '/world', '/genres', '/lists', '/random', '/language', '/search', 'the daily', 'zzzzqq']) {
      const out = reply(from(cmd), db, host, true, code)
      assert.ok(out.text.length > 5 && !out.text.includes('undefined'), code + ' ' + cmd)
      const keys = (out.reply_markup.inline_keyboard || out.reply_markup.keyboard).flat()
      assert.ok(keys.length && keys.every((k) => k.text && !k.text.includes('undefined')), code + ' ' + cmd)
      for (const key of keys)
        if (key.web_app) assert.equal(new URL(key.web_app.url).searchParams.get('lang'), code)
      if (cmd === '/start') seen.add(out.text)
    }
  assert.equal(seen.size, 8)
  const german = reply(from('/genres'), db, host, true, 'de').reply_markup.inline_keyboard.flat()
  assert.equal(german.length, 22)
  assert.equal(german[1].text, 'Geschichte')
  // The collections of Persian shows are for the Persian interface.
  assert.equal(reply(from('/lists'), db, host, true, 'es').reply_markup.inline_keyboard.flat().length, 8)
  assert.equal(reply(from('/lists'), db, host, true, 'fa').reply_markup.inline_keyboard.flat().length, lists.length)
  const hit = reply(from('the daily'), db, host)
  assert.match(hit.text, /results for “the daily”[\s\S]*🎙 The Daily\n👤 The New York Times\n🏷 News & politics\n🎧 1,000 episodes/)
})
test('the bot asks for the channel first, then the number, and /delete starts over', async () => {
  const saved = new Map(),
    calls = []
  let status = 'left',
    broken = null
  // Stands in for api.telegram.org.
  const telegram = async (url, { body }) => {
    const method = url.split('/').at(-1),
      args = JSON.parse(body)
    calls.push([method, args])
    if (method !== 'getChatMember') return Response.json({ ok: true, result: true })
    return Response.json(broken ? { ok: false, description: broken } : { ok: true, result: { status } })
  }
  const gated = makeApi(load, telegram)
  const env = {
    TELEGRAM_BOT_TOKEN: 'test-only',
    NABUCAST_CHANNEL: '@example_channel',
    NABUCAST_USERS: {
      get: async (id) => saved.get(id),
      put: async (id, value) => void saved.set(id, value),
      delete: async (id) => void saved.delete(id),
    },
  }
  const secret = await webhookSecret(env.TELEGRAM_BOT_TOKEN)
  const post = async (update) => {
    calls.length = 0
    const r = await gated(
      new Request(host + '/api/telegram', {
        method: 'POST',
        headers: { 'X-Telegram-Bot-Api-Secret-Token': secret },
        body: JSON.stringify(update),
      }),
      env,
    )
    const body = await r.text()
    return body === 'OK' ? null : JSON.parse(body)
  }
  const chat = { id: 77, type: 'private' },
    from = { id: 77, language_code: 'fa' }
  const say = (text, more) => post({ message: { chat, from, text, ...more } })
  const called = (method) => calls.find(([name]) => name === method)?.[1]

  for (const text of ['/start', '/world', 'رادیو راه']) {
    const first = await say(text)
    const [[join], [done], ...others] = first.reply_markup.inline_keyboard
    assert.match(first.text, /Step 1 of 2/)
    assert.equal(join.url, 'https://t.me/example_channel')
    assert.equal(done.callback_data, 'joined')
    assert.equal(others.flat().length, 8)
  }
  // A language under the first message rewrites that message and is remembered.
  const press = (data = 'joined') => post({ callback_query: { id: 'q', from, data, message: { message_id: 9, chat } } })
  const persian = await press('lang:fa')
  assert.deepEqual([persian.method, persian.message_id], ['editMessageText', 9])
  assert.match(persian.text, /قدم ۱ از ۲/)
  assert.equal(JSON.parse(saved.get('77')).lang, 'fa')
  assert.equal(await press('lang:xx'), null)
  assert.equal(await press('other'), null)
  // The language and the privacy note are reachable before joining.
  assert.equal((await say('/language')).reply_markup.keyboard.flat().length, 8)
  assert.match((await say('/privacy')).text, /\/delete/)
  // Pressing the button without joining only shows an alert.
  assert.equal(await press(), null)
  assert.equal(called('answerCallbackQuery').show_alert, true)
  assert.equal(called('deleteMessage'), undefined)

  status = 'member'
  const asked = await press()
  assert.equal(asked.reply_markup.keyboard[0][0].request_contact, true)
  assert.match(asked.text, /قدم ۲ از ۲[\s\S]*فقط برای شناسایی/)
  assert.equal(called('answerCallbackQuery').show_alert, false)
  assert.equal(called('deleteMessage').message_id, 9)
  assert.equal(called('setChatMenuButton'), undefined)

  const welcome = await say(undefined, { contact: { user_id: 77, phone_number: '96890000000' } })
  assert.ok(welcome.reply_markup.inline_keyboard[0][0].web_app)
  assert.match(called('setChatMenuButton').menu_button.web_app.url, /\?lang=fa$/)
  assert.equal(called('getChatMember'), undefined) // a recent yes is remembered
  assert.ok((await say('/world')).reply_markup.inline_keyboard[0][0].web_app)

  const gone = await say('/delete')
  assert.equal(gone.reply_markup.remove_keyboard, true)
  assert.equal(saved.size, 0)
  assert.equal(called('setChatMenuButton').menu_button.type, 'commands')
  assert.equal((await say('/start')).reply_markup.keyboard[0][0].request_contact, true)

  // Somebody who leaves is stopped again; a bot without its admin right locks nobody out.
  status = 'left'
  assert.equal(await press(), null)
  assert.ok((await say('/start')).reply_markup.inline_keyboard[1][0].callback_data)
  broken = 'Bad Request: member list is inaccessible'
  assert.equal((await say('/start')).reply_markup.keyboard[0][0].request_contact, true)
  broken = 'Bad Request: user not found'
  assert.ok((await say('/start')).reply_markup.inline_keyboard[1][0].callback_data)
  assert.equal(await post({ message: { chat: { id: -1, type: 'group' }, from, text: '/start' } }), null)
  // Without a user store, the button beside the text field still follows the language just picked.
  delete env.NABUCAST_USERS
  broken = null
  status = 'member'
  await say('فارسی')
  assert.match(called('setChatMenuButton').menu_button.web_app.url, /\?lang=fa$/)
  await press('lang:ar')
  assert.match(called('setChatMenuButton').menu_button.web_app.url, /\?lang=ar$/)
})
test('the steps before the menu exist in all eight languages', () => {
  for (const code of botLanguages) {
    const text = gateText(code)
    for (const key of ['join', 'joinButton', 'joinedButton', 'notJoined', 'thanks', 'number', 'why', 'privacy', 'erased'])
      assert.ok(text[key]?.length > 5, code + ' ' + key)
    assert.ok(text.notJoined.length <= 200) // the limit of an alert
  }
})
test('every interface language has every main text, with the same blanks to fill', () => {
  const blanks = (text) => (text.match(/\{\w+\}/g) || []).sort().join()
  const main = Object.keys(messages.de)
  assert.deepEqual(Object.keys(messages), botLanguages)
  assert.ok(main.length > 130)
  for (const code of botLanguages) {
    for (const key of main) assert.ok(messages[code][key], code + ' ' + key)
    for (const [key, text] of Object.entries(messages[code])) {
      assert.ok(messages.en[key], code + ' has an unknown text ' + key)
      assert.equal(blanks(text), blanks(messages.en[key]), code + ' ' + key)
    }
    for (const genre of Object.keys(genres)) assert.ok(genreName(genre, code))
    assert.equal(new Set(listsFor(code).map((l) => listTitle(l, code))).size, listsFor(code).length)
  }
  assert.equal(translate('de', 'sumDownload'), messages.en.sumDownload)
  assert.equal(translate('en', 'episodes', { n: '5' }), '5 episodes')
  // Each text the components ask for exists.
  for (const dir of ['app', 'app/components', 'app/composables'])
    for (const file of fs.readdirSync(dir).filter((f) => /\.(vue|js)$/.test(f)))
      for (const [, key] of fs.readFileSync(dir + '/' + file, 'utf8').matchAll(/\bt\('(\w+)'/g))
        assert.ok(messages.en[key], file + ' asks for ' + key)
  for (const [, key] of [...viewModes, ...voices]) assert.ok(messages.en[key])
})
test('the home page opens with shows in the interface language', async () => {
  for (const code of botLanguages.filter((c) => c !== 'fa')) {
    const home = await (await get('home?lang=' + code)).json()
    assert.equal(home.picks.length, 3)
    const shows = [...home.picks, ...home.popular].map((id) => home.items.find((s) => s.id === id))
    assert.ok(shows.length >= 9, code)
    assert.ok(shows.every((s) => s.language === code && s.cover && !s.explicit), code)
    assert.ok(!shows.some((s) => /quran|القرآن|القران/i.test(s.title)), code)
    assert.equal(
      Object.values(home.counts).reduce((a, b) => a + b),
      home.languages[code],
    )
  }
  assert.equal((await (await get('home?lang=xx')).json()).popular.length, 0)
  const mixed = await (await get('search?query=history&prefer=en')).json()
  assert.ok(mixed.items.slice(0, 12).every((s) => s.language === 'en'))
  const persian = await (await get('search?query=history&prefer=es')).json()
  assert.equal(persian.total, mixed.total)
})
