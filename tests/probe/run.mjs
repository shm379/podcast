// Real-browser probe over plain WebDriver: node tests/probe/run.mjs chrome|chrome-video|firefox|safari
import http from 'node:http'
import https from 'node:https'
import fs from 'node:fs'
import { spawn, execSync } from 'node:child_process'
import worker from '../../dist/server/index.js'
const which = process.argv[2]
const out = 'probe-out'
fs.mkdirSync(out, { recursive: true })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
// 3 minutes of a soft tone: the browser must hear real sound.
const rate = 16000,
  secs = 180,
  wav = Buffer.alloc(44 + rate * secs * 2)
wav.write('RIFF', 0); wav.writeUInt32LE(36 + rate * secs * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16)
wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28)
wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(rate * secs * 2, 40)
for (let i = 0; i < rate * secs; i++) wav.writeInt16LE(Math.round(9000 * Math.sin((i * 2 * Math.PI * 330) / rate)), 44 + i * 2)
// Chrome opens the window by itself on https pages only.
const secure = process.argv[2] !== 'safari'
const O = secure ? 'https://localhost:3443' : 'http://127.0.0.1:3000'
if (secure) execSync('openssl req -x509 -newkey rsa:2048 -nodes -keyout /tmp/k.pem -out /tmp/c.pem -days 2 -subj /CN=localhost -addext subjectAltName=DNS:localhost', { stdio: 'ignore' })
const server = (secure ? (h) => https.createServer({ key: fs.readFileSync('/tmp/k.pem'), cert: fs.readFileSync('/tmp/c.pem') }, h) : http.createServer)(async (req, res) => {
  if (req.url === '/test.wav') {
    const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '')
    const a = m ? +m[1] : 0, b = m && m[2] ? +m[2] : wav.length - 1
    res.writeHead(m ? 206 : 200, { 'content-type': 'audio/wav', 'accept-ranges': 'bytes', 'content-length': b - a + 1, ...(m ? { 'content-range': `bytes ${a}-${b}/${wav.length}` } : {}) })
    return res.end(wav.subarray(a, b + 1))
  }
  if (req.url === '/control') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    return res.end(`<body style="background:#fff;font:40px sans-serif"><p>plain text</p><canvas id=c width=720 height=300></canvas><video id=v muted playsinline style="width:200px;height:90px"></video><button id=b style="font-size:40px">open</button><script>
      const x=c.getContext('2d');let n=0;const p=()=>{x.fillStyle='#246';x.fillRect(0,0,720,300);x.fillStyle='#fff';x.font='60px sans-serif';x.fillText('frame '+n++,50,150)};p();
      v.srcObject=c.captureStream();v.play().catch(e=>window.pe=e.name);setInterval(p,200);window.log=[];
      b.onclick=()=>v.requestPictureInPicture().then(()=>log.push('open'),e=>log.push(e.name+': '+e.message))</script>`)
  }
  const r = await worker.fetch(new Request(O + req.url), {})
  let body = Buffer.from(await r.arrayBuffer())
  if (req.url.startsWith('/api/shows/')) {
    const j = JSON.parse(body); j.episodes.forEach((e, i) => { e.audio = O + '/test.wav' + (i ? '?' + i : ''); e.seconds = secs }); body = Buffer.from(JSON.stringify(j))
  }
  res.writeHead(r.status, { 'content-type': r.headers.get('content-type') || 'text/plain' }); res.end(body)
}).listen(secure ? 3443 : 3000)
const log = [], note = (k, v) => { log.push([k, v]); console.log((v === false ? 'FAIL ' : 'ok   ') + k, typeof v === 'boolean' ? '' : JSON.stringify(v)) }
const drivers = {
  chrome: ['chromedriver', ['--port=4444']],
  'chrome-video': ['chromedriver', ['--port=4444']],
  firefox: ['geckodriver', ['--port=4444']],
  safari: ['safaridriver', ['-p', '4444']],
}
const driver = spawn(process.env.DRIVER || drivers[which][0], drivers[which][1], { stdio: 'inherit' })
await wait(2500)
const wd = async (method, path, body) => {
  const r = await fetch('http://127.0.0.1:4444' + path, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) })
  const j = await r.json()
  if (j.value?.error) throw Error(path + ' ' + j.value.error + ': ' + j.value.message?.slice(0, 300))
  return j.value
}
const profile = fs.mkdtempSync('/tmp/probe-')
if (which.startsWith('chrome')) {
  fs.mkdirSync(profile + '/Default')
  fs.writeFileSync(profile + '/Default/Preferences', JSON.stringify({ profile: { content_settings: { exceptions: { auto_picture_in_picture: { 'https://localhost:3443,*': { setting: 1, last_modified: '13400000000000000' } } } } } }))
}
const caps = which.startsWith('chrome')
  ? { browserName: 'chrome', 'goog:chromeOptions': { args: ['--no-sandbox', '--user-data-dir=' + profile, '--no-first-run', '--ignore-certificate-errors', '--enable-features=AutoPictureInPictureForVideoPlayback,MediaSessionEnterPictureInPicture,BrowserInitiatedAutomaticPictureInPicture'], excludeSwitches: [] } }
  : which === 'firefox' ? { browserName: 'firefox', 'moz:firefoxOptions': { prefs: { 'media.autoplay.default': 0 } } } : { browserName: 'safari' }
