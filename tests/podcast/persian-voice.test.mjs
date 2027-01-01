import { test } from 'node:test'
import assert from 'node:assert/strict'
import { numberWords, speechText } from '../../shared/persian-speech.mjs'
import { tokenizerJson } from '../../shared/cilla.mjs'
import { faster, level, pace, sampleRate, trim, voiceQueue } from '../../shared/voice-queue.mjs'

test('numbers, money, symbols and Latin names become words the voice can read', () => {
  assert.equal(numberWords('1984'), 'هزار و نهصد و هشتاد و چهار')
  assert.equal(numberWords('0912'), 'صفر نه یک دو')
  assert.equal(numberWords('2.50'), 'دو ممیز پنج دهم')
  assert.equal(speechText('هزینه $3.5 میلیون بود'), 'هزینه سه ممیز پنج دهم میلیون دلار بود')
  assert.equal(speechText('۲۵٪ در Google'), 'بیست و پنج درصد در گوگل')
  assert.equal(speechText('ساعت 10:30, باشه?'), 'ساعت ده و سی دقیقه، باشه؟')
  assert.equal(speechText('[Music] ♪'), '')
  assert.equal(speechText('به Google.com بروید.'), 'به گوگل دات کام بروید.')
  assert.match(speechText('BBC و Zanzibar'), /^بی‌بی‌سی و [آ-ی‌]+$/)
})

test('the SentencePiece file becomes the tokenizer the engine reads', () => {
  const text = new TextEncoder()
  const piece = (name, score, type) => {
    const bytes = text.encode(name),
      number = new Uint8Array(new Float32Array([score]).buffer)
    const body = [10, bytes.length, ...bytes, 21, ...number, ...(type ? [24, type] : [])]
    return [10, body.length, ...body]
  }
  const file = [
    ...piece('<unk>', 0, 2),
    ...piece('<s>', 0, 3),
    ...piece('▁سلام', -1.5),
    // Trainer settings follow the pieces and are passed over.
    ...[18, 3, 1, 2, 3],
  ]
  const { model, added_tokens } = tokenizerJson(new Uint8Array(file))
  assert.deepEqual(model.vocab[2], ['▁سلام', -1.5])
  assert.equal(model.unk_id, 0)
  // Text that spells a control piece must not reach it.
  assert.deepEqual(
    added_tokens.map((t) => [t.id, t.content]),
    [
      [0, '\0<unk>'],
      [1, '\0<s>'],
    ],
  )
})

const line = (start, text, final = true) => ({ start, end: start + 4, tr: { text, final } })
const second = new Float32Array(sampleRate)
test('lines are prepared ahead and said in order, each with its original', () => {
  const cues = [line(0, 'یک'), line(5, 'دو'), line(10, 'سه', false), line(60, 'دور')]
  const queue = voiceQueue({ read: (c) => c.tr, clean: (s) => s })
  assert.equal(queue.take(cues, 0), undefined)
  for (const [i, text] of ['یک', 'دو'].entries()) {
    const next = queue.want(cues, 0)
    assert.equal(next.cue, cues[i])
    assert.equal(next.say, text)
    queue.keep(next, second)
  }
  // The third may still change and the last is far away.
  assert.equal(queue.want(cues, 0), undefined)
  assert.equal(queue.want(cues, 6).cue, cues[2])
  assert.equal(queue.take(cues, 0.2).cue, cues[0])
  assert.equal(queue.take(cues, 2), undefined)
  assert.equal(queue.take(cues, 5.1).cue, cues[1])
  assert.equal(queue.take(cues, 5.4), undefined)
})

test('a corrected translation is prepared again, and what came too late is left out', () => {
  const cues = [line(10, 'قدیم'), line(16, 'بعدی')]
  const queue = voiceQueue({ read: (c) => c.tr, clean: (s) => s })
  queue.keep({ cue: cues[0], text: 'قدیم', say: 'قدیم' }, second)
  cues[0].tr.text = 'تازه'
  assert.equal(queue.want(cues, 1).text, 'تازه')
  assert.equal(queue.want(cues, 8).cue, cues[1])
  assert.equal(queue.take(cues, 17.5), undefined)
})

test('a slow device skips lines it cannot finish in time', () => {
  const cues = [line(0, 'یک'), line(4, 'دو'), line(8, 'سه'), line(12, 'نه')]
  const queue = voiceQueue({ read: (c) => c.tr, clean: (s) => s })
  queue.keep({ cue: cues[0], text: 'یک', say: 'یک' }, second, 6)
  assert.equal(queue.want(cues, 7).cue, cues[2])
  assert.equal(queue.want(cues, 7, 1.5).cue, cues[3])
})

test('a jump starts over at the new place', () => {
  const cues = [line(0, 'یک'), line(5, 'دو')]
  const queue = voiceQueue({ read: (c) => c.tr, clean: (s) => s })
  assert.equal(queue.moved(0.2), false)
  queue.keep({ cue: cues[0], text: 'یک', say: 'یک' }, second)
  assert.ok(queue.take(cues, 0.2))
  assert.equal(queue.moved(1.2), false)
  assert.equal(queue.moved(30), true)
  assert.equal(queue.moved(0), true)
  assert.equal(queue.want(cues, 0).cue, cues[0])
})

test('a long line is said faster without changing its pitch', () => {
  assert.equal(pace(4, 5), 1)
  assert.equal(pace(6, 5), 1.2)
  assert.equal(pace(9, 5), 1.4)
  assert.equal(pace(3, -1), 1.4)
  assert.equal(pace(3, Infinity), 1)
  const tone = Float32Array.from({ length: sampleRate * 3 }, (_, i) =>
    Math.sin((i * 2 * Math.PI * 180) / sampleRate),
  )
  assert.equal(faster(tone, 1), tone)
  const quick = faster(tone, 1.3)
  assert.ok(Math.abs(tone.length / quick.length - 1.3) < 0.03)
  let waves = 0
  for (let i = 1; i < quick.length; i++) if (quick[i - 1] < 0 && quick[i] >= 0) waves++
  assert.ok(Math.abs(waves / (quick.length / sampleRate) - 180) < 3)
  assert.ok(quick.every((x) => Math.abs(x) < 1.05))
  const padded = new Float32Array(sampleRate * 2)
  padded.set(tone.subarray(0, sampleRate), sampleRate / 2)
  assert.ok(Math.abs(trim(padded).length / sampleRate - 1.08) < 0.02)
})

test('every line gets the same loudness, without clipping hard or raising silence', () => {
  const tone = (size) => Float32Array.from({ length: 4800 }, (_, i) => size * Math.sin(i / 7))
  const loudness = (pcm) => Math.sqrt(pcm.reduce((a, x) => a + x * x, 0) / pcm.length)
  for (const size of [0.06, 0.2, 0.9]) assert.ok(Math.abs(loudness(level(tone(size))) - 0.16) < 0.01)
  const silence = new Float32Array(100).fill(0.001)
  assert.equal(level(silence), silence)
  // One loud click must not be pushed far over full volume.
  const click = tone(0.05)
  click[10] = 1
  assert.ok(Math.max(...level(click)) <= 1.4001)
})
