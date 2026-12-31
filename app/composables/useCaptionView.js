import { ref, watch } from 'vue'
import { viewMode } from '../../shared/caption-view.mjs'

function stored(key, read) {
  const name = 'mojcast:' + key
  let value
  try {
    value = JSON.parse(localStorage.getItem(name))
  } catch {}
  const state = ref(read(value))
  watch(state, (v) => {
    try {
      localStorage.setItem(name, JSON.stringify(v))
    } catch {}
  })
  return state
}
let shared
// One choice for the line over the player and for the floating window, kept in this browser.
export function useCaptionView() {
  shared ??= {
    mode: stored('caption-view', viewMode),
    auto: stored('caption-auto', (v) => v !== false),
  }
  return shared
}
