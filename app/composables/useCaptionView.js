import { ref, watch } from 'vue'
import { viewMode, windowKind } from '../../shared/caption-view.mjs'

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
// Only desktop Chrome and Edge open the window by themselves. Others refuse the action's name.
function opensItself() {
  if (windowKind(globalThis.window) !== 'document') return false
  try {
    navigator.mediaSession.setActionHandler('enterpictureinpicture', null)
    return true
  } catch {
    return false
  }
}
let shared
// One choice for the line over the player and for the floating window, kept in this browser.
export function useCaptionView() {
  shared ??= {
    kind: windowKind(globalThis.window),
    opensItself: opensItself(),
    mode: stored('caption-view', viewMode),
    auto: stored('caption-auto', (v) => v !== false),
  }
  return shared
}
