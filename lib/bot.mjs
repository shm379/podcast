import { genres, lists, fa } from '../shared/lists.mjs'
const menu = [
  ['خانه', ''],
  ['فهرست‌ها', 'lists'],
  ['دسته‌بندی‌ها', 'genres'],
  ['کتابخانه', 'library'],
]
export function reply(update, directory, origin) {
  const msg = update?.message
  if (
    msg?.chat?.type !== 'private' ||
    !Number.isSafeInteger(msg.chat.id) ||
    msg.from?.is_bot ||
    typeof msg.text !== 'string'
  )
    return null
  const [cmd, ...rest] = msg.text.trim().split(/\s+/)
  const command = cmd.split('@')[0].toLowerCase()
  const button = ([text, path]) => ({
    text,
    web_app: {
      url: origin + '/?open=' + encodeURIComponent(new TextDecoder().decode(new TextEncoder().encode(path))),
    },
  })
  let text, rows
  if (['/start', '/help', '/home'].includes(command)) {
    text =
      'به NabuCast خوش آمدی 🎧\n\nاز بین ' +
      fa(directory.home().total) +
      ' پادکست به ' +
      fa(Object.keys(directory.languages).length) +
      ' زبان انتخاب کن یا اسم برنامه و سازنده‌اش را بنویس.'
    rows = [
      [['🎧 باز کردن NabuCast', '']],
      [
        ['🌍 پادکست‌های جهان', 'world'],
        ['پادکست‌های فارسی', 'world/fa'],
      ],
      [menu[1], menu[2]],
      [['پادکست‌های محبوب', 'list/popular'], menu[3]],
    ]
  } else if (command === '/world') {
    text = 'از کدام زبان شروع کنیم؟'
    rows = [
      [['همهٔ زبان‌ها و کشورها', 'world']],
      [
        ['انگلیسی', 'world/en'],
        ['عربی', 'world/ar'],
      ],
      [
        ['اسپانیایی', 'world/es'],
        ['فرانسوی', 'world/fr'],
      ],
      [
        ['آلمانی', 'world/de'],
        ['ترکی', 'world/tr'],
      ],
      [['پیشنهادهای جهانی', 'list/worldwide']],
    ]
  } else if (command === '/genres' || command === '/lists') {
    const entries =
      command === '/genres'
        ? Object.entries(genres).map(([id, label]) => [label, 'genre/' + id])
        : lists.map((l) => [l.title, 'list/' + l.slug])
    text = command === '/genres' ? 'چه موضوعی دوست داری؟' : 'برای چه لحظه‌ای پادکست می‌خوای؟'
    rows = []
    for (let i = 0; i < entries.length; i += 2) rows.push(entries.slice(i, i + 2))
  } else if (command === '/random') {
    const choices = lists[0].ids
    const [show] = directory.select([choices[Math.floor(Math.random() * choices.length)]])
    text = show.title + ' · ' + genres[show.genre]
    rows = [[['شنیدن ' + show.title, 'show/' + show.id]]]
  } else {
    const q = (command === '/search' ? rest.join(' ') : msg.text.trim()).slice(0, 90)
    const { total, items } = q ? directory.search({ query: q, limit: 6 }) : { total: 0, items: [] }
    text = !q
      ? 'نام یک پادکست یا سازنده را برایم بنویس.'
      : total
        ? fa(total) + ' نتیجه برای «' + q + '»'
        : 'چیزی پیدا نشد. نام کوتاه‌تری امتحان کن.'
    rows = items.map((s) => [[s.title.slice(0, 44) + ' · ' + genres[s.genre], 'show/' + s.id]])
    rows.push([[total ? 'همهٔ نتایج' : 'جست‌وجو در NabuCast', 'search/' + q]])
  }
  return {
    method: 'sendMessage',
    chat_id: msg.chat.id,
    text,
    reply_markup: { inline_keyboard: rows.map((row) => row.map(button)) },
  }
}
export async function webhookSecret(key) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('mojcast/webhook:' + key))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}
