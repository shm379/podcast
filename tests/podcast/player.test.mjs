import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { parse, compileScript } from 'vue/compiler-sfc'
import { createSSRApp, defineComponent, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { useLibrary } from '../../app/composables/useLibrary.js'

test('Vue compiles each page and component with inline event expressions', () => {
  for (const name of ['app/app.vue', ...readdirSync('app/components').map((s) => 'app/components/' + s)]) {
    const { descriptor, errors } = parse(readFileSync(name, 'utf8'), { filename: name })
    assert.deepEqual(errors, [])
    assert.ok(compileScript(descriptor, { id: name, inlineTemplate: true }).content)
  }
})

test('playback resumes, changes speed, steps through the queue and stores bookmarks locally', async () => {
  let lib
  await renderToString(
    createSSRApp(
      defineComponent({
        setup() {
          lib = useLibrary()
          return () => h('div')
        },
      }),
    ),
  )
  const show = { id: 1 }
  const episodes = [
    { audio: 'https://example.org/a', seconds: 36 },
    { audio: 'https://example.org/b', seconds: 83 },
  ]
  lib.audio.value = {
    paused: true,
    currentTime: 0,
    async play() {
      this.paused = false
    },
    pause() {
      this.paused = true
    },
    load() {},
    removeAttribute() {},
  }
  lib.follow(1)
  assert.deepEqual(lib.follows.value, [1])
  lib.follow(1)
  assert.deepEqual(lib.follows.value, [])
  lib.bookmark(show, episodes[0])
  assert.equal(lib.saved.value.length, 1)
  lib.bookmark(show, episodes[0])
  assert.equal(lib.saved.value.length, 0)
  lib.play(show, episodes[0], episodes)
  assert.equal(lib.audio.value.paused, false)
  lib.changeSpeed()
  assert.equal(lib.audio.value.playbackRate, 1.25)
  lib.seek(17)
  lib.record()
  lib.step(1)
  assert.equal(lib.idx.value, 1)
  lib.step(-1)
  assert.equal(lib.audio.value.currentTime, 17)
  lib.seek(120)
  assert.equal(lib.audio.value.currentTime, 36)
  lib.onEnd()
  assert.equal(lib.idx.value, 1)
  assert.equal(lib.recent.value.find((item) => item.episode.audio === episodes[0].audio).from, 0)
  lib.closePlayer()
  assert.equal(lib.track.value, null)
})
