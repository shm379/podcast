import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addSpan, groups, insertCue, joinLines, nextJob, reach, splitLines } from '../../shared/captions.mjs'
const cue = (start, text, end = start + 2) => ({ start, end, text })
test('covered stretches merge and tell how far captions reach', () => {
  let spans = addSpan([], [2400, 2500])
  spans = addSpan(spans, [0, 60])
  assert.deepEqual(spans, [
    [0, 60],
    [2400, 2500],
  ])
  assert.equal(reach(spans, 30), 60)
  assert.equal(reach(spans, 100), null)
  assert.equal(reach(spans, 2399), 2500)
  assert.deepEqual(addSpan(spans, [60.5, 2400]), [[0, 2500]])
  assert.equal(addSpan(spans, [5, 5]), spans)
})
test('a second pass adds missing lines in order and repeats none', () => {
  const cues = [cue(10, 'b'), cue(20, 'd')]
  assert.ok(insertCue(cues, cue(4, 'a')))
  assert.ok(insertCue(cues, cue(12, 'c')))
  assert.ok(!insertCue(cues, cue(10.5, 'again')))
  assert.ok(insertCue(cues, cue(30, 'e')))
  assert.equal(cues.map((c) => c.text).join(''), 'abcde')
})
test('groups end with a sentence and stay open at the live edge', () => {
  const long = 'nobody could tell us where the old lighthouse in the bay'
  const cues = [cue(0, long), cue(2, 'had been standing before the storm of 1987.'), cue(4, 'Then')]
  assert.deepEqual(
    groups(cues, () => false).map((g) => [g.from, g.to, g.complete]),
    [
      [0, 1, true],
      [2, 2, false],
    ],
  )
  assert.equal(groups(cues).at(-1).complete, true)
  const many = Array.from({ length: 14 }, (_, i) => cue(i * 2, 'and then'))
  assert.ok(groups(many).every((g) => g.to - g.from < 6))
})
test('the translation of a group is given back line by line', () => {
  const lines = ['If you look at last year,', 'most of the growth', 'came from new people.']
  assert.equal(
    joinLines(lines),
    'If you look at last year, <a href="1" /> most of the growth <a href="2" /> came from new people.',
  )
  assert.ok(!joinLines(['a <b>', 'c']).includes('<b>'))
  assert.deepEqual(
    splitLines('اگر به پارسال نگاه کنید <a href="1" />، بیشتر رشد <a href="2" /> از افراد تازه بود.', lines),
    ['اگر به پارسال نگاه کنید،', 'بیشتر رشد', 'از افراد تازه بود.'],
  )
  // The last mark after the end, a mark that is missing, and marks in the wrong order.
  for (const out of [
    'اگر به پارسال نگاه کنید، <a href="1" /> بیشتر رشد از افراد تازه بود <a href="2" />.',
    'اگر به پارسال نگاه کنید، بیشتر رشد <a href="2" /> از افراد تازه بود.',
    'اگر به پارسال <a href="2" /> نگاه کنید، بیشتر رشد <a href="1" /> از افراد تازه بود.',
    'اگر به پارسال نگاه کنید، بیشتر رشد از افراد تازه بود.',
  ]) {
    const rows = splitLines(out, lines)
    assert.equal(rows.length, 3)
    assert.ok(
      rows.every((r) => r && !/[<>]/.test(r)),
      out,
    )
    assert.equal(rows.join(' ').replace(/\s/g, ''), out.replace(/<[^>]*>|\s/g, ''))
  }
  assert.equal(splitLines('今天天气很好', ['a', 'b']).join(''), '今天天气很好')
  assert.deepEqual(splitLines('بله', ['yes', 'yes']), ['بله', ''])
})
test('lines near the listener come first, a live line is revised once its sentence is complete', () => {
  const cues = [
    cue(0, 'The first sentence of the programme is spoken at the very'),
    cue(2, 'beginning and it is long enough to stand alone.'),
    cue(100, 'It was only when we finally got to the island that'),
  ]
  const at = (time, closed = () => false) => nextJob(cues, { time, target: 'fa', closed })
  assert.deepEqual(at(99), { lines: [cues[2]], final: false })
  cues[2].tr = { fa: { text: 'x', final: false } }
  assert.deepEqual(at(99), { lines: [cues[0], cues[1]], final: true })
  cues.push(cue(102, 'nobody could tell us where the old lighthouse had been.'))
  assert.deepEqual(at(99), { lines: [cues[2], cues[3]], final: true })
  for (const c of cues) c.tr = { fa: { text: 'x', final: true } }
  assert.equal(at(99), undefined)
  assert.equal(nextJob(cues, { time: 99, target: 'de', closed: () => true, single: true }).lines[0], cues[2])
})
