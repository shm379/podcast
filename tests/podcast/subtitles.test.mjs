import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  cuesFromWords,
  currentCue,
  parseSubtitles,
  subtitleText,
  polish,
  googleLink,
  chromeTranslate,
  mtCodes,
  mtCode,
  mtControl,
  timeLabel,
} from '../../shared/subtitles.mjs'
import { asrLanguage, packs } from '../../shared/asr-languages.mjs'
import { mono16k } from '../../shared/resample.mjs'
test('timing comes from recognized words, with gaps and non-space languages', () => {
  const rows = cuesFromWords(
    [
      { start: 0.1, end: 0.25, text: 'مي' },
      { start: 0.3, end: 0.6, text: 'شود' },
      { start: 0.8, end: 1.1, text: '?' },
      { start: 2.5, end: 3, text: 'سلام' },
      { start: -1, end: 1, text: 'discard' },
    ],
    'fa',
  )
  assert.equal(rows.length, 2)
  assert.equal(rows[0].text, 'می‌شود؟')
  assert.equal(rows[0].raw, 'مي شود ?')
  assert.equal(currentCue(rows, 0), -1)
  assert.equal(currentCue(rows, 0.2), 0)
  assert.equal(currentCue(rows, 2), -1)
  assert.equal(currentCue(rows, 2.5), 1)
  assert.equal(currentCue(rows, 4), -1)
  assert.equal(currentCue([], 4), -1)
  assert.equal(
    cuesFromWords(
      [
        { start: 0, end: 0.2, text: '你' },
        { start: 0.2, end: 0.4, text: '好', join: true },
      ],
      'zh',
    )[0].text,
    '你好',
  )
  assert.equal(polish('كيف الحال ?', 'ar'), 'كيف الحال؟')
  assert.equal(timeLabel(7322), '02:02:02')
})
test('SRT and WebVTT round trip timing, strip tags, and include requested translation', () => {
  const rows = parseSubtitles(
    '\ufeffWEBVTT\r\n\r\n1\r\n00:01.250 --> 00:02.750 align:start\r\n<b>Hello</b>\r\n\r\n00:05.000 --> 00:02.000\r\nbad',
  )
  assert.deepEqual(rows, [{ start: 1.25, end: 2.75, text: 'Hello', raw: 'Hello' }])
  for (const format of ['srt', 'vtt']) {
    assert.deepEqual(parseSubtitles(subtitleText(rows, {}, format)), rows)
    assert.equal(parseSubtitles(subtitleText(rows, { 0: 'سلام' }, format))[0].text, 'Hello سلام')
  }
  assert.ok(!subtitleText(rows, {}, 'txt').includes('-->'))
})
test('local translation obeys cancellation, Google link scopes text to one cue', async () => {
  const ac = new AbortController()
  let calls = 0
  const mock = {
    translate: async (text, opts) => {
      calls++
      assert.equal(opts.signal, ac.signal)
      return ' ' + text + ' '
    },
  }
  assert.equal(await chromeTranslate(mock, 'متن', ac.signal), 'متن')
  ac.abort()
  await assert.rejects(chromeTranslate(mock, 'test', ac.signal), { name: 'AbortError' })
  assert.equal(calls, 1)
  const url = new URL(googleLink('hello & ?', 'en', 'fa'))
  assert.equal(url.origin, 'https://translate.google.com')
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    sl: 'en',
    tl: 'fa',
    text: 'hello & ?',
    op: 'translate',
  })
  assert.equal(new Set(mtCodes).size, 82)
  for (const lang of ['fa', 'en', 'fil', 'cmn', 'nb', 'pt-BR', 'zh-Hant', 'yue'])
    assert.ok(mtCodes.includes(mtCode(lang)), lang)
  assert.equal(mtControl('zh-Hant'), 128)
  assert.equal(mtControl('zh'), 0)
  assert.equal(Object.keys(packs).length, 75)
  assert.ok(packs[asrLanguage('pes')] && packs.en)
})
test('16 kHz audio clock stays continuous across arbitrary input chunks', () => {
  for (const rate of [8000, 16000, 44100, 48000]) {
    const samples = Float32Array.from({ length: rate }, (_, i) => 0.2 * Math.sin(i * 0.02))
    const a = mono16k(rate),
      b = mono16k(rate)
    const single = [...a.push([samples]), ...a.finish()]
    const split = []
    for (let i = 0; i < samples.length; i += 237) {
      const part = samples.subarray(i, i + 237)
      split.push(...b.push([part, part]))
    }
    split.push(...b.finish())
    assert.equal(single.length, 16000)
    assert.ok(single.every(Number.isFinite))
    assert.deepEqual(split, single)
  }
  assert.throws(() => mono16k(0))
})
