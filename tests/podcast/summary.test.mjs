import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  canSummarize,
  coverage,
  needsEnglish,
  parseSummary,
  passages,
  sentences,
  summaryKey,
  summaryPrompt,
} from '../../shared/summary.mjs'

test('caption lines join into sentences before translation', () => {
  const cues = ['سلام، این قسمت', 'دربارهٔ نفت است.', 'بعد از آن', 'قیمت بالا رفت؟', 'x'.repeat(239), 'y'].map(
    (text) => ({ text }),
  )
  assert.deepEqual(passages(cues), [
    'سلام، این قسمت دربارهٔ نفت است.',
    'بعد از آن قیمت بالا رفت؟',
    'x'.repeat(239),
    'y',
  ])
})
test('abbreviations and markup do not cut a sentence', () => {
  assert.deepEqual(sentences('**The U.S. and the E.U.** agreed. China did not.'), [
    'The US and the EU agreed.',
    'China did not.',
  ])
  assert.deepEqual(sentences('  " '), [])
})
test('coverage tells a whole transcript from a started one', () => {
  const cue = (start, end) => ({ start, end })
  assert.equal(coverage([], 100), 0)
  assert.equal(coverage([cue(5, 40), cue(45, 95)], 100), 1)
  assert.equal(coverage([cue(0, 100)], 1000), 0.1)
  // A jump over ten minutes leaves a hole that does not count.
  assert.equal(coverage([cue(0, 100), cue(700, 1000)], 1000), 0.4)
  assert.equal(coverage([cue(0, 10)], undefined), 1)
})
test('the answer of a small model becomes one lead and distinct points', () => {
  const answer =
    'Summary: The episode explains rare earths.\n\nKey points include:\n\n- China leads.\n- **Refining** is hard.\n- China leads.\n1. Demand grows.\n\nThe episode closes with a deal.'
  assert.deepEqual(parseSummary(answer), {
    lead: 'The episode explains rare earths.',
    points: ['China leads.', 'Refining is hard.', 'Demand grows.'],
  })
  assert.deepEqual(parseSummary('It is about oil. Key points include:\n- Prices rose.'), {
    lead: 'It is about oil.',
    points: ['Prices rose.'],
  })
  assert.equal(
    parseSummary('It is about ideas. Here are the main points:\n- One.').lead,
    'It is about ideas.',
  )
  assert.equal(
    parseSummary('It is about oil.\nThe main facts and ideas are:\n- One.').lead,
    'It is about oil.',
  )
  assert.deepEqual(parseSummary(''), { lead: '', points: [] })
})
test('only languages outside the model go through English, and each summary has its own key', () => {
  assert.equal(needsEnglish('fa'), true)
  assert.equal(needsEnglish('en'), false)
  assert.equal(needsEnglish('zh-Hant'), false)
  const episode = { date: 1, title: 't' }
  assert.notEqual(summaryKey({ id: 1 }, episode, 'fa'), summaryKey({ id: 1 }, episode, 'en'))
  assert.match(summaryPrompt('Oil', 'abc', true), /one part of the transcript[^<]*"Oil"[\s\S]*abc/)
})
test('only computers with enough memory offer a summary', () => {
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'
  const windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'
  assert.equal(canSummarize({ userAgent: mac, maxTouchPoints: 0 }), true)
  assert.equal(canSummarize({ userAgent: windows, maxTouchPoints: 10, deviceMemory: 8 }), true)
  assert.equal(canSummarize({ userAgent: windows, deviceMemory: 4 }), false)
  assert.equal(canSummarize({ userAgent: mac, maxTouchPoints: 5 }), false)
  assert.equal(canSummarize({ userAgent: 'Mozilla/5.0 (Linux; Android 15) Mobile' }), false)
  assert.equal(canSummarize({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)' }), false)
})
