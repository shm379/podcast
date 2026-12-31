import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { transcribe } from './lib.mjs'
const all = JSON.parse(readFileSync('data/episodes.json'))
const pick = [
  ['fa-short', 'fa', 177749, 3],
  ['fa-long', 'fa', 177749, 0],
  ['en-short', 'en', 980370, (e) => e.title.startsWith('Is AI turning')],
  ['en-long', 'en', 827592, (e) => e.title.startsWith('How Ideas Spread')],
]
mkdirSync('out', { recursive: true })
for (const [name, lang, id, which] of pick) {
  const list = all[id]
  const ep = typeof which === 'number' ? list[which] : list.find(which)
  const t = Date.now()
  try {
    const cues = await transcribe(ep.audio, lang)
    const text = cues.map((c) => c.text).join(' ')
    writeFileSync(
      'out/' + name + '.json',
      JSON.stringify({
        name,
        lang,
        title: ep.title,
        seconds: ep.seconds,
        cues,
      }),
    )
    console.log(
      name,
      ep.title,
      ep.seconds + 's audio',
      cues.length + ' cues',
      text.length + ' chars',
      text.split(/\s+/).length + ' words',
      Math.round((Date.now() - t) / 1000) + 's to transcribe',
    )
  } catch (e) {
    console.log(name, 'FAILED', e.message)
  }
}
