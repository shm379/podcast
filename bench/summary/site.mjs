// The built site in real Chrome: import a transcript, press the summary button, read what a listener sees.
import { readFileSync, writeFileSync } from 'node:fs'
import puppeteer from 'puppeteer-core'
const phone = process.argv[2] === 'phone'
const ep = JSON.parse(readFileSync('out/' + (phone ? 'fa-short' : 'fa-long') + '.json'))
const t = (s) => new Date(s * 1000).toISOString().slice(11, 23).replace('.', ',')
writeFileSync('/tmp/a.srt', ep.cues.map((c, i) => `${i + 1}\n${t(c.start)} --> ${t(c.end)}\n${c.text}\n`).join('\n'))
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: false,
  protocolTimeout: 900000,
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist'],
})
const tab = await browser.newPage()
tab.on('pageerror', (e) => console.log('pageerror', e.message))
tab.on('console', (m) => m.type() === 'error' && console.log('console', m.text().slice(0, 300)))
if (phone) await tab.setUserAgent('Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36')
await tab.setViewport(phone ? { width: 390, height: 844, deviceScaleFactor: 2 } : { width: 1100, height: 900 })
const models = new Set()
tab.on('request', (r) => r.url().includes('LiquidAI') && models.add(r.url().split('/').slice(3, 7).join('/')))
await tab.goto('http://localhost:3000/#/show/744021')
setTimeout(async () => { console.log('timeout', tab.url(), (await tab.evaluate(() => document.body.innerText)).slice(0, 400)); process.exit(1) }, 720000)
await tab.waitForSelector('.episode-play', { timeout: 60000 })
await tab.evaluate(() => document.querySelector('.episode-play').click())
await tab.waitForSelector('.caption-button', { timeout: 30000 })
await tab.evaluate(() => { document.querySelector('audio').pause(); document.querySelector('.caption-button').click() })
const input = await tab.waitForSelector('input[type=file][accept*=srt]', { timeout: 30000 })
await tab.select('.sub-settings .sort select', 'fa')
await input.uploadFile('/tmp/a.srt')
await tab.waitForSelector('.sub-summary button.primary', { timeout: 30000 })
const text = () => tab.$eval('.sub-summary', (e) => e.innerText)
console.log('before:', await text())
const shot = async (name) => {
  const e = await tab.$('.sub-summary')
  const b = await e.screenshot({ type: 'jpeg', quality: 60, encoding: 'base64' })
  for (let i = 0; i < b.length; i += 8000) console.log('IMG ' + name + ' ' + b.slice(i, i + 8000))
}
await shot('before')
const start = Date.now()
// Persian source has English as its caption language, so the summary is asked for in Persian by itself.
await tab.$eval('.sub-summary button.primary', (b) => b.click())
let last = ''
while (Date.now() - start < 600000) {
  await new Promise((r) => setTimeout(r, 1000))
  const now = (await text()).split('\n')[0].replace(/[۰-۹]+٪/, '')
  if (now !== last) console.log(Math.round((Date.now() - start) / 1000) + 's', (last = now))
  if (await tab.$('.sub-summary > strong, .sub-summary > .sub-error')) break
}
console.log('after:', await text())
await shot('after')
console.log('models', [...models].join(' '))
await tab.reload()
console.log('saved keys', await tab.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('summary')).length))
await browser.close()
process.exit()
