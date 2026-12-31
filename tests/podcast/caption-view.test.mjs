import { test } from 'node:test'
import assert from 'node:assert/strict'
import { viewMode, viewRows, windowKind, wrapLine } from '../../shared/caption-view.mjs'

test('the listener chooses the original line, the translation or both', () => {
  assert.deepEqual(viewRows('source', 'Hello', 'سلام'), [{ text: 'Hello' }])
  assert.deepEqual(viewRows('translation', 'Hello', 'سلام'), [{ text: 'سلام' }])
  assert.deepEqual(viewRows('both', 'Hello', 'سلام'), [{ text: 'سلام' }, { text: 'Hello', minor: true }])
  assert.deepEqual(viewRows('translation', 'Hello'), [{ text: 'Hello', pending: true }])
  assert.deepEqual(viewRows('both', undefined, undefined), [])
  assert.equal(viewMode('source'), 'source')
  assert.equal(viewMode(null), 'translation')
})

test('each browser gets the floating window it supports', () => {
  const video = {
    document: { pictureInPictureEnabled: true },
    HTMLVideoElement: { prototype: { requestPictureInPicture() {} } },
    HTMLCanvasElement: { prototype: { captureStream() {} } },
  }
  assert.equal(windowKind({ ...video, documentPictureInPicture: { requestWindow() {} } }), 'document')
  assert.equal(windowKind(video), 'video')
  assert.equal(windowKind({ ...video, document: {} }), '')
  assert.equal(windowKind(undefined), '')
})

test('long lines wrap inside the painted window and end with an ellipsis', () => {
  const measure = (s) => s.length
  assert.deepEqual(wrapLine('one two three', 7, measure), ['one two', 'three'])
  assert.deepEqual(wrapLine('a b c d', 1, measure, 2), ['a', 'b…'])
  assert.deepEqual(wrapLine('unbreakable', 3, measure), ['unbreakable'])
})
