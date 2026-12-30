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
  await send('setMyCommands', {
    commands: [
      ['start', 'شروع'],
      ['lists', 'فهرست‌های شنیدنی'],
      ['genres', 'دسته‌بندی‌ها'],
      ['world', 'پادکست‌های جهان'],
      ['search', 'جست‌وجوی پادکست'],
      ['random', 'پیشنهاد تصادفی'],
    ].map(([command, description]) => ({ command, description })),
  })
  await send('setChatMenuButton', {
    menu_button: { type: 'web_app', text: 'NabuCast', web_app: { url: origin } },
  })
  await send('setWebhook', {
    url: origin + '/api/telegram',
    allowed_updates: ['message'],
    secret_token: await webhookSecret(key),
  })
  console.log('Telegram webhook and menu configured.')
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