let S
try {
  const session = await wd('POST', '/session', { capabilities: { alwaysMatch: { ...caps, ...(secure ? { acceptInsecureCerts: true } : {}) } } })
  S = '/session/' + session.sessionId
  note('browser', session.capabilities.browserName + ' ' + session.capabilities.browserVersion)
  const run = (script, ...args) => wd('POST', S + '/execute/sync', { script, args })
  const go = (url) => wd('POST', S + '/url', { url })
  const click = async (css) => { console.log('click ' + css); await run(`document.querySelector(arguments[0])?.scrollIntoView({block:'center'})`, css); const e = await wd('POST', S + '/element', { using: 'css selector', value: css }); await wd('POST', S + '/element/' + Object.values(e)[0] + '/click', {}) }
  const until = async (name, script, ...args) => { for (let i = 0; i < 40; i++) { const v = await run(script, ...args).catch(() => null); if (v) { note(name, v); return v } await wait(250) } note(name, false) }
  const shot = async (name) => { try { fs.writeFileSync(`${out}/${which}-${name}.png`, Buffer.from(await wd('GET', S + '/screenshot'), 'base64')) } catch (e) { console.log(e.message) } try { execSync(which === 'safari' ? `screencapture -x ${out}/${which}-${name}-screen.png` : `import -window root ${out}/${which}-${name}-screen.png`) } catch {}
    for (const f of [`${out}/${which}-${name}.png`, `${out}/${which}-${name}-screen.png`]) try { execSync(which === 'safari' ? `sips -Z 900 -s format jpeg ${f} --out /tmp/s.jpg` : `convert ${f} -resize 900x -quality 60 /tmp/s.jpg`, { stdio: 'ignore' }); console.log('IMG ' + f.split('/')[1] + ' ' + fs.readFileSync('/tmp/s.jpg').toString('base64')) } catch {} }
  if (which === 'chrome-video') await wd('POST', S + '/goog/cdp/execute', { cmd: 'Page.addScriptToEvaluateOnNewDocument', params: { source: 'delete window.documentPictureInPicture' } })
  await wd('POST', S + '/timeouts', { implicit: 8000 })
  await wd('POST', S + '/window/rect', { x: 0, y: 0, width: 1200, height: 800 }).catch((e) => console.log(e.message))
  if (which === 'safari' && process.env.CONTROL) {
    await go(O + '/control'); await wait(2500); await shot('control')
    note('control video', await run('return [v.readyState,v.videoWidth,v.paused,window.pe||null]'))
    await click('#b'); await wait(2500)
    note('control opens', await run('return [log,!!document.pictureInPictureElement]'))
    await shot('control-open')
    await run('if(document.pictureInPictureElement)document.exitPictureInPicture()')
  }
  await go(O + '/')
  if (which === 'safari') { await wait(1500); await shot('home') }
  await run(`return fetch('/api/shows/744021?recent=1').then(r=>r.json()).then(d=>{const e=d.episodes[0];
    const cues=[...Array(60)].map((_,i)=>({start:i*3,end:i*3+2.6,text:'This is English line number '+(i+1)+', a little longer than usual.',raw:''}));
    const translated=Object.fromEntries(cues.map((c,i)=>[i,'این ترجمهٔ فارسی سطر '+(i+1)+' است، کمی بلندتر از معمول.']));
    localStorage.setItem('nabucast:transcript:'+d.show.id+':'+e.date+':'+e.title,JSON.stringify({source:'en',target:'fa',cues,translated,offset:0}))})`)
  await go(O + '/?p=1#/show/744021')
  await click('.episode .episode-name')
  await until('playing', `return document.querySelector('audio').currentTime>0.5`)
  if (which === 'safari') {
    note('layout', await run(`const r=(q)=>{const e=document.querySelector(q);if(!e)return q+' missing';const b=e.getBoundingClientRect();return [q,Math.round(b.x),Math.round(b.y),Math.round(b.width),Math.round(b.height)].join(' ')};return [innerWidth,innerHeight,scrollX,scrollY,document.documentElement.scrollWidth,document.documentElement.scrollHeight,r('.shell'),r('main'),r('.player'),r('.caption-button'),r('.pip-source'),r('aside')]`))
    await shot('page')
  }
  await click('.caption-button')
  await run(`[...document.querySelectorAll('.subtitle-dialog button')].find(b=>b.textContent.includes('باز کردن متن'))?.click()`)
  await wait(400)
  await shot('panel')
  note('picker in the panel', await run(`return document.querySelectorAll('.subtitle-dialog .view-picker button').length`))
  await run(`document.querySelector('.sub-head .icon').click()`)
  await until('line over the player shows only the translation', `const l=document.querySelector('.subtitle-live');return l&&l.children.length===1&&/ترجمه/.test(l.textContent)&&l.textContent`)
  const pip = which === 'chrome' || which === 'firefox'
  if (which === 'safari') note('source video', await run(`const v=document.querySelector('.pip-source');window.__e=[];document.addEventListener('click',e=>__e.push('click '+(e.target.closest('button')?.ariaLabel||e.target.closest('button')?.getAttribute('aria-label')||e.target.tagName)+' '+e.clientX+','+e.clientY),true);addEventListener('unhandledrejection',e=>__e.push('rejection '+e.reason));addEventListener('error',e=>__e.push('error '+e.message));const bt=document.querySelector('[aria-label="پنجرهٔ شناور زیرنویس"]').getBoundingClientRect();__e.push('button '+Math.round(bt.x)+','+Math.round(bt.y)+' dialog '+document.querySelector('dialog').open);const o=v.requestPictureInPicture;v.requestPictureInPicture=function(){const p=o.call(v);p.catch(e=>__e.push(e.name+': '+e.message));return p};const t=v.srcObject&&v.srcObject.getVideoTracks()[0];return [v.readyState,v.videoWidth,v.videoHeight,v.paused,v.disablePictureInPicture,document.pictureInPictureEnabled,t&&t.readyState,t&&t.muted]`))
  await click('[aria-label="پنجرهٔ شناور زیرنویس"]')
  if (which === 'safari') { await wait(1500); note('window error', await run('return window.__e')); await run(`document.querySelector('[aria-label="پنجرهٔ شناور زیرنویس"]').click()`); await wait(1500); note('after a scripted click', await run('return window.__e')); }
  const inside = `const d=window.documentPictureInPicture&&documentPictureInPicture.window&&documentPictureInPicture.window.document;`
  if (pip) {
    await until('window opens with the translation', inside + `return d&&d.querySelector('.pip-lines')&&/ترجمه/.test(d.querySelector('.pip-lines').textContent)&&d.querySelector('.pip-lines').textContent`)
    note('font and layout reached the window', await run(inside + `const s=d.defaultView.getComputedStyle(d.querySelector('.pip-lines'));return [s.fontFamily.slice(0,30),s.textAlign,d.documentElement.dir,d.defaultView.innerWidth,d.defaultView.innerHeight]`))
    await shot('window')
    for (const [i, name] of [[0, 'original only'], [2, 'both'], [1, 'translation only']]) {
      await run(inside + `d.querySelectorAll('.view-picker button')[${i}].click()`)
      await wait(300)
      note(name, await run(inside + `return [...d.querySelectorAll('.pip-lines bdi')].map(b=>b.textContent)`))
      if (i === 2) await shot('both')
    }
    const a = await run(inside + `return d.querySelector('.pip-lines').textContent`)
    await wait(3600)
    note('the window follows the sound', a !== (await run(inside + `return d.querySelector('.pip-lines').textContent`)))
    await run(inside + `d.querySelectorAll('.pip-controls button')[1].click()`); await wait(400)
    note('pause works from the window', await run(`return document.querySelector('audio').paused`))
    await run(inside + `d.querySelectorAll('.pip-controls button')[1].click()`); await wait(400)
    note('play works from the window', await run(`return !document.querySelector('audio').paused`))
    await click('[aria-label="پنجرهٔ شناور زیرنویس"]'); await wait(500)
    note('the button closes it', await run(`return !documentPictureInPicture.window && document.querySelector('[aria-label="پنجرهٔ شناور زیرنویس"]').ariaPressed==='false'`))
  } else {
    await until('video window opens', `return document.pictureInPictureElement&&document.pictureInPictureElement.className`)
    await wait(1200)
    note('painted frame', await run(`const v=document.querySelector('.pip-source'),c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;const x=c.getContext('2d');x.drawImage(v,0,0);window.__f=c.toDataURL();const p=x.getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<p.length;i+=4)if(p[i]>150)n++;return [c.width,c.height,n]`))
    fs.writeFileSync(`${out}/${which}-frame.png`, Buffer.from((await run('return window.__f')).split(',')[1], 'base64'))
    await shot('window')
    await click('[aria-label="پنجرهٔ شناور زیرنویس"]'); await wait(600)
    note('the button closes it', await run(`return !document.pictureInPictureElement`))
  }
  // Another tab
  const main = await wd('GET', S + '/window')
  if (which !== 'safari') {
    await run(`window.__log=[];const orig=navigator.userActivation;setInterval(()=>{const w=window.documentPictureInPicture&&documentPictureInPicture.window;const v=[document.visibilityState,!!w,!!document.pictureInPictureElement,w&&w.document.querySelector('.pip-lines')?.textContent.slice(0,40)].join('|');if(__log.at(-1)!==v)__log.push(v)},200)`)
    await wait(2500)
    const { handle } = await wd('POST', S + '/window/new', { type: 'tab' })
    await wd('POST', S + '/window', { handle })
    if (which.startsWith('chrome')) { const t = await wd('POST', S + '/goog/cdp/execute', { cmd: 'Target.getTargetInfo', params: {} }); await wd('POST', S + '/goog/cdp/execute', { cmd: 'Target.activateTarget', params: { targetId: t.targetInfo.targetId } }) }
    await go('data:text/html,<h1>another tab</h1>')
    await wait(5000)
    await shot('other-tab')
    await wd('POST', S + '/window', { handle: main }).catch((e) => console.log(e.message))
    await wait(800)
    note('while another tab was in front', await run('return window.__log'))
    note('seen from the first tab', await run(`return {hidden:document.visibilityState,doc:!!(window.documentPictureInPicture&&documentPictureInPicture.window),video:!!document.pictureInPictureElement,text:window.documentPictureInPicture&&documentPictureInPicture.window&&documentPictureInPicture.window.document.querySelector('.pip-lines')?.textContent,t:document.querySelector('audio').currentTime}`))
  }
} catch (e) { note('error ' + e.message, false) }
fs.writeFileSync(`${out}/${which}.json`, JSON.stringify(log, null, 1))
if (S) await wd('DELETE', S).catch(() => {})
driver.kill(); server.close(); process.exit(0)
