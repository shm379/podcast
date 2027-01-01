import { readFileSync } from 'node:fs'
import { reply, webhookSecret } from '../lib/bot.mjs'
import { directory } from '../lib/directory.mjs'
const key = process.env.TELEGRAM_BOT_TOKEN
if (!key || !process.env.PUBLIC_APP_URL?.startsWith('https://'))
  throw Error('Configure TELEGRAM_BOT_TOKEN and PUBLIC_APP_URL first')
const origin = new URL(process.env.PUBLIC_APP_URL).origin
async function send(method, body) {
  const res = await fetch('https://api.telegram.org/bot' + key + '/' + method, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => null)
  if (!res?.ok) throw Error('Telegram ' + method + ' failed, status ' + (res?.status || 'offline'))
  return (await res.json()).result
}
if (process.argv[2] === 'setup') {
  // Commands and the profile text in each interface language; English is also the default.
  const texts = {
    fa: ['شروع', 'فهرست‌های شنیدنی', 'دسته‌بندی‌ها', 'پادکست‌های جهان', 'جست‌وجوی پادکست', 'پیشنهاد تصادفی', 'زبان ربات', 'پادکست‌های ایران و جهان، با متن هم‌زمان و زیرنویس ترجمه‌شده.'],
    en: ['Start', 'Collections', 'Topics', 'Podcasts of the world', 'Search for a podcast', 'Surprise me', 'Bot language', 'Podcasts from Iran and the world, with live transcripts and translated captions.'],
    ar: ['ابدأ', 'القوائم', 'المواضيع', 'بودكاست العالم', 'ابحث عن بودكاست', 'اقتراح عشوائي', 'لغة البوت', 'بودكاست من إيران والعالم، مع نص مباشر وترجمة.'],
    tr: ['Başla', 'Listeler', 'Konular', 'Dünya podcastleri', 'Podcast ara', 'Rastgele öneri', 'Bot dili', 'İran’dan ve dünyadan podcastler; canlı metin ve çevrilmiş altyazıyla.'],
    es: ['Empezar', 'Colecciones', 'Temas', 'Pódcast del mundo', 'Buscar un pódcast', 'Sorpréndeme', 'Idioma del bot', 'Pódcast de Irán y del mundo, con transcripción en vivo y subtítulos traducidos.'],
    fr: ['Démarrer', 'Sélections', 'Thèmes', 'Podcasts du monde', 'Chercher un podcast', 'Au hasard', 'Langue du bot', 'Des podcasts d’Iran et du monde, avec transcription en direct et sous-titres traduits.'],
    de: ['Start', 'Sammlungen', 'Themen', 'Podcasts der Welt', 'Podcast suchen', 'Überrasch mich', 'Sprache des Bots', 'Podcasts aus dem Iran und der Welt, mit Live-Transkript und übersetzten Untertiteln.'],
    ru: ['Начать', 'Подборки', 'Темы', 'Подкасты мира', 'Найти подкаст', 'Случайный подкаст', 'Язык бота', 'Подкасты Ирана и мира с живой расшифровкой и переводом субтитров.'],
  }
  const names = ['start', 'lists', 'genres', 'world', 'search', 'random', 'language']
  const rights = {
    fa: ['حریم خصوصی', 'حذف اطلاعات من'],
    en: ['Privacy', 'Delete my data'],
    ar: ['الخصوصية', 'حذف بياناتي'],
    tr: ['Gizlilik', 'Verilerimi sil'],
    es: ['Privacidad', 'Borrar mis datos'],
    fr: ['Confidentialité', 'Supprimer mes données'],
    de: ['Datenschutz', 'Meine Daten löschen'],
    ru: ['Конфиденциальность', 'Удалить мои данные'],
  }
  // Users must pass the channel and the phone number first, so the app button is given to each
  // of them by the webhook. Without the bot as an administrator the channel cannot be checked.
  const channel = process.env.NABUCAST_CHANNEL,
    gated = !!(channel || process.env.NABUCAST_USERS_FILE)
  if (channel) {
    const me = await send('getMe', {})
    const { status } = await send('getChatMember', { chat_id: channel, user_id: me.id }).catch(() => ({}))
    if (status !== 'administrator') throw Error('Make @' + me.username + ' an administrator of ' + channel + ' first')
  }
  for (const [code, labels] of [['', texts.en], ...Object.entries(texts)]) {
    const language_code = code || undefined
    await send('setMyCommands', {
      commands: [
        ...names.map((command, i) => ({ command, description: labels[i] })),
        ...(gated ? ['privacy', 'delete'] : []).map((command, i) => ({
          command,
          description: rights[code || 'en'][i],
        })),
      ],
      language_code,
    })
    await send('setMyShortDescription', { short_description: labels[7], language_code })
    await send('setMyDescription', { description: labels[7], language_code })
  }
  await send('setChatMenuButton', {
    menu_button: gated ? { type: 'commands' } : { type: 'web_app', text: 'NabuCast', web_app: { url: origin } },
  })
  await send('setWebhook', {
    url: origin + '/api/telegram',
    allowed_updates: ['message', 'callback_query'],
    secret_token: await webhookSecret(key),
  })
  console.log('Telegram webhook and menu configured.')
} else if (process.argv[2] === 'photo') {
  const body = new FormData()
  body.set('photo', JSON.stringify({ type: 'static', photo: 'attach://file' }))
  body.set('file', new Blob([readFileSync(process.argv[3] || 'assets/bot-photo.jpg')], { type: 'image/jpeg' }), 'photo.jpg')
  const res = await fetch('https://api.telegram.org/bot' + key + '/setMyProfilePhoto', { method: 'POST', body })
  const answer = await res.json()
  if (!answer.ok) throw Error('Telegram setMyProfilePhoto failed: ' + answer.description)
  console.log('Profile photo set.')
} else if (process.argv[2] === 'poll') {
  if ((await send('getWebhookInfo', {})).url)
    throw Error('Webhook is active. Polling cannot run concurrently.')
  const db = directory(
    JSON.parse(readFileSync('data/catalog.json')),
    [],
    JSON.parse(readFileSync('data/world.json')),
  )
  let offset = 0
  for (;;) {
    const updates = await send('getUpdates', { offset, timeout: 25, allowed_updates: ['message'] })
    for (const update of updates) {
      const out = reply(update, db, origin)
      if (out) {
        const { method, ...args } = out
        await send(method, args)
      }
      offset = update.update_id + 1
    }
  }
}
